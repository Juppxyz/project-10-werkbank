// Der KI-Zugang: Hierhin schicken Claude und ChatGPT ihre Anfragen (MCP über HTTP).
// Prüft den Schlüssel, sagt dem Verlauf, welche KI von wem gerade arbeitet, und gibt an lib/server/mcp weiter.
import { json, redirect } from '@sveltejs/kit';
import { verbindungZu, dienstAn, scopeText } from '#lib/server/ki.js';
import { einstellungen } from '#lib/server/einstellungen.js';
import { rateLimited, besucherIp } from '#lib/server/auth.js';
import { mitAkteur } from '#lib/server/akteur.js';
import { leseText } from '#lib/server/json.js';
import { beantworte } from '#lib/server/mcp/protokoll.js';

const kopfzeilen = { 'cache-control': 'no-store' };
const nein = (status, message, kopf = {}) => json({ jsonrpc: '2.0', id: null, error: { code: -32600, message } }, { status, headers: { ...kopfzeilen, ...kopf } });

export async function POST(event) {
	const { request, url } = event;
	// Kein Zugriff aus fremden Webseiten heraus (die Server der KIs schicken kein Origin)
	const herkunft = request.headers.get('origin');
	if (herkunft != null && herkunft !== url.origin) return nein(403, 'Von dieser Seite aus geht das nicht.');

	const schluessel = request.headers.get('authorization')?.match(/^Bearer +([\w.~+/=-]+)$/i)?.[1];
	const wer = verbindungZu(schluessel);
	if (!wer) {
		if (rateLimited('ki-fremd:' + besucherIp(event), 60)) return nein(429, 'Zu viele Versuche. Kurz warten.', { 'retry-after': '60' });
		return nein(401, 'Nicht angemeldet.', {
			'www-authenticate':
				`Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp", scope="${scopeText(true)}"` +
				(schluessel ? ', error="invalid_token", error_description="Bitte neu anmelden"' : '')
		});
	}
	const { user, verbindung } = wer;
	if (!dienstAn(verbindung.dienst)) return nein(403, 'Der KI-Zugang der Werkbank ist gerade ausgeschaltet.');
	if (rateLimited('ki:' + user.id, 120)) return nein(429, 'Zu viele Anfragen. Kurz warten.', { 'retry-after': '60' });
	if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return nein(415, 'Erwartet wird JSON.');

	let nachricht;
	try {
		nachricht = leseText(await request.text());
	} catch (e) {
		if (e?.status === 413) throw e;
		return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Kein gültiges JSON.' } }, { status: 400, headers: kopfzeilen });
	}
	const darfSchreiben = verbindung.schreiben && einstellungen().ki_schreiben;
	const { status, body } = mitAkteur({ user, ki: { id: verbindung.id, name: verbindung.name } }, () =>
		beantworte(nachricht, request.headers, { user, verbindung, darfSchreiben, origin: url.origin })
	);
	return body == null ? new Response(null, { status, headers: kopfzeilen }) : json(body, { status, headers: kopfzeilen });
}

export function GET({ request }) {
	// Jemand hat die Adresse im Browser geöffnet: zur Anleitung
	if (request.headers.get('accept')?.includes('text/html')) redirect(303, '/ki');
	return new Response('Nur POST', { status: 405, headers: { allow: 'POST' } });
}
