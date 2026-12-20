import { error } from '@sveltejs/kit';

// Schlüssel, mit denen ein Objekt String()/Number() zum Absturz bringen kann ({"toString": 1}).
const VERBOTEN = new Set(['toString', 'valueOf', 'toJSON']);
const pruefen = (key, value) => {
	if (VERBOTEN.has(key)) throw new Error('verboten');
	return value;
};

/** JSON aus der Anfrage lesen; kaputtes oder trickreiches JSON gibt 400 statt eines Serverfehlers. */
export async function leseJson(request) {
	try {
		const body = JSON.parse(await request.text(), pruefen);
		if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
		return body;
	} catch {
		error(400, 'Ungültige Anfrage');
	}
}
