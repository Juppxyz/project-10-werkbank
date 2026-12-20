// Notizen einer Abteilung: Liste und neue Seite anlegen.
import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditDepartment } from '#lib/server/rechte.js';

const MAX_SEITEN = 300;

export function load({ params }) {
	const department = getDepartment(params.slug);
	const seiten = db
		.prepare(
			`SELECT p.id, p.title, substr(p.body, 1, 400) AS anfang, p.updated_at, p.created_by, u.name AS updated_by_name
			 FROM pages p LEFT JOIN users u ON u.id = p.updated_by
			 WHERE p.department_id = ? ORDER BY p.updated_at DESC`
		)
		.all(department.id);
	return { seiten };
}

export const actions = {
	anlegen: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		if (!canEditDepartment(locals.user, department)) return fail(403, { fehler: 'Notizen schreiben nur Mitglieder. Frag erst den Beitritt an.' });
		const title = String((await request.formData()).get('title') || '').trim().slice(0, 100);
		if (!title) return fail(400, { fehler: 'Gib der Seite einen Namen.' });
		if (db.prepare('SELECT COUNT(*) AS c FROM pages WHERE department_id = ?').get(department.id).c >= MAX_SEITEN)
			return fail(400, { fehler: `Mehr als ${MAX_SEITEN} Seiten? Erst aufräumen.` });
		const heute = db.prepare('SELECT COUNT(*) AS c FROM pages WHERE created_by = ? AND created_at > unixepoch() - 86400').get(locals.user.id).c;
		if (heute >= 100) return fail(429, { fehler: 'Heute schon 100 Seiten angelegt. Morgen geht es weiter.' });
		const id = Number(
			db.prepare('INSERT INTO pages (department_id, title, created_by, updated_by) VALUES (?, ?, ?, ?)')
				.run(department.id, title, locals.user.id, locals.user.id).lastInsertRowid
		);
		redirect(303, `/a/${department.slug}/notizen/${id}?bearbeiten`);
	}
};
