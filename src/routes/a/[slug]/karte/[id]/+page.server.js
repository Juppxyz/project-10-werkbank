import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditMap, canEditDepartment } from '#lib/server/rechte.js';
import { chronikDerKarte } from '#lib/server/chronik.js';
import { knotenDerKarte } from '#lib/server/karten.js';

export function load({ params, locals }) {
	const department = getDepartment(params.slug);
	const map = db
		.prepare('SELECT m.*, u.name AS owner_name FROM maps m LEFT JOIN users u ON u.id = m.owner_id WHERE m.id = ? AND m.department_id = ?')
		.get(Number(params.id), department.id);
	if (!map) error(404, 'Diese Karte gibt es nicht.');
	return {
		map,
		nodes: knotenDerKarte(map.id),
		chronik: chronikDerKarte(map.id),
		canEditMap: canEditMap(locals.user, map, department),
		// Aus Ideen Aufgaben machen: wer die Karte bearbeiten und in der Abteilung Aufgaben anlegen darf
		darfAufgaben: canEditMap(locals.user, map, department) && canEditDepartment(locals.user, department),
		// zuletzt mit der Pipette gewählte Farbe dieser Person
		eigeneFarbe: locals.user.eigene_farbe ?? null
	};
}
