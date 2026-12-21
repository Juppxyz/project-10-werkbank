import { db } from './db.js';
import { canDeleteTask } from './rechte.js';

export const STATUS = ['offen', 'arbeit', 'fertig'];

/**
 * Aufgaben laden, optional gefiltert nach Abteilung oder zuständiger Person.
 * extraId: diese eine Aufgabe auch dann mitladen, wenn sie schon lange erledigt ist (Link aus der Mindmap).
 * user: wer die Seite ansieht. Jede Aufgabe bekommt darf_loeschen (für den Löschen-Knopf).
 */
export function listTasks({ departmentId = null, assigneeId = null, includeDone = true, extraId = null, user = null } = {}) {
	return db
		.prepare(
			`SELECT t.*, d.slug AS dep_slug, d.name AS dep_name, d.emoji AS dep_emoji, d.color AS dep_color,
			        u.name AS assignee_name, u.avatar_url AS assignee_avatar, u.color AS assignee_color,
			        c.name AS created_by_name,
			        n.map_id AS map_id, mm.title AS map_title, md.slug AS map_slug
			 FROM tasks t
			 JOIN departments d ON d.id = t.department_id
			 LEFT JOIN users u ON u.id = t.assignee_id
			 LEFT JOIN users c ON c.id = t.created_by
			 -- Aufgabe aus einer Mindmap-Idee: Karte dazu, damit man zurückspringen kann
			 LEFT JOIN nodes n ON n.id = t.node_id
			 LEFT JOIN maps mm ON mm.id = n.map_id
			 LEFT JOIN departments md ON md.id = mm.department_id
			 WHERE (@dep IS NULL OR t.department_id = @dep)
			   AND (@ass IS NULL OR t.assignee_id = @ass)
			   AND (@done = 1 OR t.status != 'fertig')
			   -- Erledigtes verschwindet nach 60 Tagen vom Brett (bleibt aber in der Datenbank)
			   AND (t.status != 'fertig' OR t.updated_at > unixepoch() - 60 * 86400 OR t.id = @extra)
			 ORDER BY t.updated_at DESC
			 LIMIT 1000`
		)
		.all({ dep: departmentId, ass: assigneeId, done: includeDone ? 1 : 0, extra: extraId })
		.map((t) => ({ ...t, darf_loeschen: canDeleteTask(user, t) }));
}

export function listUsers() {
	return db.prepare('SELECT id, name, avatar_url, color FROM users ORDER BY name COLLATE NOCASE').all();
}
