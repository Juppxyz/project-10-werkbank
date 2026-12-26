import { db } from '#lib/server/db.js';
import { listTasks } from '#lib/server/aufgaben.js';
import { naechsteTermine } from '#lib/server/termine.js';

export function load({ locals }) {
	const meine = listTasks({ assigneeId: locals.user.id, includeDone: false, user: locals.user });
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
	// Offene Beitrittsanfragen, die ich bestätigen darf
	const anfragen = db
		.prepare(
			`SELECT COUNT(*) AS c FROM join_requests r
			 WHERE ? = 'admin' OR EXISTS (SELECT 1 FROM memberships m WHERE m.department_id = r.department_id AND m.user_id = ?)`
		)
		.get(locals.user.role, locals.user.id).c;
	return { meine, karten, zahlen, anfragen, kalender: naechsteTermine(5) };
}
