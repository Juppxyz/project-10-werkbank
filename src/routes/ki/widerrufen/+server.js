// Die KI meldet sich ab (RFC 7009). Antwort ist immer 200, auch wenn es den Schlüssel nicht gibt.
import { widerrufen } from '#lib/server/ki.js';
import { rateLimited, besucherIp } from '#lib/server/auth.js';

export async function POST(event) {
	if (rateLimited('ki-token:' + besucherIp(event), 120)) return new Response(null, { status: 429 });
	widerrufen(new URLSearchParams(await event.request.text()).get('token'));
	return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } });
}
