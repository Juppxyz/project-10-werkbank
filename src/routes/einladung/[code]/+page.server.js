import { validInvite, INVITE_COOKIE, shortCookieOptions, rateLimited, besucherIp } from '#lib/server/auth.js';
import { error } from '@sveltejs/kit';

export function load(event) {
	const { params, cookies } = event;
	// Bremse gegen Durchprobieren von Einladungscodes
	if (rateLimited('einladung:' + besucherIp(event), 20)) error(429, 'Zu viele Versuche. Kurz warten.');
	const invite = validInvite(params.code);
	if (invite) cookies.set(INVITE_COOKIE, invite.code, shortCookieOptions(3600));
	return { ok: !!invite };
}
