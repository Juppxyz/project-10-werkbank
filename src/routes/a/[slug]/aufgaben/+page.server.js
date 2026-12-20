import { getDepartment } from '#lib/server/rechte.js';
import { listTasks, listUsers } from '#lib/server/aufgaben.js';

export function load({ params, url }) {
	const department = getDepartment(params.slug);
	const extraId = Number(url.searchParams.get('aufgabe')) || null;
	return { tasks: listTasks({ departmentId: department.id, extraId }), users: listUsers() };
}
