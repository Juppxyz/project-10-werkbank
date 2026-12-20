// Eine Notiz-Seite: lesen, bearbeiten, löschen.
// Damit sich zwei Leute nicht still überschreiben, zählt „version“ bei jedem Speichern hoch.
import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditDepartment, canDeletePage } from '#lib/server/rechte.js';

const MAX_TEXT = 50_000;

function ladeSeite(params) {
	const department = getDepartment(params.slug);
	const seite = db
		.prepare(
			`SELECT p.*, u.name AS updated_by_name, c.name AS created_by_name
			 FROM pages p LEFT JOIN users u ON u.id = p.updated_by LEFT JOIN users c ON c.id = p.created_by
			 WHERE p.id = ? AND p.department_id = ?`
		)
		.get(Number(params.id), department.id);
	if (!seite) error(404, 'Diese Seite gibt es nicht (mehr).');
	return { department, seite };
}

export function load({ params, locals }) {
	const { department, seite } = ladeSeite(params);
	return { seite, darfLoeschen: canDeletePage(locals.user, seite, department) };
}

export const actions = {
	speichern: async ({ request, params, locals }) => {
		const { department, seite } = ladeSeite(params);
		if (!canEditDepartment(locals.user, department)) return fail(403, { fehler: 'Notizen ändern nur Mitglieder der Abteilung.' });
		const form = await request.formData();
		const title = String(form.get('title') ?? '').trim().slice(0, 100);
		const body = String(form.get('body') ?? '').replace(/\r\n?/g, '\n');
		const version = Number(form.get('version'));
		if (!title) return fail(400, { fehler: 'Die Seite braucht einen Namen.' });
		if (body.length > MAX_TEXT) return fail(400, { fehler: `Höchstens ${MAX_TEXT.toLocaleString('de-DE')} Zeichen pro Seite. Teil sie lieber auf.` });
		const res = db
			.prepare('UPDATE pages SET title = ?, body = ?, version = version + 1, updated_by = ?, updated_at = unixepoch() WHERE id = ? AND version = ?')
			.run(title, body, locals.user.id, seite.id, version);
		if (res.changes === 0) {
			// Jemand anderes war schneller. Nichts überschreiben, sondern fragen.
			return fail(409, {
				konflikt: true,
				version: seite.version,
				fehler:
					seite.updated_by === locals.user.id
						? 'Du hast die Seite in einem anderen Fenster geändert. Dein Text ist noch da.'
						: `${seite.updated_by_name ?? 'Jemand'} hat die Seite gespeichert, während du geschrieben hast. Dein Text ist noch da.`
			});
		}
		return { gespeichert: true };
	},

	loeschen: async ({ params, locals }) => {
		const { department, seite } = ladeSeite(params);
		if (!canDeletePage(locals.user, seite, department)) return fail(403, { fehler: 'Löschen darf nur, wer die Seite angelegt hat (oder der Admin).' });
		db.prepare('DELETE FROM pages WHERE id = ?').run(seite.id);
		redirect(303, `/a/${department.slug}/notizen`);
	}
};
