// Mindmap-Knoten laden (für die Seite und die Schnittstelle).
import { db } from './db.js';

/** Alle Knoten einer Karte, samt der Aufgabe, die aus einer Idee gemacht wurde (task_id, task_status, task_slug). */
export function knotenDerKarte(mapId) {
	return db
		.prepare(
			`SELECT n.id, n.parent_id, n.text, n.x, n.y, n.color, n.shape, n.size, n.icon, n.collapsed, n.updated_at,
			        u.name AS updated_by_name, t.id AS task_id, t.status AS task_status, td.slug AS task_slug
			 FROM nodes n
			 LEFT JOIN users u ON u.id = n.updated_by
			 LEFT JOIN tasks t ON t.node_id = n.id
			 LEFT JOIN departments td ON td.id = t.department_id
			 WHERE n.map_id = ? ORDER BY n.id`
		)
		.all(mapId);
}
