import { redirect, error } from '@sveltejs/kit';
import { db, naechsteNummer } from '#lib/server/db.js';
import {
	createSession, cookieOptions, SESSION_COOKIE, STATE_COOKIE, INVITE_COOKIE,
	bootstrapAdmins, immerErlaubt, validInvite, consumeInvite, isBanned, rateLimited, besucherIp } from '#lib/server/auth.js';
import { weiterNachLogin } from '#lib/server/weiter.js';

/** Fehler, der die Anmeldung abbricht und zur Login-Seite mit Hinweis führt. */
class LoginFehler extends Error {}

export async function GET(event) {
	const { url, cookies } = event;
	if (rateLimited('callback:' + besucherIp(event), 30)) error(429, 'Zu viele Versuche. Kurz warten.');

	const state = url.searchParams.get('state');
	const code = url.searchParams.get('code');
	const expected = cookies.get(STATE_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/' });
	if (!code || !state || !expected || state !== expected) redirect(303, '/login?fehler=sitzung');

	// Code gegen Token tauschen und Discord fragen, wer das ist
	let me;
	try {
		const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				client_id: process.env.DISCORD_CLIENT_ID ?? '',
				client_secret: process.env.DISCORD_CLIENT_SECRET ?? '',
				grant_type: 'authorization_code',
				code,
				redirect_uri: `${url.origin}/auth/discord/callback`
			}),
			signal: AbortSignal.timeout(10_000)
		});
		if (!tokenRes.ok) throw new Error('token ' + tokenRes.status);
		const { access_token } = await tokenRes.json();
		const meRes = await fetch('https://discord.com/api/users/@me', {
			headers: { Authorization: `Bearer ${access_token}` },
			signal: AbortSignal.timeout(10_000)
		});
		if (!meRes.ok) throw new Error('me ' + meRes.status);
		me = await meRes.json();
	} catch (e) {
		console.error('Discord-Anmeldung fehlgeschlagen:', e?.message);
		redirect(303, '/login?fehler=discord');
	}

	const discordId = String(me.id);
	if (!/^\d{5,25}$/.test(discordId)) redirect(303, '/login?fehler=discord');
	const name = String(me.global_name || me.username || 'Unbekannt').slice(0, 40);
	const avatar = /^[a-zA-Z0-9_]+$/.test(me.avatar ?? '')
		? `https://cdn.discordapp.com/avatars/${discordId}/${me.avatar}.png?size=128`
		: null;
	const istBootstrapAdmin = bootstrapAdmins().includes(discordId);
	const ohneEinladung = immerErlaubt(discordId); // steht in der .env (Admin oder Plattform)

	if (isBanned(discordId) && !ohneEinladung) redirect(303, '/login?fehler=gesperrt');

	let user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discordId);
	if (user) {
		db.prepare('UPDATE users SET name = ?, avatar_url = ? WHERE id = ?').run(name, avatar, user.id);
	} else {
		const inviteCode = cookies.get(INVITE_COOKIE);
		if (!ohneEinladung && !validInvite(inviteCode)) redirect(303, '/login?fehler=keine-einladung');

		try {
			user = db.transaction(() => {
				const id = Number(
					db.prepare('INSERT INTO users (id, discord_id, name, avatar_url, role) VALUES (?, ?, ?, ?, ?)')
						.run(naechsteNummer('users'), discordId, name, avatar, istBootstrapAdmin ? 'admin' : 'member').lastInsertRowid
				);
				// Einladung genau einmal verbrauchen; klappt das nicht, wird alles zurückgerollt.
				if (!ohneEinladung && !consumeInvite(inviteCode, id)) throw new LoginFehler();
				db.prepare('INSERT INTO memberships (user_id, department_id) SELECT ?, id FROM departments WHERE is_general = 1').run(id);
				return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
			})();
		} catch (e) {
			if (e instanceof LoginFehler) redirect(303, '/login?fehler=keine-einladung');
			throw e;
		}
	}
	if (istBootstrapAdmin && user.role !== 'admin') {
		db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
	}
	cookies.delete(INVITE_COOKIE, { path: '/' });

	const session = createSession(user.id);
	cookies.set(SESSION_COOKIE, session.token, cookieOptions(session.expires));
	redirect(303, weiterNachLogin(cookies));
}
