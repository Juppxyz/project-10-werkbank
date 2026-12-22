// Aufgaben anlegen, ändern, löschen (wird vom Kanban-Board und der Mindmap aufgerufen).
// Die Regeln (wer darf was, Grenzen) stehen in lib/server/aufgaben.js.
import { json } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { aufgabeAnlegen, aufgabeAusIdee, aufgabeAendern, aufgabeLoeschen } from '#lib/server/aufgaben.js';

export async function POST({ request, locals }) {
	const body = await leseJson(request);
	// Aus einer Idee: nur Titel und Person übernehmen, der Rest kommt aus der Karte
	if (body.node_id != null)
		return json(aufgabeAusIdee(locals.user, { node_id: body.node_id, title: body.title, assignee_id: body.assignee_id }));
	return json({ id: aufgabeAnlegen(locals.user, body).id });
}

export async function PATCH({ request, locals }) {
	const body = await leseJson(request);
	aufgabeAendern(locals.user, body.id, body);
	return json({ ok: true });
}

export async function DELETE({ request, locals }) {
	const body = await leseJson(request);
	aufgabeLoeschen(locals.user, body.id);
	return json({ ok: true });
}
