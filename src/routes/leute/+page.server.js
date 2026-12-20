import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';

export function load() {
	const users = db
		.prepare(
			`SELECT u.id, u.name, u.avatar_url, u.color, u.role, u.created_at,
			  (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.status != 'fertig') AS offen,
			  (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.status = 'fertig') AS fertig,
			  (SELECT group_concat(d.emoji, ' ') FROM memberships m JOIN departments d ON d.id = m.department_id
			     WHERE m.user_id = u.id AND d.is_general = 0) AS wappen
			 FROM users u ORDER BY u.name COLLATE NOCASE`
		)
		.all();
	return { users };
}

export const actions = {
	farbe: async ({ request, locals }) => {
		const farbe = String((await request.formData()).get('farbe'));
		if (!/^#[0-9a-fA-F]{6}$/.test(farbe)) return fail(400);
		db.prepare('UPDATE users SET color = ? WHERE id = ?').run(farbe, locals.user.id);
	}
};
