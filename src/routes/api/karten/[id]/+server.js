// Mindmap-Daten lesen und ändern.
import { json, error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { canEditMap } from '#lib/server/rechte.js';

function loadMap(id) {
	const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(Number(id));
	if (!map) error(404, 'Karte nicht gefunden');
	const department = db.prepare('SELECT * FROM departments WHERE id = ?').get(map.department_id);
	return { map, department };
}

const nodesOf = (mapId) =>
	db
		.prepare(
			`SELECT n.id, n.parent_id, n.text, n.x, n.y, n.color, n.updated_at, u.name AS updated_by_name
			 FROM nodes n LEFT JOIN users u ON u.id = n.updated_by WHERE n.map_id = ? ORDER BY n.id`
		)
		.all(mapId);

const num = (v) => (Number.isFinite(Number(v)) ? Math.max(-100000, Math.min(100000, Number(v))) : 0);
const color = (v) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : '#ffffff');
const text = (v) => String(v ?? '').trim().slice(0, 300) || '…';

export function GET({ params, locals }) {
	const { map, department } = loadMap(params.id);
	return json({ map, nodes: nodesOf(map.id), canEdit: canEditMap(locals.user, map, department) });
}

export async function POST({ params, request, locals }) {
	const { map, department } = loadMap(params.id);
	if (!canEditMap(locals.user, map, department)) error(403, 'Diese Karte darfst du nicht bearbeiten.');
	const b = await request.json();
	const uid = locals.user.id;
	const own = (id) => {
		const n = db.prepare('SELECT * FROM nodes WHERE id = ? AND map_id = ?').get(Number(id), map.id);
		if (!n) error(404, 'Knoten nicht gefunden');
		return n;
	};

	let result = {};
	if (b.op === 'add') {
		const parent = own(b.parent_id);
		const count = db.prepare('SELECT COUNT(*) AS c FROM nodes WHERE map_id = ?').get(map.id).c;
		if (count >= 2000) error(400, 'Die Karte ist voll.');
		const res = db
			.prepare('INSERT INTO nodes (map_id, parent_id, text, x, y, color, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.run(map.id, parent.id, text(b.text), num(b.x), num(b.y), color(b.color ?? '#ffffff'), uid);
		result = { id: Number(res.lastInsertRowid) };
	} else if (b.op === 'update') {
		const n = own(b.id);
		db.prepare('UPDATE nodes SET text = ?, x = ?, y = ?, color = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ?').run(
			'text' in b ? text(b.text) : n.text,
			'x' in b ? num(b.x) : n.x,
			'y' in b ? num(b.y) : n.y,
			'color' in b ? color(b.color) : n.color,
			uid,
			n.id
		);
	} else if (b.op === 'move') {
		// mehrere Knoten auf einmal verschieben (z. B. ein ganzer Ast)
		const list = Array.isArray(b.nodes) ? b.nodes.slice(0, 2000) : [];
		const stmt = db.prepare('UPDATE nodes SET x = ?, y = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ? AND map_id = ?');
		db.transaction(() => {
			for (const n of list) stmt.run(num(n.x), num(n.y), uid, Number(n.id), map.id);
		})();
	} else if (b.op === 'delete') {
		const n = own(b.id);
		if (n.parent_id == null) error(400, 'Die Mitte kann man nicht löschen.');
		db.prepare('DELETE FROM nodes WHERE id = ?').run(n.id);
	} else {
		error(400, 'Unbekannte Aktion');
	}
	db.prepare('UPDATE maps SET updated_at = unixepoch() WHERE id = ?').run(map.id);
	return json({ ...result, nodes: nodesOf(map.id) });
}
