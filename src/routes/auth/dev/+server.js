// NUR für die Entwicklung: Anmeldung ohne Discord.
// Doppelt gesichert: DEV_LOGIN=true muss gesetzt sein UND die Seite muss über localhost aufgerufen werden.
import { redirect, error } from '@sveltejs/kit';
import { db, naechsteNummer } from '#lib/server/db.js';
import { createSession, cookieOptions, SESSION_COOKIE } from '#lib/server/auth.js';
import { devLoginErlaubt } from '#lib/server/dev.js';
import { weiterNachLogin } from '#lib/server/weiter.js';

export async function POST(event) {
	const { request, cookies } = event;
	if (!devLoginErlaubt(event)) error(404);
	const name = String((await request.formData()).get('name') || '').trim().slice(0, 40);
	if (!name) redirect(303, '/login');

	let user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get('dev:' + name);
	if (!user) {
		const first = !db.prepare('SELECT 1 FROM users LIMIT 1').get();
		const id = Number(
			db.prepare('INSERT INTO users (id, discord_id, name, role) VALUES (?, ?, ?, ?)')
				.run(naechsteNummer('users'), 'dev:' + name, name, first ? 'admin' : 'member').lastInsertRowid
		);
		db.prepare('INSERT INTO memberships (user_id, department_id) SELECT ?, id FROM departments WHERE is_general = 1').run(id);
		user = { id };
	}
	const session = createSession(user.id);
	cookies.set(SESSION_COOKIE, session.token, cookieOptions(session.expires));
	redirect(303, weiterNachLogin(cookies));
}
