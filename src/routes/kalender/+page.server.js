// Gemeinsamer Kalender: ein Kalender für das ganze Team, für feste Termine.
// Eintragen, ändern und „fällt aus“ dürfen alle. Löschen: wer den Termin eingetragen hat, oder der Admin.
// „version“ verhindert, dass ein altes Fenster die Änderung eines anderen still überschreibt (wie bei den Notizen).
import { fail, error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { canDeleteTermin } from '#lib/server/rechte.js';
import { jetzt, termineIm, terminLaden, terminLesen, beginntAm, ausfallAufraeumen } from '#lib/server/termine.js';
import { istMonat, monatsblatt } from '#lib/termine.js';

const MAX_TERMINE = 2000;
const MAX_PRO_TAG = 100; // neue pro Person

export function load({ url, locals }) {
	if (!locals.user) error(401, 'Nicht angemeldet');
	const { heute } = jetzt();
	const wunsch = url.searchParams.get('monat');
	const monat = istMonat(wunsch) ? wunsch : heute.slice(0, 7);
	const blatt = monatsblatt(monat).flat();
	return { heute, monat, termine: termineIm(blatt[0], blatt.at(-1)) };
}

export const actions = {
	speichern: async ({ request, locals }) => {
		const form = await request.formData();
		const { werte, fehler } = terminLesen(form);
		if (fehler) return fail(400, { fehler });
		const id = Number(form.get('id')) || 0;
		const uid = locals.user.id;

		if (id) {
			const alt = terminLaden(id);
			if (!alt) return fail(404, { konflikt: true, fehler: 'Diesen Termin gibt es nicht mehr.' });
			if (Number(form.get('version')) !== alt.version)
				return fail(409, {
					konflikt: true,
					fehler: `${alt.updated_by === uid ? 'Du hast' : `${alt.updated_by_name ?? 'Jemand'} hat`} diesen Termin gerade geändert. Schließ das Fenster und öffne ihn neu, dann siehst du den neuen Stand.`
				});
			db.transaction(() => {
				db.prepare(
					`UPDATE termine SET titel = @titel, tag = @tag, zeit = @zeit, ende_tag = @ende_tag, ende_zeit = @ende_zeit, wiederholung = @wiederholung,
					        wiederholen_bis = @wiederholen_bis, ort = @ort, notiz = @notiz, department_id = @department_id,
					        version = version + 1, updated_by = @uid, updated_at = unixepoch() WHERE id = @id`
				).run({ ...werte, uid, id });
				ausfallAufraeumen(id);
			})();
			return { gespeichert: id, tag: werte.tag };
		}

		if (db.prepare('SELECT COUNT(*) AS c FROM termine').get().c >= MAX_TERMINE) return fail(400, { fehler: `Mehr als ${MAX_TERMINE} Termine? Löscht erst ein paar alte.` });
		if (db.prepare('SELECT COUNT(*) AS c FROM termine WHERE created_by = ? AND created_at > unixepoch() - 86400').get(uid).c >= MAX_PRO_TAG)
			return fail(429, { fehler: `Heute schon ${MAX_PRO_TAG} Termine eingetragen. Morgen geht es weiter.` });
		const res = db
			.prepare(
				`INSERT INTO termine (titel, tag, zeit, ende_tag, ende_zeit, wiederholung, wiederholen_bis, ort, notiz, department_id, created_by, updated_by)
				 VALUES (@titel, @tag, @zeit, @ende_tag, @ende_zeit, @wiederholung, @wiederholen_bis, @ort, @notiz, @department_id, @uid, @uid)`
			)
			.run({ ...werte, uid });
		return { gespeichert: Number(res.lastInsertRowid), tag: werte.tag };
	},

	// Ein einzelner Tag fällt aus (oder findet doch statt). Der Termin selbst bleibt, wie er ist.
	ausfall: async ({ request }) => {
		const form = await request.formData();
		const t = terminLaden(Number(form.get('id')) || 0);
		const tag = String(form.get('tag') ?? '');
		if (!t || !beginntAm(t, tag)) return fail(404, { fehler: 'Diesen Termin gibt es an dem Tag nicht (mehr). Lade die Seite neu.' });
		if (form.get('faellt_aus') === '1') db.prepare('INSERT OR IGNORE INTO termin_ausfall (termin_id, tag) VALUES (?, ?)').run(t.id, tag);
		else db.prepare('DELETE FROM termin_ausfall WHERE termin_id = ? AND tag = ?').run(t.id, tag);
	},

	loeschen: async ({ request, locals }) => {
		const t = terminLaden(Number((await request.formData()).get('id')) || 0);
		if (!t) return fail(404, { fehler: 'Diesen Termin gibt es nicht mehr.' });
		if (!canDeleteTermin(locals.user, t)) return fail(403, { fehler: 'Löschen darf nur, wer den Termin eingetragen hat (oder der Admin).' });
		db.prepare('DELETE FROM termine WHERE id = ?').run(t.id);
	}
};
