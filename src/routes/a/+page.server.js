// Abteilungen: Beitritt anfragen, Anfragen bestätigen/ablehnen, austreten.
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { isMember, canApproveJoin } from '#lib/server/rechte.js';

export function load({ locals }) {
	const members = db
		.prepare(`SELECT m.department_id, u.id, u.name, u.avatar_url, u.color FROM memberships m JOIN users u ON u.id = m.user_id`)
		.all();
	const requests = db
		.prepare(
			`SELECT r.department_id, u.id, u.name, u.avatar_url, u.color FROM join_requests r JOIN users u ON u.id = r.user_id
			 ORDER BY r.created_at`
		)
		.all();
	// Welche Abteilungen darf ich bestätigen?
	const darfBestaetigen = db
		.prepare('SELECT id FROM departments')
		.all()
		.filter((d) => canApproveJoin(locals.user, d))
		.map((d) => d.id);
	return { members, requests, darfBestaetigen };
}

function abteilung(form) {
	return db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(form.get('id')));
}

export const actions = {
	anfragen: async ({ request, locals }) => {
		const d = abteilung(await request.formData());
		if (!d) return fail(404);
		if (d.is_general || isMember(locals.user, d.id)) return;
		if (locals.user.role === 'admin') {
			// Der Admin darf direkt beitreten
			db.prepare('INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)').run(locals.user.id, d.id);
			return;
		}
		db.prepare('INSERT OR IGNORE INTO join_requests (user_id, department_id) VALUES (?, ?)').run(locals.user.id, d.id);
	},
	zurueckziehen: async ({ request, locals }) => {
		const d = abteilung(await request.formData());
		if (!d) return fail(404);
		db.prepare('DELETE FROM join_requests WHERE user_id = ? AND department_id = ?').run(locals.user.id, d.id);
	},
	bestaetigen: async ({ request, locals }) => {
		const f = await request.formData();
		const d = abteilung(f);
		const userId = Number(f.get('user_id'));
		if (!d) return fail(404);
		if (!canApproveJoin(locals.user, d)) return fail(403, { fehler: 'Nur Mitglieder der Abteilung oder der Admin dürfen bestätigen.' });
		db.transaction(() => {
			const r = db.prepare('DELETE FROM join_requests WHERE user_id = ? AND department_id = ?').run(userId, d.id);
			if (r.changes === 1) db.prepare('INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)').run(userId, d.id);
		})();
	},
	ablehnen: async ({ request, locals }) => {
		const f = await request.formData();
		const d = abteilung(f);
		if (!d) return fail(404);
		if (!canApproveJoin(locals.user, d)) return fail(403, { fehler: 'Nur Mitglieder der Abteilung oder der Admin dürfen ablehnen.' });
		db.prepare('DELETE FROM join_requests WHERE user_id = ? AND department_id = ?').run(Number(f.get('user_id')), d.id);
	},
	verlassen: async ({ request, locals }) => {
		const d = abteilung(await request.formData());
		if (!d || d.is_general) return fail(400);
		db.prepare('DELETE FROM memberships WHERE user_id = ? AND department_id = ?').run(locals.user.id, d.id);
	}
};
