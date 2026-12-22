// Auskunft für KIs: Wer darf Schlüssel für /mcp ausstellen? (RFC 9728)
import { json, error } from '@sveltejs/kit';
import { adresse, LESEN, SCHREIBEN } from '#lib/server/ki.js';

export function GET({ url, params }) {
	if (params.pfad && params.pfad !== 'mcp') error(404, 'Nicht gefunden');
	return json({
		resource: adresse(url.origin),
		authorization_servers: [url.origin],
		scopes_supported: [LESEN, SCHREIBEN],
		bearer_methods_supported: ['header'],
		resource_name: 'Werkbank'
	});
}
