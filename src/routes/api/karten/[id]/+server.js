// Mindmap-Daten lesen und ändern.
import { json, error } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { db, detachNodes } from '#lib/server/db.js';
import { canEditMap } from '#lib/server/rechte.js';
import { eintragen, chronikDerKarte } from '#lib/server/chronik.js';
import { formOk, groesseOk, symbolOk } from '#lib/mindmap.js';
import { rateLimited } from '#lib/server/auth.js';
import { knotenDerKarte } from '#lib/server/karten.js';

function loadMap(id) {
	const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(Number(id));
	if (!map) error(404, 'Karte nicht gefunden');
	const department = db.prepare('SELECT * FROM departments WHERE id = ?').get(map.department_id);
	return { map, department };
}

const nodesOf = knotenDerKarte;

const num = (v) => (Number.isFinite(Number(v)) ? Math.max(-100000, Math.min(100000, Number(v))) : 0);
const color = (v) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : '#ffffff');
const text = (v) => String(v ?? '').trim().slice(0, 300) || '…';
const MAX_KNOTEN = 2000;
const MAX_TIEFE = 50;
// Neue Ideen pro Person und Minute über „einsetzen“ (Einfügen, Duplizieren, Löschen rückgängig).
// Die Schreib-Bremse in hooks.server.js zählt nur Anfragen, eine Anfrage kann aber 500 Ideen anlegen.
const MAX_NEUE_PRO_MINUTE = 600;

/** Wie tief hängt ein Knoten? (Mitte = 1) */
function tiefeVon(id) {
	return db
		.prepare(
			`WITH RECURSIVE hoch(id, p, d) AS (
				SELECT id, parent_id, 1 FROM nodes WHERE id = ?
				UNION ALL SELECT n.id, n.parent_id, d + 1 FROM nodes n JOIN hoch ON n.id = hoch.p WHERE d < 100
			) SELECT MAX(d) AS d FROM hoch`
		)
		.get(id).d;
}

/** Alle Knoten eines Astes (der Knoten selbst plus alles darunter) mit ihrer Tiefe im Ast (Knoten selbst = 1). */
function astVon(id) {
	return db
		.prepare(
			`WITH RECURSIVE ast(id, d) AS (
				SELECT ?, 1 UNION SELECT n.id, ast.d + 1 FROM nodes n JOIN ast ON n.parent_id = ast.id WHERE ast.d < 100
			) SELECT id, d FROM ast`
		)
		.all(id);
}

const anzahlKnoten = (mapId) => db.prepare('SELECT COUNT(*) AS c FROM nodes WHERE map_id = ?').get(mapId).c;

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
		if (anzahlKnoten(map.id) >= MAX_KNOTEN) error(400, 'Die Karte ist voll.');
		// Tiefe begrenzen: sehr lange Ketten machen das Löschen langsam und sind nie sinnvoll
		if (tiefeVon(parent.id) >= MAX_TIEFE) error(400, 'So tief verschachtelt geht es nicht. Häng die Idee weiter oben an.');
		const res = db
			.prepare('INSERT INTO nodes (map_id, parent_id, text, x, y, color, shape, size, icon, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.run(map.id, parent.id, text(b.text), num(b.x), num(b.y), color(b.color ?? '#ffffff'), formOk(b.shape), groesseOk(b.size), symbolOk(b.icon), uid);
		result = { id: Number(res.lastInsertRowid) };
		log({ aktion: 'idee_neu', nodeId: result.id, text: text(b.text) });
	} else if (b.op === 'update') {
		const n = own(b.id);
		const neu = {
			text: 'text' in b ? text(b.text) : n.text,
			x: 'x' in b ? num(b.x) : n.x,
			y: 'y' in b ? num(b.y) : n.y,
			color: 'color' in b ? color(b.color) : n.color,
			shape: 'shape' in b ? formOk(b.shape) : n.shape,
			size: 'size' in b ? groesseOk(b.size) : n.size,
			icon: 'icon' in b ? symbolOk(b.icon) : n.icon,
			collapsed: 'collapsed' in b ? (b.collapsed ? 1 : 0) : n.collapsed,
			parent_id: n.parent_id
		};
		// Umhängen: Knoten samt Ast an eine andere Idee hängen
		let neuerElternteil = null;
		if ('parent_id' in b && Number(b.parent_id) !== n.parent_id) {
			if (n.parent_id == null) error(400, 'Die Mitte kann man nicht umhängen.');
			neuerElternteil = own(b.parent_id);
			const ast = astVon(n.id);
			if (ast.some((a) => a.id === neuerElternteil.id)) error(400, 'Eine Idee kann nicht an ihre eigene Unteridee gehängt werden.');
			const hoehe = Math.max(...ast.map((a) => a.d));
			if (tiefeVon(neuerElternteil.id) + hoehe > MAX_TIEFE) error(400, 'So tief verschachtelt geht es nicht.');
			neu.parent_id = neuerElternteil.id;
		}
		db.prepare(
			'UPDATE nodes SET text = ?, x = ?, y = ?, color = ?, shape = ?, size = ?, icon = ?, collapsed = ?, parent_id = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ?'
		).run(neu.text, neu.x, neu.y, neu.color, neu.shape, neu.size, neu.icon, neu.collapsed, neu.parent_id, uid, n.id);
		if (neuerElternteil) log({ aktion: 'umgehaengt', nodeId: n.id, text: neu.text, alt: neuerElternteil.text });
		if (neu.shape !== n.shape || neu.size !== n.size || neu.icon !== n.icon) log({ aktion: 'aussehen', nodeId: n.id, text: neu.text });
		if (neu.text !== n.text) log({ aktion: 'umbenannt', nodeId: n.id, text: neu.text, alt: n.text });
		if (neu.color !== n.color) log({ aktion: 'farbe', nodeId: n.id, text: neu.text });
		if (neu.x !== n.x || neu.y !== n.y) log({ aktion: 'verschoben', nodeId: n.id, text: neu.text });
	} else if (b.op === 'move') {
		// mehrere Knoten auf einmal verschieben (z. B. ein ganzer Ast)
		const list = Array.isArray(b.nodes) ? b.nodes.filter((n) => n && typeof n === 'object').slice(0, 2000) : [];
		const stmt = db.prepare('UPDATE nodes SET x = ?, y = ?, updated_at = unixepoch(), updated_by = ? WHERE id = ? AND map_id = ?');
		// dx/dy statt x/y: um so viel verschieben, vom Platz in der Datenbank aus (Ziehen eines Astes).
		// So bleibt, was jemand anderes gerade an einer Unteridee verschoben hat.
		const um = db.prepare('UPDATE nodes SET x = MAX(-100000, MIN(100000, x + ?)), y = MAX(-100000, MIN(100000, y + ?)), updated_at = unixepoch(), updated_by = ? WHERE id = ? AND map_id = ?');
		let bewegt = 0; // nur Ideen dieser Karte zählen
		db.transaction(() => {
			for (const n of list)
				bewegt += ('dx' in n ? um.run(num(n.dx), num(n.dy), uid, Number(n.id), map.id) : stmt.run(num(n.x), num(n.y), uid, Number(n.id), map.id)).changes;
		})();
		if (b.grund === 'karte' && bewegt) {
			// „Neu anordnen": die ganze Karte
			log({ aktion: 'neu_angeordnet' });
		} else if (b.grund === 'ast' && bewegt) {
			// „Nur den ausgewählten Ast": start_id ist die gewählte Idee, deren Ast aufgeräumt wurde
			const start = db.prepare('SELECT id, text FROM nodes WHERE id = ? AND map_id = ?').get(Number(b.start_id), map.id);
			if (start) log({ aktion: 'aufgeraeumt', nodeId: start.id, text: start.text });
		} else {
			// Der erste Knoten der Liste ist der, den man gezogen hat (der Rest ist sein Ast)
			const erster = list.length ? db.prepare('SELECT id, text FROM nodes WHERE id = ? AND map_id = ?').get(Number(list[0].id), map.id) : null;
			if (erster) log({ aktion: 'verschoben', nodeId: erster.id, text: erster.text });
		}
	} else if (b.op === 'einsetzen') {
		// Einen oder mehrere Äste auf einmal einfügen: beim Einfügen aus der Zwischenablage,
		// beim Duplizieren und wenn „Löschen" rückgängig gemacht wird.
		// nodes: Liste von { key, parent, text, x, y, color, shape, size, icon, collapsed };
		// parent = null heißt „direkt an parent_id", sonst der key eines früheren Eintrags.
		const parent = own(b.parent_id);
		const list = Array.isArray(b.nodes) ? b.nodes : [];
		if (!list.length) error(400, 'Nichts zum Einfügen.');
		if (list.length > 500) error(400, 'Das sind zu viele Ideen auf einmal (höchstens 500).');
		if (anzahlKnoten(map.id) + list.length > MAX_KNOTEN) error(400, 'Die Karte ist voll.');
		if (rateLimited('knoten:' + uid, MAX_NEUE_PRO_MINUTE, list.length))
			error(429, 'So viele neue Ideen in so kurzer Zeit? Warte eine Minute und versuch es dann noch mal.');
		const basisTiefe = tiefeVon(parent.id);
		const ids = new Map(); // key -> neue id
		const tiefe = new Map(); // key -> Tiefe im eingefügten Ast
		const stmt = db.prepare(
			'INSERT INTO nodes (map_id, parent_id, text, x, y, color, shape, size, icon, collapsed, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
		);
		// Nur Aufgaben ohne Idee aus derselben Abteilung wieder anhängen (nichts Fremdes übernehmen)
		const neuVerknuepfen = db.prepare('UPDATE tasks SET node_id = ? WHERE id = ? AND node_id IS NULL AND department_id = ?');
		db.transaction(() => {
			for (const k of list) {
				if (!k || typeof k !== 'object') error(400, 'Ungültige Idee');
				const key = String(k.key);
				if (ids.has(key)) error(400, 'Doppelte Idee');
				const oben = k.parent == null;
				const pid = oben ? parent.id : ids.get(String(k.parent));
				if (pid == null) error(400, 'Ungültige Reihenfolge');
				const d = oben ? 1 : tiefe.get(String(k.parent)) + 1;
				if (basisTiefe + d > MAX_TIEFE) error(400, 'So tief verschachtelt geht es nicht.');
				const res = stmt.run(
					map.id, pid, text(k.text), num(k.x), num(k.y), color(k.color),
					formOk(k.shape), groesseOk(k.size), symbolOk(k.icon), k.collapsed ? 1 : 0, uid
				);
				ids.set(key, Number(res.lastInsertRowid));
				tiefe.set(key, d);
				// Rückgängig: Aufgabe wieder an die zurückgeholte Idee hängen
				if (b.grund === 'rueckgaengig' && k.task_id) neuVerknuepfen.run(Number(res.lastInsertRowid), Number(k.task_id), map.department_id);
			}
		})();
		const erster = list[0];
		log({
			aktion: b.grund === 'rueckgaengig' ? 'wiederhergestellt' : 'eingefuegt',
			nodeId: ids.get(String(erster.key)),
			text: text(erster.text),
			anzahl: list.length - 1
		});
		result = { ids: Object.fromEntries(ids) };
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
