// Entwicklungs-Anmeldung nur, wenn DEV_LOGIN=true UND der Aufruf über localhost kommt.
const LOKAL = new Set(['localhost', '127.0.0.1', '[::1]']);

export function devLoginErlaubt(url) {
	return process.env.DEV_LOGIN === 'true' && LOKAL.has(url.hostname);
}
