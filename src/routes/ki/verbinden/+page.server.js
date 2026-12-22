// Eine KI möchte sich verbinden: anzeigen, wer da fragt, und die Person entscheiden lassen (OAuth 2.1 Authorization Endpoint).
// Weitergeleitet wird nur zu Adressen aus der festen Liste in lib/server/ki.js.
import { fail, redirect } from '@sveltejs/kit';
import { dienstVon, dienstAn, dienstName, dienstImSatz, kennungPasst, meintUns, codeAusstellen, adresse, SCHREIBEN } from '#lib/server/ki.js';
import { einstellungen } from '#lib/server/einstellungen.js';
import { rateLimited } from '#lib/server/auth.js';

const ANGABEN = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'];

/** Anfrage prüfen. Entweder { problem } (nur anzeigen), { zurueck } (Fehler an die KI melden) oder { anfrage }. */
function pruefen(p, origin) {
	// Doppelte Angaben gibt es bei ehrlichen Anfragen nicht. Damit könnte ein fremder Server eine unserer Prüfungen umgehen.
	if (ANGABEN.some((k) => p.getAll(k).length > 1)) return { problem: 'doppelt' };
	const redirectUri = p.get('redirect_uri');
	const clientId = p.get('client_id');
	if (!redirectUri || !clientId) return { problem: 'unvollstaendig' };
	const dienst = dienstVon(redirectUri);
	if (!dienst) return { problem: 'unbekannt', ziel: hostVon(redirectUri) };
	if (!kennungPasst(dienst, clientId)) return { problem: 'unbekannt', ziel: hostVon(clientId) };
	if (!einstellungen().ki_an) return { problem: 'aus' };
	if (!dienstAn(dienst)) return { problem: 'dienst-aus', name: dienstName(dienst) };

	const antwort = (werte) => {
		const u = new URL(redirectUri);
		for (const [k, v] of Object.entries(werte)) u.searchParams.set(k, v);
		if (p.get('state') != null) u.searchParams.set('state', p.get('state'));
		u.searchParams.set('iss', origin); // sagt der KI, dass die Antwort wirklich von hier kommt (RFC 9207)
		return u.href;
	};
	const zurueck = (error, error_description) => ({ zurueck: antwort({ error, error_description }) });
	if (p.get('response_type') !== 'code') return zurueck('unsupported_response_type', 'Nur response_type=code.');
	const challenge = p.get('code_challenge');
	if (p.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(challenge ?? '')) return zurueck('invalid_request', 'PKCE mit S256 ist Pflicht.');
	if (!meintUns(p.get('resource'), origin)) return zurueck('invalid_target', 'Diese Adresse gehört nicht zur Werkbank.');
	const scope = p.get('scope');
	return {
		anfrage: { dienst, clientId, redirectUri, challenge, antwort },
		// Fragt die KI ausdrücklich nur nach „lesen“, bieten wir nichts anderes an
		schreibenMoeglich: einstellungen().ki_schreiben && (!scope || scope.split(' ').includes(SCHREIBEN))
	};
}

function hostVon(adresse) {
	try {
		return new URL(adresse).host.slice(0, 100) || 'unbekannt';
	} catch {
		return 'unbekannt';
	}
}

export function load({ url }) {
	const r = pruefen(url.searchParams, url.origin);
	if (r.problem) return { problem: r.problem, ziel: r.ziel ?? null, name: r.name ?? null };
	if (r.zurueck) redirect(302, r.zurueck, { external: [new URL(r.zurueck).origin] });
	const { dienst, redirectUri } = r.anfrage;
	const frage = new URLSearchParams(ANGABEN.flatMap((k) => (url.searchParams.has(k) ? [[k, url.searchParams.get(k)]] : [])));
	return {
		name: dienstName(dienst),
		imSatz: dienstImSatz(dienst),
		ziel: hostVon(redirectUri),
		adresse: adresse(url.origin),
		schreibenMoeglich: r.schreibenMoeglich,
		schreibenAus: !einstellungen().ki_schreiben,
		frage: frage.toString()
	};
}

export const actions = {
	// Gibt die Adresse zurück, zu der der Browser dann geht. Direkt weiterleiten verhindert unsere
	// Sicherheitsregel für Formulare (form-action 'self'), und das soll auch so bleiben.
	antworten: async ({ request, locals, url }) => {
		if (rateLimited('ki-verbinden:' + locals.user.id, 20)) return fail(429, { fehler: 'Zu viele Versuche. Kurz warten.' });
		const f = await request.formData();
		// Alles noch einmal prüfen, nicht auf die Anzeige verlassen
		const r = pruefen(new URLSearchParams(String(f.get('frage') ?? '')), url.origin);
		if (r.problem) return fail(400, { fehler: 'Die Anfrage passt nicht mehr. Fang in der KI noch einmal von vorn an.' });
		if (r.zurueck) return { weiter: r.zurueck };
		if (f.get('antwort') !== 'ja') return { weiter: r.anfrage.antwort({ error: 'access_denied', error_description: 'Abgelehnt.' }) };
		const { dienst, clientId, redirectUri, challenge, antwort } = r.anfrage;
		const schreiben = r.schreibenMoeglich && f.get('recht') === 'schreiben';
		const code = codeAusstellen({ user: locals.user, dienst, clientId, redirectUri, challenge, schreiben });
		return { weiter: antwort({ code }) };
	}
};
