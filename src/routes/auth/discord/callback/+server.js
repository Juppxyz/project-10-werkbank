import { redirect, error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import {
	createSession, cookieOptions, SESSION_COOKIE, bootstrapAdmins, validInvite, rateLimited
} from '#lib/server/auth.js';

export async function GET({ url, cookies, getClientAddress }) {
	if (rateLimited('discord:' + getClientAddress())) error(429, 'Zu viele Versuche. Kurz warten.');

	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');
	const expected = cookies.get('oauth_state');
	cookies.delete('oauth_state', { path: '/auth' });
	if (!code || !state || !expected || state !== expected) redirect(303, '/login?fehler=sitzung');

	// Code gegen Token tauschen
	const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: process.env.DISCORD_CLIENT_ID ?? '',
			client_secret: process.env.DISCORD_CLIENT_SECRET ?? '',
			grant_type: 'authorization_code',
			code,
			redirect_uri: `${url.origin}/auth/discord/callback`
		})
	});
	if (!tokenRes.ok) redirect(303, '/login?fehler=discord');
	const { access_token } = await tokenRes.json();

	const meRes = await fetch('https://discord.com/api/users/@me', {
		headers: { Authorization: `Bearer ${access_token}` }
	});
	if (!meRes.ok) redirect(303, '/login?fehler=discord');
	const me = await meRes.json();

	const discordId = String(me.id);
	const name = me.global_name || me.username;
	const avatar = me.avatar ? `https://cdn.discordapp.com/avatars/${discordId}/${me.avatar}.png?size=128` : null;

	let user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordId);
	if (user) {
		db.prepare('UPDATE users SET name = ?, avatar_url = ? WHERE id = ?').run(name, avatar, user.id);
	} else {
		const isAdmin = bootstrapAdmins().includes(discordId);
		const invite = validInvite(cookies.get('einladung'));
		if (!isAdmin && !invite) redirect(303, '/login?fehler=keine-einladung');

		user = db.transaction(() => {
			const res = db
				.prepare('INSERT INTO users (discord_id, name, avatar_url, role) VALUES (?, ?, ?, ?)')
				.run(discordId, name, avatar, isAdmin ? 'admin' : 'member');
			const id = Number(res.lastInsertRowid);
			if (invite) db.prepare('UPDATE invites SET used_by = ?, used_at = unixepoch() WHERE code = ?').run(id, invite.code);
			db.prepare('INSERT INTO memberships (user_id, department_id) SELECT ?, id FROM departments WHERE is_general = 1').run(id);
			return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
		})();
	}
	if (bootstrapAdmins().includes(discordId) && user.role !== 'admin') {
		db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
	}
	cookies.delete('einladung', { path: '/' });

	const session = createSession(user.id);
	cookies.set(SESSION_COOKIE, session.token, cookieOptions(url.protocol === 'https:', session.expires));
	redirect(303, '/');
}
