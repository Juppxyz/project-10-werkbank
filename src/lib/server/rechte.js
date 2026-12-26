// Wer darf was? Zentral an einer Stelle, damit man es später leicht verschärfen kann.
import { error } from '@sveltejs/kit';
import { db } from './db.js';

export function getDepartment(slug) {
	const d = db.prepare('SELECT * FROM departments WHERE slug = ?').get(slug);
	if (!d) error(404, 'Diese Abteilung gibt es nicht.');
	return d;
}

export function isMember(user, departmentId) {
	return !!db.prepare('SELECT 1 FROM memberships WHERE user_id = ? AND department_id = ?').get(user.id, departmentId);
}

/** Darf der Nutzer in dieser Abteilung Dinge ändern? Allgemein: alle. Sonst: Mitglieder und Admins. */
export function canEditDepartment(user, department) {
	if (!user) return false;
	if (user.role === 'admin' || department.is_general) return true;
	return isMember(user, department.id);
}

export function requireEditDepartment(user, department) {
	if (!canEditDepartment(user, department)) error(403, `Frag erst den Beitritt zur Abteilung „${department.name}" an.`);
}

/** Mindmap bearbeiten: gemeinsame wie Abteilung, persönliche nur der Besitzer. */
export function canEditMap(user, map, department) {
	if (map.owner_id) return map.owner_id === user.id;
	return canEditDepartment(user, department);
}

/** Karte löschen: persönliche der Besitzer, gemeinsame wer sie angelegt hat und noch mitarbeiten darf. Der Admin immer. */
export function canDeleteMap(user, map, department) {
	if (!user) return false;
	if (user.role === 'admin' || map.owner_id === user.id) return true;
	return !map.owner_id && map.created_by === user.id && canEditDepartment(user, department);
}

/** Beitrittsanfragen bestätigen: Admins und Mitglieder der Abteilung. */
export function canApproveJoin(user, department) {
	if (!user) return false;
	if (user.role === 'admin') return true;
	return isMember(user, department.id);
}

/**
 * Aufgabe löschen: wer sie angelegt hat, oder der Admin. Die eigenen auch dann,
 * wenn man in der Abteilung nicht (mehr) Mitglied ist. Fremde Aufgaben schiebt man auf „Fertig“.
 */
export function canDeleteTask(user, task) {
	if (!user) return false;
	if (user.role === 'admin') return true;
	return task.created_by != null && task.created_by === user.id;
}

/** Notiz löschen: wer sie angelegt hat und noch mitarbeiten darf, oder der Admin. */
export function canDeletePage(user, page, department) {
	if (!user) return false;
	if (user.role === 'admin') return true;
	return page.created_by === user.id && canEditDepartment(user, department);
}

/** Bild löschen: wer es hochgeladen hat (auch ohne Mitgliedschaft, es ist ja das eigene), oder der Admin. */
export function canDeleteBild(user, bild) {
	if (!user) return false;
	return user.role === 'admin' || (bild.created_by != null && bild.created_by === user.id);
}

/** Termin löschen: wer ihn eingetragen hat, oder der Admin. Ändern und „fällt aus“ dürfen alle. */
export function canDeleteTermin(user, termin) {
	if (!user) return false;
	return user.role === 'admin' || (termin.created_by != null && termin.created_by === user.id);
}
