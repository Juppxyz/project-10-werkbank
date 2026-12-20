import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditMap } from '#lib/server/rechte.js';

export function load({ params, locals }) {
	const department = getDepartment(params.slug);
	const map = db
		.prepare('SELECT m.*, u.name AS owner_name FROM maps m LEFT JOIN users u ON u.id = m.owner_id WHERE m.id = ? AND m.department_id = ?')
		.get(Number(params.id), department.id);
	if (!map) error(404, 'Diese Karte gibt es nicht.');
	const nodes = db.prepare('SELECT id, parent_id, text, x, y, color FROM nodes WHERE map_id = ? ORDER BY id').all(map.id);
	return { map, nodes, canEditMap: canEditMap(locals.user, map, department) };
}
