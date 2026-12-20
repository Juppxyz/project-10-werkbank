import { db } from '#lib/server/db.js';
import { getDepartment, canEditDepartment } from '#lib/server/rechte.js';

export function load({ params, locals }) {
	const department = getDepartment(params.slug);
	const members = db
		.prepare(
			`SELECT u.id, u.name, u.avatar_url, u.color FROM memberships m JOIN users u ON u.id = m.user_id
			 WHERE m.department_id = ? ORDER BY u.name`
		)
		.all(department.id);
	return { department, members, canEdit: canEditDepartment(locals.user, department) };
}
