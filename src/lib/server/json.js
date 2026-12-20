import { error } from '@sveltejs/kit';

/** JSON aus der Anfrage lesen; kaputtes JSON gibt 400 statt eines Serverfehlers. */
export async function leseJson(request) {
	try {
		const body = await request.json();
		if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
		return body;
	} catch {
		error(400, 'Ungültige Anfrage');
	}
}
