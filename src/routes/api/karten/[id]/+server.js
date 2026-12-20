// Mindmap-Daten lesen und ändern.
import { json, error } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { db, detachNodes } from '#lib/server/db.js';
import { canEditMap } from '#lib/server/rechte.js';
import { eintragen, chronikDerKarte } from '#lib/server/chronik.js';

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
	return json({ map, nodes: nodesOf(map.id), chronik: chronikDerKarte(map.id), canEdit: canEditMap(locals.user, map, department) });
}

export async function POST({ params, request, locals }) {
	const { map, department } = loadMap(params.id);
	if (!canEditMap(locals.user, map, department)) error(403, 'Diese Karte darfst du nicht bearbeiten.');
	const b = await leseJson(request);
	const uid = locals.user.id;
	const log = (e) => eintragen({ map, user: locals.user, ...e });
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
		// Tiefe begrenzen: sehr lange Ketten machen das Löschen langsam und sind nie sinnvoll
		const tiefe = db
			.prepare(
				`WITH RECURSIVE hoch(id, p, d) AS (
					SELECT id, parent_id, 1 FROM nodes WHERE id = ?
					UNION ALL SELECT n.id, n.parent_id, d + 1 FROM nodes n JOIN hoch ON n.id = hoch.p WHERE d < 100
				) SELECT MAX(d) AS d FROM hoch`
			)
			.get(parent.id).d;
		if (tiefe >= 50) error(400, 'So tief verschachtelt geht es nicht. Häng die Idee weiter oben an.');
		const res = db
			.prepare('INSERT INTO nodes (map_id, parent_id, text, x, y, color, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.run(map.id, parent.id, text(b.text), num(b.x), num(b.y), color(b.color ?? '#ffffff'), uid);
		result = { id: Number(res.lastInsertRowid) };
		log({ aktion: 'idee_neu', nodeId: result.id, text: text(b.text) });
	} else if (b.op === 'update') {
		const n = own(b.id);
		const neu = {
			text: 'text' in b ? text(b.text) : n.text,
			x: 'x' in b ? num(b.x) : n.x,
			y: 'y' in b ? num(b.y) : n.y,
			color: 'color' in b ? color(b.color) : n.color
		};
		db.prepare('UPDATE nodes SET text = ?, x = ?, y = ?, color = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ?').run(
			neu.text, neu.x, neu.y, neu.color, uid, n.id
		);
		if (neu.text !== n.text) log({ aktion: 'umbenannt', nodeId: n.id, text: neu.text, alt: n.text });
		if (neu.color !== n.color) log({ aktion: 'farbe', nodeId: n.id, text: neu.text });
		if (neu.x !== n.x || neu.y !== n.y) log({ aktion: 'verschoben', nodeId: n.id, text: neu.text });
	} else if (b.op === 'move') {
		// mehrere Knoten auf einmal verschieben (z. B. ein ganzer Ast)
		const list = Array.isArray(b.nodes) ? b.nodes.slice(0, 2000) : [];
		const stmt = db.prepare('UPDATE nodes SET x = ?, y = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ? AND map_id = ?');
		db.transaction(() => {
			for (const n of list) stmt.run(num(n.x), num(n.y), uid, Number(n.id), map.id);
		})();
		// Der erste Knoten der Liste ist der, den man gezogen hat (der Rest ist sein Ast)
		const erster = list.length ? db.prepare('SELECT id, text FROM nodes WHERE id = ? AND map_id = ?').get(Number(list[0].id), map.id) : null;
		if (erster) log({ aktion: 'verschoben', nodeId: erster.id, text: erster.text });
	} else if (b.op === 'delete') {
		const n = own(b.id);
		if (n.parent_id == null) error(400, 'Die Mitte kann man nicht löschen.');
		// ganzen Ast einsammeln und ohne lange Kaskaden löschen
		db.transaction(() => {
			const ids = db
				.prepare(
					`WITH RECURSIVE ast(id) AS (
						SELECT ? UNION SELECT n.id FROM nodes n JOIN ast ON n.parent_id = ast.id
					) SELECT id FROM ast`
				)
				.all(n.id)
				.map((r) => r.id);
			const platz = ids.map(() => '?').join(',');
			detachNodes(`id IN (${platz})`, ...ids);
			db.prepare(`DELETE FROM nodes WHERE id IN (${platz})`).run(...ids);
			log({ aktion: 'geloescht', nodeId: n.id, text: n.text, anzahl: ids.length - 1 });
		})();
	} else {
		error(400, 'Unbekannte Aktion');
	}
	db.prepare('UPDATE maps SET updated_at = unixepoch() WHERE id = ?').run(map.id);
	return json({ ...result, nodes: nodesOf(map.id), chronik: chronikDerKarte(map.id) });
}
