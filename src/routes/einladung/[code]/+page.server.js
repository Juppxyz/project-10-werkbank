import { validInvite } from '#lib/server/auth.js';

export function load({ params, cookies, url }) {
	const invite = validInvite(params.code);
	if (invite) {
		cookies.set('einladung', invite.code, {
			path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 3600
		});
	}
	return { ok: !!invite };
}
