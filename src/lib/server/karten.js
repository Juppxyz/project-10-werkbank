// Mindmap-Karten und ihre Ideen: laden, prüfen, mehrere Ideen einsetzen.
// Gemeinsam genutzt von der Seite, der Schnittstelle (api/karten), dem KI-Zugang (mcp) und dem Verlauf.
import { error } from '@sveltejs/kit';
import { db } from './db.js';
import { eintragen } from './chronik.js';
import { rateLimited } from './auth.js';
import { formOk, groesseOk, symbolOk } from '../mindmap.js';

export const MAX_KNOTEN = 2000;
export const MAX_TIEFE = 50;
// Neue Ideen pro Person und Minute über „einsetzen“ (Einfügen, Duplizieren, Löschen rückgängig).
// Die Schreib-Bremse in hooks.server.js zählt nur Anfragen, eine Anfrage kann aber 500 Ideen anlegen.
const MAX_NEUE_PRO_MINUTE = 600;
// Verschobene Ideen pro Person und Minute (eine Anfrage kann eine ganze Karte verschieben). Reichlich zum Arbeiten,
// aber niemand soll den Verlauf mit Millionen Einträgen fluten. Zurücknehmen zählt mit (api/verlauf).
export const MAX_VERSCHOBEN_PRO_MINUTE = 20_000;

export const num = (v) => (Number.isFinite(Number(v)) ? Math.max(-100000, Math.min(100000, Number(v))) : 0);
export const farbeOk = (v) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : '#ffffff');
export const ideeText = (v) => String(v ?? '').trim().slice(0, 300) || '…';

export function ladeKarte(id) {
	const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(Number(id));
	if (!map) error(404, 'Karte nicht gefunden');
	const department = db.prepare('SELECT * FROM departments WHERE id = ?').get(map.department_id);
	return { map, department };
}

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

export const anzahlKnoten = (mapId) => db.prepare('SELECT COUNT(*) AS c FROM nodes WHERE map_id = ?').get(mapId).c;

/** Wie tief hängt ein Knoten? (Mitte = 1) */
export function tiefeVon(id) {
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
export function astVon(id) {
	return db
		.prepare(
			`WITH RECURSIVE ast(id, d) AS (
				SELECT ?, 1 UNION SELECT n.id, ast.d + 1 FROM nodes n JOIN ast ON n.parent_id = ast.id WHERE ast.d < 100
			) SELECT id, d FROM ast`
		)
		.all(id);
}

/**
 * Einen oder mehrere Äste auf einmal an „parent“ hängen. Rechte an der Karte prüft der Aufrufer.
 * list: { key, parent, text, x, y, color, shape, size, icon, collapsed };
 * parent = null heißt „direkt an die Idee“, sonst der key eines früheren Eintrags.
 * Gibt zurück, welche Nummer jeder key bekommen hat.
 * @returns {Map<string, number>}
 */
export function ideenEinsetzen(user, map, parent, list, grund = null) {
	if (!Array.isArray(list) || !list.length) error(400, 'Nichts zum Einfügen.');
	if (list.length > 500) error(400, 'Das sind zu viele Ideen auf einmal (höchstens 500).');
	if (anzahlKnoten(map.id) + list.length > MAX_KNOTEN) error(400, 'Die Karte ist voll.');
	if (rateLimited('knoten:' + user.id, MAX_NEUE_PRO_MINUTE, list.length))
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
				map.id, pid, ideeText(k.text), num(k.x), num(k.y), farbeOk(k.color),
				formOk(k.shape), groesseOk(k.size), symbolOk(k.icon), k.collapsed ? 1 : 0, user.id
			);
			ids.set(key, Number(res.lastInsertRowid));
			tiefe.set(key, d);
			// Rückgängig: Aufgabe wieder an die zurückgeholte Idee hängen
			if (grund === 'rueckgaengig' && k.task_id) neuVerknuepfen.run(Number(res.lastInsertRowid), Number(k.task_id), map.department_id);
		}
		eintragen({
			map,
			user,
			aktion: grund === 'rueckgaengig' ? 'wiederhergestellt' : 'eingefuegt',
			nodeId: ids.get(String(list[0].key)),
			text: ideeText(list[0].text),
			anzahl: list.length - 1
		});
	})();
	return ids;
}
