// „Meine KI“: Anleitung zum Verbinden und die eigenen Verbindungen.
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { einstellungen } from '#lib/server/einstellungen.js';
import { adresse, verbindungen, trennen } from '#lib/server/ki.js';

export function load({ locals, url }) {
	const e = einstellungen();
	return {
		an: e.ki_an,
		schreiben: e.ki_schreiben,
		dienste: { claude: e.ki_claude, chatgpt: e.ki_chatgpt, lokal: e.ki_lokal },
		grenzen: { stunde: e.ki_pro_stunde, tag: e.ki_pro_tag },
		adresse: adresse(url.origin),
		verbindungen: verbindungen(locals.user.id)
	};
}

export const actions = {
	trennen: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		// Nur die eigenen
		if (!db.prepare('SELECT 1 FROM ki_verbindungen WHERE id = ? AND user_id = ?').get(id, locals.user.id)) return fail(404, { fehler: 'Diese Verbindung gibt es nicht mehr.' });
		trennen(id);
	}
};
