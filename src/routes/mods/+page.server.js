// Mod-Liste: welche Mods kommen ins Modpack, in welcher Version, mit Links.
// Alle aus dem Team dürfen Mods eintragen und ändern. Löschen: wer sie eingetragen hat oder der Admin.
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { listUsers } from '#lib/server/aufgaben.js';
import { MOD_STATUS, sichererLink } from '#lib/mods.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const MAX_MODS = 1000;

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
	const departments = db.prepare('SELECT id, name, emoji, color FROM departments ORDER BY sort, name').all();
	return { mods, departments, users: listUsers() };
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
		owner_id: null
	};
	if (!werte.name) return { fehler: 'Wie heißt die Mod?' };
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

export const actions = {
	speichern: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id')) || 0;
		const { werte, fehler } = lesen(form);
		if (fehler) return fail(400, { fehler });
		const doppelt = gibtsSchon(werte.name, id);
		if (doppelt) return fail(400, { fehler: `„${doppelt.name}“ steht schon in der Liste.` });
		const w = { ...werte, uid: locals.user.id };

		if (id) {
			const alt = db.prepare('SELECT id FROM mods WHERE id = ?').get(id);
			if (!alt) return fail(404, { fehler: 'Diese Mod gibt es nicht mehr.' });
			try {
				db.prepare(
					`UPDATE mods SET name = @name, version = @version, notiz = @notiz, status = @status, url = @url, repo_url = @repo_url,
					        department_id = @department_id, owner_id = @owner_id, updated_by = @uid, updated_at = unixepoch()
					 WHERE id = @id`
				).run({ ...w, id });
			} catch (e) {
				return doppeltFehler(e, werte.name);
			}
			return { gespeichert: id };
		}

		if (db.prepare('SELECT COUNT(*) AS c FROM mods').get().c >= MAX_MODS) return fail(400, { fehler: `Mehr als ${MAX_MODS} Mods? Erst aufräumen.` });
		const heute = db.prepare('SELECT COUNT(*) AS c FROM mods WHERE created_by = ? AND created_at > unixepoch() - 86400').get(locals.user.id).c;
		if (heute >= 200) return fail(429, { fehler: 'Heute schon 200 Mods eingetragen. Morgen geht es weiter.' });
		try {
			const res = db
				.prepare(
					`INSERT INTO mods (name, version, notiz, status, url, repo_url, department_id, owner_id, created_by, updated_by)
					 VALUES (@name, @version, @notiz, @status, @url, @repo_url, @department_id, @owner_id, @uid, @uid)`
				)
				.run(w);
			return { gespeichert: Number(res.lastInsertRowid) };
		} catch (e) {
			return doppeltFehler(e, werte.name);
		}
	},

	loeschen: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		const mod = db.prepare('SELECT * FROM mods WHERE id = ?').get(id);
		if (!mod) return fail(404, { fehler: 'Diese Mod gibt es nicht mehr.' });
		if (locals.user.role !== 'admin' && mod.created_by !== locals.user.id)
			return fail(403, { fehler: 'Löschen darf nur, wer die Mod eingetragen hat (oder der Admin). Setz sie sonst auf „Raus“.' });
		db.prepare('DELETE FROM mods WHERE id = ?').run(id);
		return { geloescht: id };
	}
};
