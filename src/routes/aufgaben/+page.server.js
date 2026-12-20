import { listTasks, listUsers } from '#lib/server/aufgaben.js';

export function load({ url, locals }) {
	const nurMeine = url.searchParams.get('meine') === '1';
	return {
		tasks: listTasks({ assigneeId: nurMeine ? locals.user.id : null }),
		users: listUsers(),
		nurMeine
	};
}
