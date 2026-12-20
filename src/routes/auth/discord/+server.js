import { redirect, error } from '@sveltejs/kit';
import { randomToken, rateLimited, STATE_COOKIE, shortCookieOptions, besucherIp } from '#lib/server/auth.js';

export function GET({ url, cookies, getClientAddress }) {
	if (rateLimited('login:' + besucherIp(getClientAddress), 20)) error(429, 'Zu viele Versuche. Kurz warten.');
	const clientId = process.env.DISCORD_CLIENT_ID;
	if (!clientId) error(500, 'DISCORD_CLIENT_ID fehlt in der Konfiguration.');

	const state = randomToken(16);
	cookies.set(STATE_COOKIE, state, shortCookieOptions(600));
	const params = new URLSearchParams({
		client_id: clientId,
		redirect_uri: `${url.origin}/auth/discord/callback`,
		response_type: 'code',
		scope: 'identify',
		state,
		prompt: 'none'
	});
	// SvelteKit 3 verlangt, dass Weiterleitungen auf fremde Seiten ausdrücklich erlaubt werden.
	redirect(302, `https://discord.com/oauth2/authorize?${params}`, { external: ['https://discord.com'] });
}
