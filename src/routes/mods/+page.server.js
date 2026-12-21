// Mod-Liste: welche Mods kommen ins Modpack, in welcher Version, mit Links.
// Alle aus dem Team dürfen Mods eintragen und ändern. Löschen: wer sie eingetragen hat oder der Admin.
// Kategorien (eigene Tags) entstehen beim Speichern einer Mod und verschwinden, wenn keine Mod sie mehr hat.
// „stand“ (updated_at beim Öffnen) verhindert, dass ein altes Fenster die Änderung eines anderen still überschreibt.
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { listUsers } from '#lib/server/aufgaben.js';
import { MOD_STATUS, sichererLink, kategorieName, kategorieSchluessel, MAX_KATEGORIEN_PRO_MOD } from '#lib/mods.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const MAX_MODS = 1000;
const MAX_KATEGORIEN = 300; // insgesamt, damit die Vorschläge überschaubar bleiben
const MAX_NEUE_KATEGORIEN_PRO_TAG = 40; // pro Person, damit niemand die Liste mit Unsinn füllt
const nachName = (a, b) => a.name.localeCompare(b.name, 'de');

export function load() {
	const mods = db
		.prepare(
			`SELECT m.*, d.name AS dep_name, d.emoji AS dep_emoji, d.color AS dep_color,
			        o.name AS owner_name, o.avatar_url AS owner_avatar, o.color AS owner_color,
			        u.name AS updated_by_name
			 FROM mods m
			 LEFT JOIN departments d ON d.id = m.department_id
			 LEFT JOIN users o ON o.id = m.owner_id
			 LEFT JOIN users u ON u.id = m.updated_by
			 ORDER BY m.name COLLATE NOCASE`
		)
		.all();
	const proMod = new Map();
	for (const l of db.prepare('SELECT l.mod_id, t.id, t.name FROM mod_tag_links l JOIN mod_tags t ON t.id = l.tag_id').all())
		(proMod.get(l.mod_id) ?? proMod.set(l.mod_id, []).get(l.mod_id)).push({ id: l.id, name: l.name });
	for (const m of mods) m.kategorien = (proMod.get(m.id) ?? []).sort(nachName);
	const kategorien = db
		.prepare('SELECT t.id, t.name, COUNT(l.mod_id) AS anzahl FROM mod_tags t LEFT JOIN mod_tag_links l ON l.tag_id = t.id GROUP BY t.id')
		.all()
		.sort(nachName);
	const departments = db.prepare('SELECT id, name, emoji, color FROM departments ORDER BY sort, name').all();
	return { mods, kategorien, departments, users: listUsers() };
}

/** Formular lesen und prüfen. Gibt { werte } oder { fehler } zurück. */
function lesen(form) {
	const werte = {
		name: text(form.get('name'), 80),
		version: text(form.get('version'), 40),
		notiz: text(form.get('notiz'), 1000),
		status: MOD_STATUS.some((s) => s.id === form.get('status')) ? String(form.get('status')) : 'geplant',
		url: sichererLink(form.get('url')),
		repo_url: sichererLink(form.get('repo_url')),
		department_id: null,
		owner_id: null,
		// null = Formular ohne Kategorie-Feld (z. B. eine alte, noch offene Seite): Kategorien dann nicht anfassen
		kategorien: form.has('kategorien_feld') ? [] : null
	};
	if (!werte.name) return { fehler: 'Wie heißt die Mod?' };
	// Kategorien: säubern, Doppelte (auch anders geschrieben) nur einmal
	const schluessel = new Set();
	for (const roh of werte.kategorien ? form.getAll('kategorie').slice(0, 50) : []) {
		const name = kategorieName(roh);
		const key = kategorieSchluessel(name);
		if (!name || schluessel.has(key)) continue;
		schluessel.add(key);
		werte.kategorien.push(name);
	}
	if (werte.kategorien && werte.kategorien.length > MAX_KATEGORIEN_PRO_MOD) return { fehler: `Höchstens ${MAX_KATEGORIEN_PRO_MOD} Kategorien pro Mod.` };
	if (text(form.get('url'), 400) && !werte.url) return { fehler: 'Der Link sieht nicht wie eine Web-Adresse aus (https://…).' };
	if (text(form.get('repo_url'), 400) && !werte.repo_url) return { fehler: 'Der Quellcode-Link sieht nicht wie eine Web-Adresse aus (https://…).' };
	const dep = Number(form.get('department_id'));
	if (dep) {
		if (!db.prepare('SELECT 1 FROM departments WHERE id = ?').get(dep)) return { fehler: 'Diese Abteilung gibt es nicht.' };
		werte.department_id = dep;
	}
	const wer = Number(form.get('owner_id'));
	if (wer) {
		if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(wer)) return { fehler: 'Diese Person gibt es nicht.' };
		werte.owner_id = wer;
	}
	return { werte };
}

/** Zwei Leute tragen gleichzeitig dieselbe Mod ein: freundliche Meldung statt Serverfehler. */
function doppeltFehler(e, name) {
	if (String(e?.code).startsWith('SQLITE_CONSTRAINT')) return fail(400, { fehler: `„${name}“ steht schon in der Liste.` });
	throw e;
}

const gibtsSchon = (name, ohneId = 0) => db.prepare('SELECT name FROM mods WHERE name = ? AND id != ?').get(name, ohneId);

/** Zu viele Kategorien: grund ist 'gesamt' (die ganze Liste ist voll) oder 'heute' (diese Person, heute). */
class ZuVieleKategorien extends Error {
	constructor(grund) {
		super(grund);
		this.grund = grund;
	}
}

/**
 * Kategorien einer Mod setzen. Gibt es eine Kategorie schon (auch anders geschrieben),
 * wird die vorhandene genommen, sonst eine neue angelegt. Nur innerhalb einer Transaktion aufrufen.
 */
function kategorienSetzen(modId, namen, uid) {
	if (!namen) return;
	db.prepare('DELETE FROM mod_tag_links WHERE mod_id = ?').run(modId);
	const finden = db.prepare('SELECT id, name FROM mod_tags WHERE schluessel = ?');
	const anlegen = db.prepare('INSERT INTO mod_tags (name, schluessel, created_by) VALUES (?, ?, ?)');
	const verknuepfen = db.prepare('INSERT OR IGNORE INTO mod_tag_links (mod_id, tag_id) VALUES (?, ?)');
	const sonstNiemand = db.prepare('SELECT NOT EXISTS (SELECT 1 FROM mod_tag_links WHERE tag_id = ?) AS ja');
	for (const name of namen) {
		const key = kategorieSchluessel(name);
		let tag = finden.get(key);
		if (tag && tag.name !== name && sonstNiemand.get(tag.id).ja) {
			// Nur diese Mod hat die Kategorie: dann darf sich die Schreibweise ändern („rpg“ → „RPG“)
			db.prepare('UPDATE mod_tags SET name = ? WHERE id = ?').run(name, tag.id);
		}
		if (!tag) {
			// Kategorien, die gerade niemand mehr nutzt (z. B. eben bei dieser Mod entfernt), zählen nicht mit
			const genutzt = db.prepare('SELECT COUNT(*) AS c FROM mod_tags t WHERE EXISTS (SELECT 1 FROM mod_tag_links l WHERE l.tag_id = t.id)').get().c;
			if (genutzt >= MAX_KATEGORIEN) throw new ZuVieleKategorien('gesamt');
			const heute = db.prepare('SELECT COUNT(*) AS c FROM mod_tags WHERE created_by = ? AND created_at > unixepoch() - 86400').get(uid).c;
			if (heute >= MAX_NEUE_KATEGORIEN_PRO_TAG) throw new ZuVieleKategorien('heute');
			tag = { id: Number(anlegen.run(name, key, uid).lastInsertRowid) };
		}
		verknuepfen.run(modId, tag.id);
	}
	aufraeumen();
}

/** Kategorien, die keine Mod mehr hat, verschwinden (so bleibt die Vorschlagsliste sauber). */
function aufraeumen() {
	db.prepare('DELETE FROM mod_tags WHERE NOT EXISTS (SELECT 1 FROM mod_tag_links l WHERE l.tag_id = mod_tags.id)').run();
}

/** Speichern als eine Transaktion; bekannte Fehler werden zu freundlichen Meldungen. */
function speichernMitKategorien(arbeit, name) {
	try {
		return db.transaction(arbeit)();
	} catch (e) {
		if (e instanceof ZuVieleKategorien)
			return fail(400, {
				fehler:
					e.grund === 'heute'
						? `Du hast heute schon ${MAX_NEUE_KATEGORIEN_PRO_TAG} neue Kategorien angelegt. Nimm eine vorhandene oder mach morgen weiter.`
						: `Es gibt schon ${MAX_KATEGORIEN} Kategorien. Nimm eine vorhandene.`
			});
		return doppeltFehler(e, name);
	}
}

export const actions = {
	speichern: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id')) || 0;
		const { werte, fehler } = lesen(form);
		if (fehler) return fail(400, { fehler });
		const doppelt = gibtsSchon(werte.name, id);
		if (doppelt) return fail(400, { fehler: `„${doppelt.name}“ steht schon in der Liste.` });
		const { kategorien, ...felder } = werte;
		const w = { ...felder, uid: locals.user.id };

		if (id) {
			const alt = db.prepare('SELECT m.id, m.updated_at, m.updated_by, u.name AS updated_by_name FROM mods m LEFT JOIN users u ON u.id = m.updated_by WHERE m.id = ?').get(id);
			if (!alt) return fail(404, { fehler: 'Diese Mod gibt es nicht mehr.' });
			// Hat jemand die Mod geändert, seit das Fenster aufging? Dann nicht still überschreiben (wie bei den Notizen).
			const stand = Number(form.get('stand'));
			if (stand && stand !== alt.updated_at)
				return fail(409, {
					konflikt: true,
					fehler: `${alt.updated_by === locals.user.id ? 'Du hast' : `${alt.updated_by_name ?? 'Jemand'} hat`} diese Mod gerade geändert. Schließ das Fenster und öffne die Mod neu, dann siehst du den neuen Stand.`
				});
			return speichernMitKategorien(() => {
				db.prepare(
					`UPDATE mods SET name = @name, version = @version, notiz = @notiz, status = @status, url = @url, repo_url = @repo_url,
					        department_id = @department_id, owner_id = @owner_id, updated_by = @uid, updated_at = unixepoch()
					 WHERE id = @id`
				).run({ ...w, id });
				kategorienSetzen(id, kategorien, locals.user.id);
				return { gespeichert: id };
			}, werte.name);
		}

		if (db.prepare('SELECT COUNT(*) AS c FROM mods').get().c >= MAX_MODS) return fail(400, { fehler: `Mehr als ${MAX_MODS} Mods? Erst aufräumen.` });
		const heute = db.prepare('SELECT COUNT(*) AS c FROM mods WHERE created_by = ? AND created_at > unixepoch() - 86400').get(locals.user.id).c;
		if (heute >= 200) return fail(429, { fehler: 'Heute schon 200 Mods eingetragen. Morgen geht es weiter.' });
		return speichernMitKategorien(() => {
			const res = db
				.prepare(
					`INSERT INTO mods (name, version, notiz, status, url, repo_url, department_id, owner_id, created_by, updated_by)
					 VALUES (@name, @version, @notiz, @status, @url, @repo_url, @department_id, @owner_id, @uid, @uid)`
				)
				.run(w);
			const neu = Number(res.lastInsertRowid);
			kategorienSetzen(neu, kategorien, locals.user.id);
			return { gespeichert: neu };
		}, werte.name);
	},

	loeschen: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		const mod = db.prepare('SELECT * FROM mods WHERE id = ?').get(id);
		if (!mod) return fail(404, { fehler: 'Diese Mod gibt es nicht mehr.' });
		if (locals.user.role !== 'admin' && mod.created_by !== locals.user.id)
			return fail(403, { fehler: 'Löschen darf nur, wer die Mod eingetragen hat (oder der Admin). Setz sie sonst auf „Raus“.' });
		db.transaction(() => {
			db.prepare('DELETE FROM mods WHERE id = ?').run(id);
			aufraeumen();
		})();
		return { geloescht: id };
	}
};
