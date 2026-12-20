import { redirect } from '@sveltejs/kit';
import { getSessionUser, SESSION_COOKIE, cleanupSessions, rateLimited } from '#lib/server/auth.js';

// Diese Seiten sind ohne Anmeldung erreichbar. Wir vergleichen mit der Route (event.route.id),
// nicht mit der rohen Adresse: so helfen Tricks wie /%61dmin nicht weiter.
const PUBLIC_ROUTES = new Set(['/login', '/auth/discord', '/auth/discord/callback', '/auth/dev', '/einladung/[code]', '/logout']);

setInterval(() => {
	try {
		cleanupSessions();
	} catch (e) {
		console.error('Aufräumen fehlgeschlagen:', e?.message);
	}
}, 60 * 60 * 1000).unref();

if (process.env.DEV_LOGIN === 'true') {
	console.warn('⚠️  DEV_LOGIN ist an: Anmeldung ohne Discord ist möglich (nur über localhost). Auf dem Server ausschalten!');
}
if (process.env.NODE_ENV === 'production' && !process.env.ORIGIN) {
	console.warn('⚠️  ORIGIN ist nicht gesetzt. Bitte in der .env eintragen (z. B. https://project-10.jupp.xyz).');
}

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle({ event, resolve }) {
	event.locals.user = getSessionUser(event.cookies.get(SESSION_COOKIE));
	const user = event.locals.user;
	const route = event.route.id ?? '';
	const isApi = route.startsWith('/api/');

	// Remote-Funktionen (SvelteKit „*.remote.js"): hier kommt route.id vom Browser, also nie darauf verlassen.
	// Immer Anmeldung verlangen; Admin-Rechte muss jede Remote-Funktion selbst prüfen.
	if (event.isRemoteRequest && !user) return new Response('Nicht angemeldet', { status: 401 });

	if (!user && !PUBLIC_ROUTES.has(route)) {
		if (isApi) return new Response('Nicht angemeldet', { status: 401 });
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

	const response = await resolve(event);
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	return response;
}
