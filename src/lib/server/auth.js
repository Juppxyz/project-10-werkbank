// Anmeldung: Sitzungen (Cookies), Einladungen, einfacher Schutz gegen Brute-Force.
import { randomBytes, createHash } from 'node:crypto';
import { db } from './db.js';

export const SESSION_COOKIE = 'werkbank_sitzung';
const SESSION_DAYS = 30;

const hash = (/** @type {string} */ t) => createHash('sha256').update(t).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export function createSession(userId) {
	const token = randomToken();
	const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
	db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(token), userId, expires);
	return { token, expires: new Date(expires * 1000) };
}

export function getSessionUser(token) {
	if (!token) return null;
	const row = db
		.prepare(
			`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
			 WHERE s.token_hash = ? AND s.expires_at > unixepoch()`
		)
		.get(hash(token));
	return row ?? null;
}

export function deleteSession(token) {
	if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
}

export function cleanupSessions() {
	db.prepare('DELETE FROM sessions WHERE expires_at <= unixepoch()').run();
}

export function cookieOptions(secure, expires) {
	return { path: '/', httpOnly: true, sameSite: /** @type {const} */ ('lax'), secure, expires };
}

// Admins aus der Umgebung (Discord-IDs, kommagetrennt). Wer hier steht, darf sich ohne Einladung anmelden.
export function bootstrapAdmins() {
	return (process.env.ADMIN_DISCORD_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
}

export function validInvite(code) {
	if (!code) return null;
	return (
		db.prepare('SELECT * FROM invites WHERE code = ? AND used_by IS NULL AND expires_at > unixepoch()').get(code) ?? null
	);
}

// Sehr einfache Bremse: höchstens N Versuche pro IP und Minute.
const hits = new Map();
export function rateLimited(key, max = 20) {
	const now = Date.now();
	const entry = hits.get(key);
	if (!entry || now - entry.start > 60_000) {
		hits.set(key, { start: now, count: 1 });
		return false;
	}
	entry.count++;
	return entry.count > max;
}
