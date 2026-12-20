import { redirect } from '@sveltejs/kit';
import { devLoginErlaubt } from '#lib/server/dev.js';

export function load(event) {
	if (event.locals.user) redirect(303, '/');
	return { fehler: event.url.searchParams.get('fehler'), devLogin: devLoginErlaubt(event) };
}
