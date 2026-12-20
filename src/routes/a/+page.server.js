import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';

export function load() {
	const members = db
		.prepare(
			`SELECT m.department_id, u.id, u.name, u.avatar_url, u.color FROM memberships m JOIN users u ON u.id = m.user_id`
		)
		.all();
	return { members };
}

export const actions = {
	beitreten: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		const d = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
		if (!d) return fail(404);
		db.prepare('INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)').run(locals.user.id, id);
	},
	verlassen: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		db.prepare('DELETE FROM memberships WHERE user_id = ? AND department_id = ?').run(locals.user.id, id);
	}
};
