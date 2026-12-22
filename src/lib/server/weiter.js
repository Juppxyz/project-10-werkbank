// Wer auf „KI verbinden“ klickt und noch nicht angemeldet ist, soll nach der Anmeldung genau dort weitermachen.
// Nur diese eine Seite ist erlaubt, sonst ließe sich über den Merker irgendwohin umleiten.
import { WEITER_COOKIE, shortCookieOptions } from './auth.js';

const ERLAUBT = '/ki/verbinden?';

export function merkeWeiter(cookies, url) {
	const ziel = url.pathname + url.search;
	if (ziel.startsWith(ERLAUBT) && encodeURIComponent(ziel).length <= 3800) cookies.set(WEITER_COOKIE, ziel, shortCookieOptions(600));
}

export function weiterNachLogin(cookies) {
	const ziel = cookies.get(WEITER_COOKIE);
	if (ziel) cookies.delete(WEITER_COOKIE, { path: '/' });
	return ziel?.startsWith(ERLAUBT) ? ziel : '/';
}
