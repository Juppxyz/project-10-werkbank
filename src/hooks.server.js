import { redirect } from '@sveltejs/kit';
import { getSessionUser, SESSION_COOKIE, cleanupSessions, rateLimited, istPlattform } from '#lib/server/auth.js';
import { mitAkteur } from '#lib/server/akteur.js';
import { merkeWeiter } from '#lib/server/weiter.js';
import { verlaufAufraeumen } from '#lib/server/verlauf.js';
import { kiAufraeumen } from '#lib/server/ki.js';

// Diese Seiten sind ohne Anmeldung erreichbar. Wir vergleichen mit der Route (event.route.id),
// nicht mit der rohen Adresse: so helfen Tricks wie /%61dmin nicht weiter.
const PUBLIC_ROUTES = new Set(['/login', '/auth/discord', '/auth/discord/callback', '/auth/dev', '/einladung/[code]', '/logout']);

// Diese Adressen rufen die Server von Claude und ChatGPT auf, nicht der Browser einer Person. Cookies zählen hier nicht:
// /mcp prüft selbst den Schlüssel der Verbindung, die anderen geben nur Auskunft oder tauschen Codes (siehe lib/server/ki.js).
const KI_ROUTEN = new Set([
	'/mcp', '/ki/token', '/ki/registrieren', '/ki/widerrufen',
	'/[x+2e]well-known/oauth-protected-resource/[...pfad]', '/[x+2e]well-known/oauth-authorization-server/[...pfad]'
]);

// So groß darf eine Anfrage sein. Nur beim Hochladen von Bildern gilt die größere Grenze aus docker-compose.yml (BODY_SIZE_LIMIT).
const MAX_ANFRAGE = 256 * 1024;
const BILD_ROUTE = '/a/[slug]/bilder';

/** Ist die Anfrage zu groß? Steht die Größe nicht dabei (dürfen Browser und KI-Dienste weglassen), wird beim Lesen mitgezählt. */
function zuGross(event, route) {
	const { request } = event;
	if (!request.body || route === BILD_ROUTE) return false;
	const laenge = request.headers.get('content-length');
	if (laenge != null) return Number(laenge) > MAX_ANFRAGE;
	let gelesen = 0;
	const zaehler = new TransformStream({
		transform(stueck, weiter) {
			gelesen += stueck.byteLength;
			if (gelesen > MAX_ANFRAGE) weiter.error(new Error('Anfrage zu groß'));
			else weiter.enqueue(stueck);
		}
	});
	event.request = new Request(request, { body: request.body.pipeThrough(zaehler), duplex: 'half' });
	return false;
}

setInterval(() => {
	for (const aufraeumen of [cleanupSessions, verlaufAufraeumen, kiAufraeumen]) {
		try {
			aufraeumen();
		} catch (e) {
			console.error('Aufräumen fehlgeschlagen:', e?.message);
		}
	}
}, 60 * 60 * 1000).unref();

/**
 * Schutz gegen fremde Formulare (CSRF): Was etwas ändert, muss von einer Seite der Werkbank kommen.
 * Der Browser schickt dafür „Origin“ mit. Ohne diese Angabe geht nur JSON durch, das kann eine fremde Seite nicht heimlich schicken.
 */
function vonFremderSeite({ request, url }) {
	if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') return false;
	const herkunft = request.headers.get('origin');
	if (herkunft != null) return herkunft !== url.origin;
	return !request.headers.get('content-type')?.toLowerCase().startsWith('application/json');
}

/** Liest eine Angabe wie „6M“ so wie SvelteKit selbst (ohne Angabe gelten dort 512K). */
function anfrageGrenze(wert) {
	const faktor = { K: 1024, M: 1024 ** 2, G: 1024 ** 3 }[wert?.at(-1).toUpperCase()] ?? 1;
	return wert ? Number(faktor > 1 ? wert.slice(0, -1) : wert) * faktor : 512 * 1024;
}

if (process.env.DEV_LOGIN === 'true') {
	console.warn('⚠️  DEV_LOGIN ist an: Anmeldung ohne Discord ist möglich (nur über localhost). Auf dem Server ausschalten!');
}
if (!process.env.PLATTFORM_DISCORD_IDS) {
	console.warn('ℹ️  PLATTFORM_DISCORD_IDS ist nicht gesetzt. Solange kann niemand die Plattform-Einstellungen öffnen, und der KI-Zugang bleibt, wie er ist.');
}
if (process.env.NODE_ENV === 'production' && !process.env.ORIGIN) {
	console.warn('⚠️  ORIGIN ist nicht gesetzt. Bitte in der .env eintragen (z. B. https://project-10.jupp.xyz).');
}
if (process.env.NODE_ENV === 'production' && anfrageGrenze(process.env.BODY_SIZE_LIMIT) < 6 * 1024 * 1024) {
	console.warn('ℹ️  BODY_SIZE_LIMIT ist kleiner als 6M. Größere Bilder lassen sich so nicht hochladen.');
}

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle({ event, resolve }) {
	const route = event.route.id ?? '';
	if (zuGross(event, route)) return new Response('Das ist zu groß.', { status: 413 });
	if (KI_ROUTEN.has(route) && !event.isRemoteRequest) {
		event.locals.user = null;
		return mitKopfzeilen(await resolve(event));
	}
	if (vonFremderSeite(event)) return new Response('Diese Anfrage kam nicht von der Werkbank.', { status: 403 });
	// Unbekannte Auskunfts-Adressen (.well-known): ehrlich „gibt es nicht“ sagen statt zur Anmeldung schicken
	if (!route && event.url.pathname.startsWith('/.well-known/')) return new Response('Nicht gefunden', { status: 404 });

	event.locals.user = getSessionUser(event.cookies.get(SESSION_COOKIE));
	const user = event.locals.user;
	const isApi = route.startsWith('/api/');

	// Remote-Funktionen (SvelteKit „*.remote.js"): hier kommt route.id vom Browser, also nie darauf verlassen.
	// Immer Anmeldung verlangen; Admin-Rechte muss jede Remote-Funktion selbst prüfen.
	if (event.isRemoteRequest && !user) return new Response('Nicht angemeldet', { status: 401 });

	if (!user && !PUBLIC_ROUTES.has(route)) {
		if (isApi) return new Response('Nicht angemeldet', { status: 401 });
		// Wer gerade eine KI verbinden will, macht nach der Anmeldung dort weiter
		if (route === '/ki/verbinden' && event.request.method === 'GET') merkeWeiter(event.cookies, event.url);
		redirect(303, '/login');
	}

	if (event.request.method !== 'GET' && event.request.method !== 'HEAD') {
		// API nur mit JSON (zusätzlicher Schutz gegen fremde Formulare)
		if (isApi && !event.request.headers.get('content-type')?.startsWith('application/json')) {
			return new Response('Nur JSON', { status: 415 });
		}
		// Spam-Bremse: höchstens 120 Änderungen pro Minute und Person
		if (user && rateLimited('schreiben:' + user.id, 120)) {
			return new Response('Langsam! Zu viele Änderungen auf einmal. Warte kurz.', { status: 429 });
		}
	}

	if (route.startsWith('/admin') && user?.role !== 'admin') {
		redirect(303, '/');
	}
	if (route.startsWith('/plattform') && !istPlattform(user)) {
		redirect(303, '/');
	}

	// Alles, was ab hier geändert wird, steht im Verlauf unter dieser Person
	return mitKopfzeilen(await mitAkteur({ user }, () => resolve(event)));
}

function mitKopfzeilen(response) {
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	return response;
}
