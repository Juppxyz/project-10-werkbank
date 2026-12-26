// Plattform-Einstellungen: KI-Zugang und Anmeldung.
// Nur für die Leute aus PLATTFORM_DISCORD_IDS (.env auf dem Server), unabhängig von der Admin-Rolle.
// Jede Funktion prüft das selbst (zusätzlich zu hooks.server.js).
import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { istPlattform, plattformIds, hash, SESSION_COOKIE } from '#lib/server/auth.js';
import { einstellungen, einstellungenSpeichern } from '#lib/server/einstellungen.js';
import { bilderBelegt } from '#lib/server/bilder.js';
import { verbindungen, trennen, alleTrennen, adresse } from '#lib/server/ki.js';

const nurPlattform = (locals) => { if (!istPlattform(locals.user)) error(403, 'Nur für die Plattform-Betreuung.'); };

export function load({ locals, url, cookies }) {
	nurPlattform(locals);
	const person = db.prepare('SELECT name FROM users WHERE discord_id = ?');
	return {
		e: einstellungen(),
		verbindungen: verbindungen(),
		adresse: adresse(url.origin),
		bilderMb: Math.ceil(bilderBelegt() / 1024 / 1024),
		betreuung: plattformIds().map((id) => person.get(id)?.name ?? id),
		admins: db.prepare("SELECT name FROM users WHERE role = 'admin' ORDER BY name COLLATE NOCASE").all().map((u) => u.name),
		andereSitzungen: db.prepare('SELECT COUNT(DISTINCT user_id) AS c FROM sessions WHERE expires_at > unixepoch() AND user_id != ?').get(locals.user.id).c,
		eigeneSitzungen: db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE expires_at > unixepoch() AND user_id = ? AND token_hash != ?').get(locals.user.id, hash(cookies.get(SESSION_COOKIE) ?? '')).c,
		discord: { eingerichtet: !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET), rueckkehr: `${url.origin}/auth/discord/callback` }
	};
}

export const actions = {
	// Immer nur eine Einstellung auf einmal, damit ein altes Fenster nichts anderes mit überschreibt
	setzen: async ({ request, locals }) => {
		nurPlattform(locals);
		const f = await request.formData();
		const name = String(f.get('name') ?? '');
		const wert = f.get('wert');
		einstellungenSpeichern({ [name]: typeof einstellungen()[name] === 'boolean' ? wert === '1' : wert });
		return { gespeichert: name };
	},
	trennen: async ({ request, locals }) => {
		nurPlattform(locals);
		trennen(Number((await request.formData()).get('id')));
	},
	alleTrennen: async ({ locals }) => {
		nurPlattform(locals);
		alleTrennen();
	},
	abmelden: async ({ locals, cookies }) => {
		nurPlattform(locals);
		const eigene = cookies.get(SESSION_COOKIE);
		if (!eigene) return fail(400, { fehler: 'Bitte neu anmelden.' });
		db.prepare('DELETE FROM sessions WHERE token_hash != ?').run(hash(eigene));
		return { abgemeldet: true };
	}
};
