// Aufgaben anlegen, ändern, löschen (wird vom Kanban-Board aufgerufen).
import { json, error } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { db } from '#lib/server/db.js';
import { STATUS } from '#lib/server/aufgaben.js';
import { requireEditDepartment, canEditMap, canDeleteTask } from '#lib/server/rechte.js';
import { eintragen } from '#lib/server/chronik.js';

const text = (v, max) => String(v ?? '').trim().slice(0, max);

function loadTask(id) {
	const t = db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id));
	if (!t) error(404, 'Aufgabe nicht gefunden');
	return t;
}
const dep = (id) => db.prepare('SELECT * FROM departments WHERE id = ?').get(id);

function checkAssignee(id) {
	if (id == null || id === '') return null;
	const u = db.prepare('SELECT id FROM users WHERE id = ?').get(Number(id));
	if (!u) error(400, 'Unbekannte Person');
	return u.id;
}

export async function POST({ request, locals }) {
	const body = await leseJson(request);
	if (body.node_id != null) return ausIdee(body, locals.user);
	const d = db.prepare('SELECT * FROM departments WHERE id = ?').get(Number(body.department_id));
	if (!d) error(400, 'Unbekannte Abteilung');
	requireEditDepartment(locals.user, d);
	const title = text(body.title, 200);
	if (!title) error(400, 'Titel fehlt');
	tagesgrenze(locals.user);
	const status = STATUS.includes(body.status) ? body.status : 'offen';
	const res = db
		.prepare('INSERT INTO tasks (department_id, title, description, status, assignee_id, created_by) VALUES (?, ?, ?, ?, ?, ?)')
		.run(d.id, title, text(body.description, 5000), status, checkAssignee(body.assignee_id), locals.user.id);
	return json({ id: Number(res.lastInsertRowid) });
}

function tagesgrenze(user) {
	const heute = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE created_by = ? AND created_at > unixepoch() - 86400').get(user.id).c;
	if (heute >= 300) error(429, 'Heute schon 300 Aufgaben angelegt. Morgen geht es weiter.');
}

/**
 * Aus einer Mindmap-Idee eine Aufgabe machen. Sie landet in der Abteilung der Karte.
 * Pro Idee gibt es höchstens eine Aufgabe; gibt es sie schon, kommt diese zurück.
 */
function ausIdee(body, user) {
	const n = db
		.prepare(
			`SELECT n.id, n.text, n.map_id, m.title AS map_title, m.department_id, m.owner_id
			 FROM nodes n JOIN maps m ON m.id = n.map_id WHERE n.id = ?`
		)
		.get(Number(body.node_id));
	if (!n) error(404, 'Diese Idee gibt es nicht (mehr).');
	const d = dep(n.department_id);
	requireEditDepartment(user, d);
	// Persönliche Karten ändert nur, wem sie gehört
	if (!canEditMap(user, n, d)) error(403, 'Diese Karte darfst du nicht bearbeiten.');
	const vorhanden = () => db.prepare('SELECT id FROM tasks WHERE node_id = ?').get(n.id);
	const alt = vorhanden();
	if (alt) return json({ id: alt.id, slug: d.slug, schonDa: true });
	tagesgrenze(user);
	const title = text(body.title, 200) || text(n.text, 200) || 'Neue Aufgabe';
	try {
		const id = db.transaction(() => {
			const res = db
				.prepare('INSERT INTO tasks (department_id, title, status, assignee_id, created_by, node_id) VALUES (?, ?, ?, ?, ?, ?)')
				.run(d.id, title, 'offen', checkAssignee(body.assignee_id), user.id, n.id);
			eintragen({ map: { id: n.map_id, department_id: d.id, title: n.map_title }, user, aktion: 'aufgabe', nodeId: n.id, text: n.text });
			return Number(res.lastInsertRowid);
		})();
		return json({ id, slug: d.slug });
	} catch (e) {
		// Zwei Klicks gleichzeitig: die andere Anfrage war schneller
		const doch = String(e?.code).startsWith('SQLITE_CONSTRAINT') && vorhanden();
		if (doch) return json({ id: doch.id, slug: d.slug, schonDa: true });
		throw e;
	}
}

export async function PATCH({ request, locals }) {
	const body = await leseJson(request);
	const t = loadTask(body.id);
	requireEditDepartment(locals.user, dep(t.department_id));

	const next = { ...t };
	if ('title' in body) next.title = text(body.title, 200) || t.title;
	if ('description' in body) next.description = text(body.description, 5000);
	if ('status' in body && STATUS.includes(body.status)) next.status = body.status;
	if ('assignee_id' in body) next.assignee_id = checkAssignee(body.assignee_id);
	if ('department_id' in body && Number(body.department_id) !== t.department_id) {
		const d = dep(Number(body.department_id));
		if (!d) error(400, 'Unbekannte Abteilung');
		requireEditDepartment(locals.user, d);
		next.department_id = d.id;
	}
	db.prepare(
		'UPDATE tasks SET title = ?, description = ?, status = ?, assignee_id = ?, department_id = ?, updated_at = unixepoch() WHERE id = ?'
	).run(next.title, next.description, next.status, next.assignee_id, next.department_id, t.id);
	return json({ ok: true });
}

export async function DELETE({ request, locals }) {
	const body = await leseJson(request);
	const t = loadTask(body.id);
	// Löschen: die eigenen Aufgaben (auch ohne Mitgliedschaft), fremde nur der Admin
	if (!canDeleteTask(locals.user, t)) error(403, 'Löschen darf nur, wer die Aufgabe angelegt hat (oder der Admin). Schieb sie sonst auf „Fertig“.');
	db.prepare('DELETE FROM tasks WHERE id = ?').run(t.id);
	return json({ ok: true });
}
