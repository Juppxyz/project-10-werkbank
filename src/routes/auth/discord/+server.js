import { redirect, error } from '@sveltejs/kit';
import { randomToken, rateLimited } from '#lib/server/auth.js';

export function GET({ url, cookies, getClientAddress }) {
	if (rateLimited('discord:' + getClientAddress())) error(429, 'Zu viele Versuche. Kurz warten.');
	const clientId = process.env.DISCORD_CLIENT_ID;
	if (!clientId) error(500, 'DISCORD_CLIENT_ID fehlt in der Konfiguration.');

	const state = randomToken(16);
	cookies.set('oauth_state', state, {
		path: '/auth',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: 600
	});
	const params = new URLSearchParams({
		client_id: clientId,
		redirect_uri: `${url.origin}/auth/discord/callback`,
		response_type: 'code',
		scope: 'identify',
		state,
		prompt: 'none'
	});
	redirect(302, `https://discord.com/oauth2/authorize?${params}`);
}
