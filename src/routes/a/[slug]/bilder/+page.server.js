// Bilder einer Abteilung. Ansehen: alle. Hochladen und Titel ändern: wer in der Abteilung mitarbeiten darf.
// Löschen: wer das Bild hochgeladen hat, oder der Admin. Die Bilder selbst liefert routes/bild/[id] aus.
import { fail, isHttpError } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { getDepartment, canEditDepartment, canDeleteBild } from '#lib/server/rechte.js';
import { bildAnlegen, titelSaeubern } from '#lib/server/bilder.js';

export function load({ params }) {
	const department = getDepartment(params.slug);
	return {
		bilder: db
			.prepare(
				`SELECT b.id, b.titel, b.breite, b.hoehe, b.created_by, b.created_at, u.name AS von
				 FROM bilder b LEFT JOIN users u ON u.id = b.created_by WHERE b.department_id = ? ORDER BY b.id DESC`
			)
			.all(department.id)
	};
}

const inhalt = async (datei) => (datei instanceof File ? Buffer.from(await datei.arrayBuffer()) : null);
const finde = (id, department) => db.prepare('SELECT * FROM bilder WHERE id = ? AND department_id = ?').get(Number(id) || 0, department.id);

export const actions = {
	// Ein Bild pro Anfrage (die Seite schickt mehrere nacheinander)
	hochladen: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		if (!canEditDepartment(locals.user, department)) return fail(403, { fehler: 'Bilder hochladen nur Mitglieder. Frag erst den Beitritt an.' });
		const form = await request.formData();
		const gross = await inhalt(form.get('bild'));
		if (!gross) return fail(400, { fehler: 'Es kam kein Bild an.' });
		try {
			return { id: bildAnlegen(locals.user, department.id, { gross, klein: await inhalt(form.get('vorschau')), titel: form.get('titel') }) };
		} catch (e) {
			if (isHttpError(e)) return fail(e.status, { fehler: e.body.message });
			throw e;
		}
	},
	titel: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		if (!canEditDepartment(locals.user, department)) return fail(403, { fehler: 'Das dürfen nur Mitglieder der Abteilung.' });
		const form = await request.formData();
		const bild = finde(form.get('id'), department);
		if (!bild) return fail(404, { fehler: 'Dieses Bild gibt es nicht mehr.' });
		// Hat inzwischen jemand anderes den Titel geändert? Dann nicht still überschreiben.
		if (form.has('vorher') && titelSaeubern(form.get('vorher')) !== bild.titel) return fail(409, { fehler: `Der Titel wurde gerade geändert: „${bild.titel}“.` });
		db.prepare('UPDATE bilder SET titel = ? WHERE id = ?').run(titelSaeubern(form.get('titel')), bild.id);
	},
	loeschen: async ({ request, params, locals }) => {
		const department = getDepartment(params.slug);
		const bild = finde((await request.formData()).get('id'), department);
		if (!bild) return fail(404, { fehler: 'Dieses Bild gibt es nicht mehr.' });
		if (!canDeleteBild(locals.user, bild)) return fail(403, { fehler: 'Löschen darf nur, wer das Bild hochgeladen hat (oder der Admin).' });
		db.prepare('DELETE FROM bilder WHERE id = ?').run(bild.id);
	}
};
