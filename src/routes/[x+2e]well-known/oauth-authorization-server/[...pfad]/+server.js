// Auskunft für KIs: Wo meldet man sich an und wie? (RFC 8414)
import { json, error } from '@sveltejs/kit';
import { LESEN, SCHREIBEN } from '#lib/server/ki.js';

export function GET({ url, params }) {
	if (params.pfad && params.pfad !== 'mcp') error(404, 'Nicht gefunden');
	const o = url.origin;
	return json({
		issuer: o,
		authorization_endpoint: `${o}/ki/verbinden`,
		token_endpoint: `${o}/ki/token`,
		registration_endpoint: `${o}/ki/registrieren`,
		revocation_endpoint: `${o}/ki/widerrufen`,
		scopes_supported: [LESEN, SCHREIBEN],
		response_types_supported: ['code'],
		response_modes_supported: ['query'],
		grant_types_supported: ['authorization_code', 'refresh_token'],
		code_challenge_methods_supported: ['S256'],
		token_endpoint_auth_methods_supported: ['none'],
		revocation_endpoint_auth_methods_supported: ['none'],
		client_id_metadata_document_supported: true,
		authorization_response_iss_parameter_supported: true
	});
}
