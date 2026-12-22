// Manche KIs holen sich vor dem Anmelden eine Kennung ab (RFC 7591). Gespeichert wird dabei nichts: Entscheidend ist
// später nur, ob die Rückkehr-Adresse zu einem erlaubten Dienst gehört. Darum lässt sich hier auch nichts vollmüllen.
import { json } from '@sveltejs/kit';
import { dienstVon, neueKennung, scopeText } from '#lib/server/ki.js';
import { leseJson } from '#lib/server/json.js';
import { rateLimited, besucherIp } from '#lib/server/auth.js';

const nein = (error, error_description, status = 400) => json({ error, error_description }, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(event) {
	if (rateLimited('ki-registrieren:' + besucherIp(event), 30)) return nein('temporarily_unavailable', 'Zu viele Versuche. Kurz warten.', 429);
	let b;
	try {
		b = await leseJson(event.request);
	} catch {
		return nein('invalid_client_metadata', 'Erwartet wird JSON.');
	}
	const adressen = b.redirect_uris;
	if (!Array.isArray(adressen) || !adressen.length || adressen.length > 10 || !adressen.every((a) => typeof a === 'string' && dienstVon(a)))
		return nein('invalid_redirect_uri', 'Diese KI kennt die Werkbank nicht. Erlaubt sind Claude, ChatGPT und Programme auf dem eigenen Rechner.');
	return json(
		{
			client_id: neueKennung(),
			client_id_issued_at: Math.floor(Date.now() / 1000),
			client_name: typeof b.client_name === 'string' ? b.client_name.slice(0, 100) : 'KI',
			redirect_uris: adressen,
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			token_endpoint_auth_method: 'none',
			scope: scopeText(true)
		},
		{ status: 201, headers: { 'cache-control': 'no-store' } }
	);
}
