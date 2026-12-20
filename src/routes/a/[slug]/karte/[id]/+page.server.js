import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditMap } from '#lib/server/rechte.js';
import { chronikDerKarte } from '#lib/server/chronik.js';

export function load({ params, locals }) {
	const department = getDepartment(params.slug);
	const map = db
		.prepare('SELECT m.*, u.name AS owner_name FROM maps m LEFT JOIN users u ON u.id = m.owner_id WHERE m.id = ? AND m.department_id = ?')
		.get(Number(params.id), department.id);
	if (!map) error(404, 'Diese Karte gibt es nicht.');
	const nodes = db
		.prepare(
			`SELECT n.id, n.parent_id, n.text, n.x, n.y, n.color, n.shape, n.size, n.icon, n.collapsed, n.updated_at, u.name AS updated_by_name
			 FROM nodes n LEFT JOIN users u ON u.id = n.updated_by WHERE n.map_id = ? ORDER BY n.id`
		)
		.all(map.id);
	return { map, nodes, chronik: chronikDerKarte(map.id), canEditMap: canEditMap(locals.user, map, department) };
}
