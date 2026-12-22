import { offeneEinladung, INVITE_COOKIE, shortCookieOptions, rateLimited, besucherIp } from '#lib/server/auth.js';
import { einstellungen } from '#lib/server/einstellungen.js';
import { error } from '@sveltejs/kit';

export function load(event) {
	const { params, cookies } = event;
	// Bremse gegen Durchprobieren von Einladungscodes
	if (rateLimited('einladung:' + besucherIp(event), 20)) error(429, 'Zu viele Versuche. Kurz warten.');
	const invite = offeneEinladung(params.code);
	const an = einstellungen().einladungen_an;
	if (invite && an) cookies.set(INVITE_COOKIE, invite.code, shortCookieOptions(3600));
	// pause: gerade kommt niemand Neues dazu (Plattform-Einstellung), der Link wäre aber gültig
	return { ok: !!invite && an, pause: !!invite && !an };
}
