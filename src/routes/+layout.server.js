import { db } from '#lib/server/db.js';
import { istPlattform } from '#lib/server/auth.js';
import { einstellungen } from '#lib/server/einstellungen.js';

export function load({ locals }) {
	const user = locals.user;
	if (!user) return { user: null, departments: [] };
	const departments = db
		.prepare(
			`SELECT d.*, EXISTS(SELECT 1 FROM memberships m WHERE m.department_id = d.id AND m.user_id = ?) AS member
			 FROM departments d ORDER BY d.sort, d.name`
		)
		.all(user.id);
	return {
		user: { id: user.id, name: user.name, avatar_url: user.avatar_url, color: user.color, role: user.role },
		plattform: istPlattform(user), // darf in die Plattform-Einstellungen (nur für die Anzeige, geprüft wird dort)
		kiAn: einstellungen().ki_an,
		departments
	};
}
