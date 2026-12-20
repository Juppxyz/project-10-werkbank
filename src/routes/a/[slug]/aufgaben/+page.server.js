import { getDepartment } from '#lib/server/rechte.js';
import { listTasks, listUsers } from '#lib/server/aufgaben.js';

export function load({ params }) {
	const department = getDepartment(params.slug);
	return { tasks: listTasks({ departmentId: department.id }), users: listUsers() };
}
