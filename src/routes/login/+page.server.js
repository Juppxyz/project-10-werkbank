import { redirect } from '@sveltejs/kit';

export function load({ locals, url }) {
	if (locals.user) redirect(303, '/');
	return { fehler: url.searchParams.get('fehler'), devLogin: process.env.DEV_LOGIN === 'true' };
}
