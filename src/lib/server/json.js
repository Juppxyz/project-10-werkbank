import { error } from '@sveltejs/kit';

// Schlüssel, mit denen ein Objekt String()/Number() zum Absturz bringen kann ({"toString": 1}).
const VERBOTEN = new Set(['toString', 'valueOf', 'toJSON']);
const pruefen = (key, value) => {
	if (VERBOTEN.has(key)) throw new Error('verboten');
	return value;
};

/** Text als JSON lesen. Wirft bei kaputtem oder trickreichem JSON. */
export const leseText = (text) => JSON.parse(text, pruefen);

/** JSON aus der Anfrage lesen; kaputtes oder trickreiches JSON gibt 400 statt eines Serverfehlers. */
export async function leseJson(request) {
	try {
		const body = leseText(await request.text());
		if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
		return body;
	} catch {
		error(400, 'Ungültige Anfrage');
	}
}
