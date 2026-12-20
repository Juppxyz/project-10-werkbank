import { db } from './db.js';

export const STATUS = ['offen', 'arbeit', 'fertig'];

/** Aufgaben laden, optional gefiltert nach Abteilung oder zuständiger Person. */
export function listTasks({ departmentId = null, assigneeId = null, includeDone = true } = {}) {
	return db
		.prepare(
			`SELECT t.*, d.slug AS dep_slug, d.name AS dep_name, d.emoji AS dep_emoji, d.color AS dep_color,
			        u.name AS assignee_name, u.avatar_url AS assignee_avatar, u.color AS assignee_color
			 FROM tasks t
			 JOIN departments d ON d.id = t.department_id
			 LEFT JOIN users u ON u.id = t.assignee_id
			 WHERE (@dep IS NULL OR t.department_id = @dep)
			   AND (@ass IS NULL OR t.assignee_id = @ass)
			   AND (@done = 1 OR t.status != 'fertig')
			   -- Erledigtes verschwindet nach 60 Tagen vom Brett (bleibt aber in der Datenbank)
			   AND (t.status != 'fertig' OR t.updated_at > unixepoch() - 60 * 86400)
			 ORDER BY t.updated_at DESC
			 LIMIT 1000`
		)
		.all({ dep: departmentId, ass: assigneeId, done: includeDone ? 1 : 0 });
}

export function listUsers() {
	return db.prepare('SELECT id, name, avatar_url, color FROM users ORDER BY name COLLATE NOCASE').all();
}
