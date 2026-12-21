// Einstellungen der angemeldeten Person. Bisher nur: die eigene Farbe aus der Pipette der Mindmap.
import { json, error } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { db } from '#lib/server/db.js';

export async function PATCH({ request, locals }) {
	// Anmeldung prüft hooks.server.js schon; sicher ist sicher
	if (!locals.user) error(401, 'Nicht angemeldet');
	const body = await leseJson(request);
	if (!('eigene_farbe' in body)) error(400, 'Nichts zu speichern.');
	const farbe = body.eigene_farbe;
	if (farbe !== null && !/^#[0-9a-fA-F]{6}$/.test(String(farbe))) error(400, 'Das ist keine Farbe (erwartet: #rrggbb).');
	const wert = farbe === null ? null : String(farbe).toLowerCase();
	db.prepare('UPDATE users SET eigene_farbe = ? WHERE id = ?').run(wert, locals.user.id);
	return json({ eigene_farbe: wert });
}
