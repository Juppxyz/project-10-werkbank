// Aufgaben laden, anlegen, ändern, löschen. Rechte und Grenzen stehen hier an einer Stelle,
// damit Browser (api/aufgaben) und KI-Zugang (mcp) genau dieselben Regeln haben.
import { error } from '@sveltejs/kit';
import { db } from './db.js';
import { canDeleteTask, canEditMap, requireEditDepartment } from './rechte.js';
import { eintragen } from './chronik.js';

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

// ---------- Ändern ----------
const text = (v, max) => String(v ?? '').trim().slice(0, max);
const abteilung = (id) => db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(id));

export function aufgabeLaden(id) {
	const t = db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id));
	if (!t) error(404, 'Aufgabe nicht gefunden');
	return t;
}

function zustaendig(id) {
	if (id == null || id === '') return null;
	const u = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(id));
	if (!u) error(400, 'Unbekannte Person');
	return u.id;
}

function tagesgrenze(user) {
	const heute = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE created_by = ? AND created_at > unixepoch() - 86400').get(user.id).c;
	if (heute >= 300) error(429, 'Heute schon 300 Aufgaben angelegt. Morgen geht es weiter.');
}

/** Neue Aufgabe. felder: department_id, title, description, status, assignee_id. */
export function aufgabeAnlegen(user, felder) {
	const d = abteilung(felder.department_id);
	if (!d) error(400, 'Unbekannte Abteilung');
	requireEditDepartment(user, d);
	const title = text(felder.title, 200);
	if (!title) error(400, 'Titel fehlt');
	tagesgrenze(user);
	const status = STATUS.includes(felder.status) ? felder.status : 'offen';
	const res = db
		.prepare('INSERT INTO tasks (department_id, title, description, status, assignee_id, created_by) VALUES (?, ?, ?, ?, ?, ?)')
		.run(d.id, title, text(felder.description, 5000), status, zustaendig(felder.assignee_id), user.id);
	return { id: Number(res.lastInsertRowid), slug: d.slug };
}

/**
 * Aus einer Mindmap-Idee eine Aufgabe machen. Sie landet in der Abteilung der Karte.
 * Pro Idee gibt es höchstens eine Aufgabe; gibt es sie schon, kommt diese zurück (schonDa).
 */
export function aufgabeAusIdee(user, felder) {
	const n = db
		.prepare(
			`SELECT n.id, n.text, n.map_id, m.title AS map_title, m.department_id, m.owner_id
			 FROM nodes n JOIN maps m ON m.id = n.map_id WHERE n.id = ?`
		)
		.get(Number(felder.node_id));
	if (!n) error(404, 'Diese Idee gibt es nicht (mehr).');
	const d = abteilung(n.department_id);
	requireEditDepartment(user, d);
	// Persönliche Karten ändert nur, wem sie gehört
	if (!canEditMap(user, n, d)) error(403, 'Diese Karte darfst du nicht bearbeiten.');
	// (sie kann inzwischen in eine andere Abteilung gewandert sein)
	const vorhanden = () => db.prepare('SELECT t.id, d.slug FROM tasks t JOIN departments d ON d.id = t.department_id WHERE t.node_id = ?').get(n.id);
	const alt = vorhanden();
	if (alt) return { ...alt, schonDa: true };
	tagesgrenze(user);
	const title = text(felder.title, 200) || text(n.text, 200) || 'Neue Aufgabe';
	const status = STATUS.includes(felder.status) ? felder.status : 'offen';
	try {
		const id = db.transaction(() => {
			const res = db
				.prepare('INSERT INTO tasks (department_id, title, description, status, assignee_id, created_by, node_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
				.run(d.id, title, text(felder.description, 5000), status, zustaendig(felder.assignee_id), user.id, n.id);
			eintragen({ map: { id: n.map_id, department_id: d.id, title: n.map_title }, user, aktion: 'aufgabe', nodeId: n.id, text: n.text });
			return Number(res.lastInsertRowid);
		})();
		return { id, slug: d.slug };
	} catch (e) {
		// Zwei Klicks gleichzeitig: die andere Anfrage war schneller
		const doch = String(e?.code).startsWith('SQLITE_CONSTRAINT') && vorhanden();
		if (doch) return { ...doch, schonDa: true };
		throw e;
	}
}

/** Aufgabe ändern. Nur Felder, die in „felder“ wirklich vorkommen, werden angefasst. */
export function aufgabeAendern(user, id, felder) {
	const t = aufgabeLaden(id);
	requireEditDepartment(user, abteilung(t.department_id));
	const next = { ...t };
	if ('title' in felder) next.title = text(felder.title, 200) || t.title;
	if ('description' in felder) next.description = text(felder.description, 5000);
	if ('status' in felder && STATUS.includes(felder.status)) next.status = felder.status;
	if ('assignee_id' in felder) next.assignee_id = zustaendig(felder.assignee_id);
	if ('department_id' in felder && Number(felder.department_id) !== t.department_id) {
		const d = abteilung(felder.department_id);
		if (!d) error(400, 'Unbekannte Abteilung');
		requireEditDepartment(user, d);
		next.department_id = d.id;
	}
	db.prepare(
		'UPDATE tasks SET title = ?, description = ?, status = ?, assignee_id = ?, department_id = ?, updated_at = unixepoch() WHERE id = ?'
	).run(next.title, next.description, next.status, next.assignee_id, next.department_id, t.id);
	return next;
}

export function aufgabeLoeschen(user, id) {
	const t = aufgabeLaden(id);
	// Löschen: die eigenen Aufgaben (auch ohne Mitgliedschaft), fremde nur der Admin
	if (!canDeleteTask(user, t)) error(403, 'Löschen darf nur, wer die Aufgabe angelegt hat (oder der Admin). Schieb sie sonst auf „Fertig“.');
	db.prepare('DELETE FROM tasks WHERE id = ?').run(t.id);
}
