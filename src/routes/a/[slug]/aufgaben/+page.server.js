import { getDepartment } from '#lib/server/rechte.js';
import { listTasks, listUsers } from '#lib/server/aufgaben.js';

export function load({ params, url, locals }) {
	const department = getDepartment(params.slug);
	const extraId = Number(url.searchParams.get('aufgabe')) || null;
	return { tasks: listTasks({ departmentId: department.id, extraId, user: locals.user }), users: listUsers() };
}
