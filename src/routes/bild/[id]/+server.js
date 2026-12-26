// Ein Bild ausliefern (?klein = die Vorschau). Alle Angemeldeten dürfen alle Bilder sehen, wie alles in den Abteilungen.
import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';

export function GET({ params, url, locals, request }) {
	if (!locals.user) error(401, 'Nicht angemeldet');
	const id = /^\d{1,15}$/.test(params.id) ? Number(params.id) : 0;
	const bild = db
		.prepare(
			url.searchParams.has('klein')
				? 'SELECT COALESCE(d.klein_typ, b.typ) AS typ, COALESCE(d.klein, d.gross) AS daten FROM bilder b JOIN bild_daten d ON d.bild_id = b.id WHERE b.id = ?'
				: 'SELECT b.typ, d.gross AS daten FROM bilder b JOIN bild_daten d ON d.bild_id = b.id WHERE b.id = ?'
		)
		.get(id);
	if (!bild) error(404, 'Dieses Bild gibt es nicht (mehr).');
	// Ein Bild ändert sich nie. Der Browser darf es behalten, fragt aber jedes Mal nach, ob man noch angemeldet ist.
	const marke = `"${id}${url.searchParams.has('klein') ? 'k' : ''}"`;
	const kopf = {
		'cache-control': 'private, no-cache',
		etag: marke,
		'cross-origin-resource-policy': 'same-origin',
		// Direkt geöffnet ist es nur ein Bild: keine Skripte, nichts nachladen
		'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
	};
	if (request.headers.get('if-none-match')?.includes(marke)) return new Response(null, { status: 304, headers: kopf });
	return new Response(bild.daten, {
		headers: {
			...kopf,
			'content-type': 'image/' + bild.typ,
			'content-length': String(bild.daten.length),
			'content-disposition': `inline; filename="werkbank-${id}.${bild.typ === 'jpeg' ? 'jpg' : bild.typ}"`
		}
	});
}
