// Hier tauscht die KI ihren Code gegen Schlüssel und erneuert sie später (OAuth 2.1 Token Endpoint).
import { json } from '@sveltejs/kit';
import { codeEinloesen, erneuern, meintUns, TokenFehler } from '#lib/server/ki.js';
import { rateLimited, besucherIp } from '#lib/server/auth.js';

const kopf = { 'cache-control': 'no-store', pragma: 'no-cache' };
const nein = (error, error_description, status = 400) => json({ error, error_description }, { status, headers: kopf });

export async function POST(event) {
	if (rateLimited('ki-token:' + besucherIp(event), 120)) return nein('temporarily_unavailable', 'Zu viele Versuche. Kurz warten.', 429);
	if (!event.request.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded'))
		return nein('invalid_request', 'Erwartet wird application/x-www-form-urlencoded.');
	const f = new URLSearchParams(await event.request.text());
	const clientId = f.get('client_id');
	if (!clientId) return nein('invalid_request', 'client_id fehlt.');
	if (!meintUns(f.get('resource'), event.url.origin)) return nein('invalid_target', 'Diese Adresse gehört nicht zur Werkbank.');
	try {
		switch (f.get('grant_type')) {
			case 'authorization_code':
				return json(codeEinloesen({ code: f.get('code'), clientId, redirectUri: f.get('redirect_uri'), verifier: f.get('code_verifier') }), { headers: kopf });
			case 'refresh_token':
				return json(erneuern({ token: f.get('refresh_token'), clientId }), { headers: kopf });
			default:
				return nein('unsupported_grant_type', 'Unbekannte Art der Anfrage.');
		}
	} catch (e) {
		if (e instanceof TokenFehler) return nein(e.kuerzel, e.message, e.kuerzel === 'temporarily_unavailable' ? 503 : 400);
		throw e;
	}
}
