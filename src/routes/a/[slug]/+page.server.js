import { fail, redirect } from '@sveltejs/kit';
import { db, detachNodes } from '#lib/server/db.js';
import { getDepartment, canEditDepartment } from '#lib/server/rechte.js';
import { eintragen, chronikDerAbteilung } from '#lib/server/chronik.js';

export function load({ params }) {
	const department = getDepartment(params.slug);
	const maps = db
		.prepare(
			`SELECT m.*, u.name AS owner_name, u.avatar_url AS owner_avatar, u.color AS owner_color,
			        (SELECT COUNT(*) FROM nodes n WHERE n.map_id = m.id) AS anzahl
			 FROM maps m LEFT JOIN users u ON u.id = m.owner_id
			 WHERE m.department_id = ? ORDER BY m.owner_id IS NOT NULL, m.updated_at DESC`
		)
		.all(department.id);
	return { maps, chronik: chronikDerAbteilung(department.id) };
}

export const actions = {
	anlegen: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		const form = await request.formData();
		const title = String(form.get('title') || '').trim().slice(0, 100);
		const persoenlich = form.get('art') === 'persoenlich';
		if (!title) return fail(400, { fehler: 'Gib der Karte einen Namen.' });
		// Gemeinsame Karten nur für Mitglieder, persönliche darf jeder anlegen.
		if (!persoenlich && !canEditDepartment(locals.user, department)) return fail(403, { fehler: 'Gemeinsame Karten nur für Mitglieder. Frag erst den Beitritt an.' });
		const anzahl = db.prepare('SELECT COUNT(*) AS c FROM maps WHERE created_by = ?').get(locals.user.id).c;
		if (anzahl >= 100) return fail(400, { fehler: 'Du hast schon 100 Karten angelegt. Räum erst ein paar auf.' });

		const id = db.transaction(() => {
			const mapId = Number(
				db.prepare('INSERT INTO maps (department_id, title, owner_id, created_by) VALUES (?, ?, ?, ?)')
					.run(department.id, title, persoenlich ? locals.user.id : null, locals.user.id).lastInsertRowid
			);
			db.prepare('INSERT INTO nodes (map_id, text, color, updated_by) VALUES (?, ?, ?, ?)').run(mapId, title, department.color, locals.user.id);
			eintragen({ map: { id: mapId, department_id: department.id, title }, user: locals.user, aktion: 'karte_neu' });
			return mapId;
		})();
		redirect(303, `/a/${department.slug}/karte/${id}`);
	},
	loeschen: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		const id = Number((await request.formData()).get('id'));
		const map = db.prepare('SELECT * FROM maps WHERE id = ? AND department_id = ?').get(id, department.id);
		if (!map) return fail(404);
		// Persönliche Karte: Besitzer. Gemeinsame Karte: wer sie angelegt hat UND noch Mitglied ist. Admin: immer.
		const darf =
			locals.user.role === 'admin' ||
			map.owner_id === locals.user.id ||
			(!map.owner_id && map.created_by === locals.user.id && canEditDepartment(locals.user, department));
		if (!darf) return fail(403, { fehler: 'Nur wer die Karte angelegt hat und noch Mitglied ist (oder der Admin), darf sie löschen.' });
		db.transaction(() => {
			eintragen({ map, user: locals.user, aktion: 'karte_geloescht' });
			detachNodes('map_id = ?', id);
			db.prepare('DELETE FROM maps WHERE id = ?').run(id);
		})();
	}
};
