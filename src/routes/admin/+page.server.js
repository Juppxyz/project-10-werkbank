// Admin-Bereich: Einladungen, Abteilungen, Rollen, Sperren.
// Jede Funktion hier prüft selbst, ob ein Admin angemeldet ist (zusätzlich zu hooks.server.js).
import { fail, error } from '@sveltejs/kit';
import { db, detachNodes, naechsteNummer } from '#lib/server/db.js';
import { randomToken, bootstrapAdmins, plattformIds, istPlattform } from '#lib/server/auth.js';
import { ohneMitschrift } from '#lib/server/akteur.js';
import { einstellungen } from '#lib/server/einstellungen.js';

const istAdmin = (locals) => { if (locals.user?.role !== 'admin') error(403, 'Nur für den Admin.'); };
const slugify = (s) =>
	s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
		.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const RESERVIERT = new Set(['neu', 'aufgaben', 'karte']);

// Felder einer Abteilung so, wie sie gespeichert werden (gekürzt, Vorgaben für leere Felder)
const SAUBER = {
	name: (v) => String(v || '').trim().slice(0, 40),
	emoji: (v) => String(v || '📦').trim().slice(0, 8) || '📦',
	color: (v) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v).toLowerCase() : '#7ec8e3'),
	description: (v) => String(v || '').trim().slice(0, 200)
};

export function load({ url, locals }) {
	istAdmin(locals);
	return {
		origin: url.origin,
		invites: db
			.prepare(
				`SELECT i.code, i.note, i.expires_at, i.used_at, i.used_by, u.name AS used_by_name
				 FROM invites i LEFT JOIN users u ON u.id = i.used_by
				 ORDER BY i.used_at IS NOT NULL, i.expires_at DESC LIMIT 50`
			)
			.all(),
		users: db.prepare('SELECT id, name, avatar_url, color, role, discord_id FROM users ORDER BY name COLLATE NOCASE').all(),
		banned: db.prepare('SELECT discord_id, name, banned_at FROM banned ORDER BY banned_at DESC').all(),
		mitglieder: db
			.prepare(
				`SELECT m.department_id, u.id, u.name, u.avatar_url, u.color FROM memberships m
				 JOIN users u ON u.id = m.user_id JOIN departments d ON d.id = m.department_id
				 WHERE d.is_general = 0 ORDER BY u.name COLLATE NOCASE`
			)
			.all(),
		bootstrap: bootstrapAdmins(),
		plattform: plattformIds(),
		einladungenAn: einstellungen().einladungen_an,
		now: Math.floor(Date.now() / 1000)
	};
}

/** Admins aus ADMIN_DISCORD_IDS lassen sich nicht über die Oberfläche absetzen (sie würden beim nächsten Login wieder Admin). */
function istFestAdmin(id) {
	const u = db.prepare('SELECT discord_id FROM users WHERE id = ?').get(id);
	return !!u && bootstrapAdmins().includes(u.discord_id);
}

export const actions = {
	einladen: async ({ request, locals }) => {
		istAdmin(locals);
		const note = String((await request.formData()).get('note') || '').trim().slice(0, 80);
		if (!einstellungen().einladungen_an) return fail(400, { fehler: 'Neue Leute sind gerade ausgeschaltet (Plattform-Einstellungen).' });
		const offen = db.prepare('SELECT COUNT(*) AS c FROM invites WHERE used_at IS NULL AND expires_at > unixepoch()').get().c;
		if (offen >= 20) return fail(400, { fehler: 'Schon 20 offene Einladungen. Widerrufe erst ein paar.' });
		db.prepare('INSERT INTO invites (code, note, created_by, expires_at) VALUES (?, ?, ?, unixepoch() + 7*86400)').run(
			randomToken(18), note, locals.user.id
		);
	},
	widerrufen: async ({ request, locals }) => {
		istAdmin(locals);
		db.prepare('DELETE FROM invites WHERE code = ? AND used_at IS NULL').run(String((await request.formData()).get('code')));
	},
	rolle: async ({ request, locals }) => {
		istAdmin(locals);
		const f = await request.formData();
		const id = Number(f.get('id'));
		const rolle = f.get('rolle') === 'admin' ? 'admin' : 'member';
		if (id === locals.user.id) return fail(400, { fehler: 'Dich selbst kannst du nicht herabstufen.' });
		if (rolle === 'member' && istFestAdmin(id))
			return fail(400, { fehler: 'Diese Person steht in ADMIN_DISCORD_IDS. Erst dort austragen, dann absetzen.' });
		db.transaction(() => {
			db.prepare('UPDATE users SET role = ? WHERE id = ?').run(rolle, id);
			// Wer kein Admin mehr ist, dessen offene Einladungen verfallen
			if (rolle === 'member') db.prepare('DELETE FROM invites WHERE created_by = ? AND used_at IS NULL').run(id);
		})();
	},
	entfernen: async ({ request, locals }) => {
		istAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		if (id === locals.user.id) return fail(400, { fehler: 'Dich selbst kannst du nicht entfernen.' });
		if (istFestAdmin(id)) return fail(400, { fehler: 'Diese Person steht in ADMIN_DISCORD_IDS. Erst dort austragen.' });
		const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
		if (!u) return fail(404, { fehler: 'Gibt es nicht (mehr).' });
		if (istPlattform(u)) return fail(400, { fehler: `${u.name} betreut die Plattform und lässt sich hier nicht sperren.` });
		db.transaction(() => {
			// Verbannen: diese Discord-ID kommt auch mit einer neuen Einladung nicht mehr rein
			if (!u.discord_id.startsWith('dev:'))
				db.prepare('INSERT OR IGNORE INTO banned (discord_id, name, banned_by) VALUES (?, ?, ?)').run(u.discord_id, u.name, locals.user.id);
			// Persönliche Karten bleiben erhalten und werden zu gemeinsamen Karten
			// (nicht im Verlauf: das ist keine Arbeit an der Karte, auch nicht das Austragen aus den Aufgaben)
			ohneMitschrift(() => {
				db.prepare('UPDATE maps SET owner_id = NULL WHERE owner_id = ?').run(id);
				db.prepare('DELETE FROM invites WHERE created_by = ? AND used_at IS NULL').run(id);
				db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
				db.prepare('DELETE FROM users WHERE id = ?').run(id);
			});
		})();
	},
	mitgliedEntfernen: async ({ request, locals }) => {
		istAdmin(locals);
		const f = await request.formData();
		db.prepare(
			'DELETE FROM memberships WHERE user_id = ? AND department_id = ? AND department_id IN (SELECT id FROM departments WHERE is_general = 0)'
		).run(Number(f.get('user_id')), Number(f.get('id')));
	},
	entbannen: async ({ request, locals }) => {
		istAdmin(locals);
		db.prepare('DELETE FROM banned WHERE discord_id = ?').run(String((await request.formData()).get('discord_id')));
	},
	abteilung: async ({ request, locals }) => {
		istAdmin(locals);
		const f = await request.formData();
		const name = SAUBER.name(f.get('name'));
		const emoji = SAUBER.emoji(f.get('emoji'));
		const color = SAUBER.color(f.get('color'));
		const description = SAUBER.description(f.get('description'));
		const id = Number(f.get('id') || 0);
		if (!name) return fail(400, { fehler: 'Name fehlt.' });

		if (id) {
			const alt = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
			if (!alt) return fail(404, { fehler: 'Diese Abteilung gibt es nicht (mehr).' });
			// Nur übernehmen, was im Formular geändert wurde (vorher_… = Stand beim Laden der Seite).
			// Was jemand anderes inzwischen gespeichert hat, bleibt so stehen.
			const wert = (feld, neu) => (f.has('vorher_' + feld) && neu === SAUBER[feld](f.get('vorher_' + feld)) ? alt[feld] : neu);
			db.prepare('UPDATE departments SET name = ?, emoji = ?, color = ?, description = ? WHERE id = ?').run(
				wert('name', name), wert('emoji', emoji), wert('color', color), wert('description', description), id
			);
		} else {
			const slug = slugify(name);
			if (!slug || RESERVIERT.has(slug) || db.prepare('SELECT 1 FROM departments WHERE slug = ?').get(slug))
				return fail(400, { fehler: 'Diesen Namen gibt es schon (oder er ist reserviert).' });
			db.transaction(() => {
				const depId = Number(
					db.prepare('INSERT INTO departments (id, slug, name, emoji, color, description) VALUES (?, ?, ?, ?, ?, ?)')
						.run(naechsteNummer('departments'), slug, name, emoji, color, description).lastInsertRowid
				);
				const mapId = Number(db.prepare("INSERT INTO maps (id, department_id, title) VALUES (?, ?, 'Ideen-Sammlung')").run(naechsteNummer('maps'), depId).lastInsertRowid);
				db.prepare('INSERT INTO nodes (map_id, text, color) VALUES (?, ?, ?)').run(mapId, `${emoji} ${name}`, color);
			})();
		}
	},
	abteilungLoeschen: async ({ request, locals }) => {
		istAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		const d = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
		if (!d) return fail(404, { fehler: 'Diese Abteilung gibt es nicht.' });
		if (d.is_general) return fail(400, { fehler: 'Die allgemeine Abteilung bleibt.' });
		db.transaction(() => {
			detachNodes('map_id IN (SELECT id FROM maps WHERE department_id = ?)', id);
			db.prepare('DELETE FROM departments WHERE id = ?').run(id);
		})();
	}
};
