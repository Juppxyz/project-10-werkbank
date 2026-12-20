// Admin: Einladungen, Abteilungen, Rollen. Nur für role = 'admin' (siehe hooks.server.js).
import { fail, error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { randomToken } from '#lib/server/auth.js';

const istAdmin = (locals) => { if (locals.user?.role !== 'admin') error(403); };
const slugify = (s) =>
	s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
		.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export function load({ url }) {
	return {
		origin: url.origin,
		invites: db
			.prepare(
				`SELECT i.*, u.name AS used_by_name FROM invites i LEFT JOIN users u ON u.id = i.used_by
				 ORDER BY i.used_at IS NOT NULL, i.expires_at DESC LIMIT 50`
			)
			.all(),
		users: db.prepare('SELECT id, name, avatar_url, color, role, discord_id FROM users ORDER BY name COLLATE NOCASE').all(),
		now: Math.floor(Date.now() / 1000)
	};
}

export const actions = {
	einladen: async ({ request, locals }) => {
		istAdmin(locals);
		const note = String((await request.formData()).get('note') || '').trim().slice(0, 80);
		db.prepare('INSERT INTO invites (code, note, created_by, expires_at) VALUES (?, ?, ?, unixepoch() + 7*86400)').run(
			randomToken(18), note, locals.user.id
		);
	},
	widerrufen: async ({ request, locals }) => {
		istAdmin(locals);
		db.prepare('DELETE FROM invites WHERE code = ? AND used_by IS NULL').run(String((await request.formData()).get('code')));
	},
	rolle: async ({ request, locals }) => {
		istAdmin(locals);
		const f = await request.formData();
		const id = Number(f.get('id'));
		const rolle = f.get('rolle') === 'admin' ? 'admin' : 'member';
		if (id === locals.user.id) return fail(400, { fehler: 'Dich selbst kannst du nicht herabstufen.' });
		db.prepare('UPDATE users SET role = ? WHERE id = ?').run(rolle, id);
	},
	entfernen: async ({ request, locals }) => {
		istAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		if (id === locals.user.id) return fail(400, { fehler: 'Dich selbst kannst du nicht entfernen.' });
		db.prepare('DELETE FROM users WHERE id = ?').run(id); // Sitzungen fallen automatisch mit weg
	},
	abteilung: async ({ request, locals }) => {
		istAdmin(locals);
		const f = await request.formData();
		const name = String(f.get('name') || '').trim().slice(0, 40);
		const emoji = String(f.get('emoji') || '📦').trim().slice(0, 8) || '📦';
		const color = /^#[0-9a-fA-F]{6}$/.test(String(f.get('color'))) ? String(f.get('color')) : '#7ec8e3';
		const description = String(f.get('description') || '').trim().slice(0, 200);
		const id = Number(f.get('id') || 0);
		if (!name) return fail(400, { fehler: 'Name fehlt.' });

		if (id) {
			db.prepare('UPDATE departments SET name = ?, emoji = ?, color = ?, description = ? WHERE id = ?').run(name, emoji, color, description, id);
		} else {
			const slug = slugify(name);
			if (!slug || db.prepare('SELECT 1 FROM departments WHERE slug = ?').get(slug) || ['neu'].includes(slug))
				return fail(400, { fehler: 'Diesen Namen gibt es schon.' });
			db.transaction(() => {
				const depId = Number(
					db.prepare('INSERT INTO departments (slug, name, emoji, color, description) VALUES (?, ?, ?, ?, ?)')
						.run(slug, name, emoji, color, description).lastInsertRowid
				);
				const mapId = Number(db.prepare("INSERT INTO maps (department_id, title) VALUES (?, 'Ideen-Sammlung')").run(depId).lastInsertRowid);
				db.prepare('INSERT INTO nodes (map_id, text, color) VALUES (?, ?, ?)').run(mapId, `${emoji} ${name}`, color);
			})();
		}
	},
	abteilungLoeschen: async ({ request, locals }) => {
		istAdmin(locals);
		const id = Number((await request.formData()).get('id'));
		db.prepare('DELETE FROM departments WHERE id = ? AND is_general = 0').run(id);
	}
};
