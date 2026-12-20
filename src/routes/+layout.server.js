import { db } from '#lib/server/db.js';

export function load({ locals }) {
	const user = locals.user;
	if (!user) return { user: null, departments: [] };
	const departments = db
		.prepare(
			`SELECT d.*, EXISTS(SELECT 1 FROM memberships m WHERE m.department_id = d.id AND m.user_id = ?) AS member
			 FROM departments d ORDER BY d.sort, d.name`
		)
		.all(user.id);
	return {
		user: { id: user.id, name: user.name, avatar_url: user.avatar_url, color: user.color, role: user.role },
		departments
	};
}
