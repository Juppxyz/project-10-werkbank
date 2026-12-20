import { redirect } from '@sveltejs/kit';
import { getSessionUser, SESSION_COOKIE, cleanupSessions } from '#lib/server/auth.js';

// Diese Pfade sind ohne Anmeldung erreichbar.
const PUBLIC = ['/login', '/auth/', '/einladung/', '/favicon.svg', '/robots.txt'];

setInterval(cleanupSessions, 60 * 60 * 1000).unref();

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle({ event, resolve }) {
	event.locals.user = getSessionUser(event.cookies.get(SESSION_COOKIE));

	const path = event.url.pathname;
	const isPublic = PUBLIC.some((p) => path === p || path.startsWith(p));
	if (!event.locals.user && !isPublic) {
		if (path.startsWith('/api/')) return new Response('Nicht angemeldet', { status: 401 });
		redirect(303, '/login');
	}
	// API nur mit JSON (zusätzlicher Schutz gegen fremde Formulare)
	if (path.startsWith('/api/') && event.request.method !== 'GET' &&
		!event.request.headers.get('content-type')?.startsWith('application/json')) {
		return new Response('Nur JSON', { status: 415 });
	}
	if (path.startsWith('/admin') && event.locals.user?.role !== 'admin') {
		redirect(303, '/');
	}

	const response = await resolve(event);
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	return response;
}
