import { validInvite, INVITE_COOKIE, shortCookieOptions, rateLimited, besucherIp } from '#lib/server/auth.js';
import { error } from '@sveltejs/kit';

export function load({ params, cookies, getClientAddress }) {
	// Bremse gegen Durchprobieren von Einladungscodes
	if (rateLimited('einladung:' + besucherIp(getClientAddress), 20)) error(429, 'Zu viele Versuche. Kurz warten.');
	const invite = validInvite(params.code);
	if (invite) cookies.set(INVITE_COOKIE, invite.code, shortCookieOptions(3600));
	return { ok: !!invite };
}
