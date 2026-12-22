// Änderungen zurücknehmen. Mit „probe“ nur durchrechnen und sagen, was passieren würde.
import { json, error } from '@sveltejs/kit';
import { leseJson } from '#lib/server/json.js';
import { rateLimited } from '#lib/server/auth.js';
import { MAX_VERSCHOBEN_PRO_MINUTE } from '#lib/server/karten.js';
import { auswahlLesen, zuruecknehmen } from '#lib/server/verlauf.js';

export async function POST({ request, locals }) {
	if (!locals.user) error(401, 'Nicht angemeldet');
	if (rateLimited('zuruecknehmen:' + locals.user.id, 40)) error(429, 'Langsam! Warte eine Minute.');
	const body = await leseJson(request);
	if (!body.auswahl || typeof body.auswahl !== 'object') error(400, 'Was soll zurückgenommen werden?');
	const auswahl = auswahlLesen(body.auswahl);
	const nurProbe = body.probe !== false;
	// Wirklich zurücknehmen nur mit festen Grenzen aus der Vorschau: was seitdem dazukam, ist nicht dabei
	if (!nurProbe && (auswahl.von_id == null || auswahl.bis_id == null)) error(400, 'Bitte erst die Vorschau ansehen.');
	// Was dabei in den Verlauf geschrieben wird, zählt zur selben Bremse wie das Verschieben ganzer Karten
	const bremse = (n) => rateLimited('verschieben:' + locals.user.id, MAX_VERSCHOBEN_PRO_MINUTE, n);
	if (!nurProbe && bremse(0)) error(429, 'So viel in so kurzer Zeit? Warte eine Minute.');
	const ergebnis = zuruecknehmen(locals.user, auswahl, { nurProbe });
	if (!nurProbe) bremse(ergebnis.neu.anzahl);
	return json(ergebnis);
}
