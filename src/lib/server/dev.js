// Entwicklungs-Anmeldung nur, wenn DEV_LOGIN=true UND die Anfrage wirklich vom eigenen Rechner kommt:
// Adresse ist localhost, es ist kein Proxy dazwischen und die Verbindung kommt von 127.0.0.1 / ::1.
const LOKALE_NAMEN = new Set(['localhost', '127.0.0.1', '[::1]']);
const LOKALE_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function devLoginErlaubt(event) {
	if (process.env.DEV_LOGIN !== 'true') return false;
	if (!LOKALE_NAMEN.has(event.url.hostname)) return false;
	const h = event.request.headers;
	if (h.has('x-forwarded-for') || h.has('x-forwarded-host') || h.has('forwarded')) return false;
	try {
		return LOKALE_IPS.has(event.getClientAddress());
	} catch {
		return false;
	}
}
