import { redirect } from '@sveltejs/kit';
import { devLoginErlaubt } from '#lib/server/dev.js';

export function load({ locals, url }) {
	if (locals.user) redirect(303, '/');
	return { fehler: url.searchParams.get('fehler'), devLogin: devLoginErlaubt(url) };
}
