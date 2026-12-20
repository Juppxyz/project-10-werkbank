import { db } from '#lib/server/db.js';
import { listTasks } from '#lib/server/aufgaben.js';

export function load({ locals }) {
	const meine = listTasks({ assigneeId: locals.user.id, includeDone: false });
	const karten = db
		.prepare(
			`SELECT m.*, d.slug, d.name AS dep_name, d.emoji, d.color, u.name AS owner_name
			 FROM maps m JOIN departments d ON d.id = m.department_id LEFT JOIN users u ON u.id = m.owner_id
			 ORDER BY m.updated_at DESC LIMIT 6`
		)
		.all();
	const zahlen = db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM tasks WHERE status != 'fertig') AS offen,
			        (SELECT COUNT(*) FROM tasks WHERE status = 'fertig') AS fertig,
			        (SELECT COUNT(*) FROM users) AS leute,
			        (SELECT COUNT(*) FROM nodes) AS ideen`
		)
		.get();
	return { meine, karten, zahlen };
}
