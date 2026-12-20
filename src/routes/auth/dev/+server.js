// NUR für die Entwicklung: Anmeldung ohne Discord. Ist nur aktiv, wenn DEV_LOGIN=true gesetzt ist.
import { redirect, error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { createSession, cookieOptions, SESSION_COOKIE } from '#lib/server/auth.js';

export async function POST({ request, cookies, url }) {
	if (process.env.DEV_LOGIN !== 'true') error(404);
	const name = String((await request.formData()).get('name') || '').trim().slice(0, 40);
	if (!name) redirect(303, '/login');

	let user = db.prepare('SELECT * FROM users WHERE discord_id = ?').get('dev:' + name);
	if (!user) {
		const first = !db.prepare('SELECT 1 FROM users LIMIT 1').get();
		const id = Number(
			db.prepare('INSERT INTO users (discord_id, name, role) VALUES (?, ?, ?)').run('dev:' + name, name, first ? 'admin' : 'member')
				.lastInsertRowid
		);
		db.prepare('INSERT INTO memberships (user_id, department_id) SELECT ?, id FROM departments WHERE is_general = 1').run(id);
		user = { id };
	}
	const session = createSession(user.id);
	cookies.set(SESSION_COOKIE, session.token, cookieOptions(url.protocol === 'https:', session.expires));
	redirect(303, '/');
}
