// Anmeldung: Sitzungen (Cookies), Einladungen, einfacher Schutz gegen Brute-Force und Spam.
import { randomBytes, createHash } from 'node:crypto';
import { db } from './db.js';
import { einstellungen } from './einstellungen.js';

// Auf dem Server (https) bekommen die Cookies das Präfix __Host-. Dann kann keine andere
// Subdomain (z. B. irgendwas.jupp.xyz) diese Cookies setzen oder überschreiben.
const HTTPS = (process.env.ORIGIN || '').startsWith('https://');
const cookieName = (name) => (HTTPS ? `__Host-${name}` : name);

export const SESSION_COOKIE = cookieName('werkbank_sitzung');
export const STATE_COOKIE = cookieName('werkbank_oauth');
export const INVITE_COOKIE = cookieName('werkbank_einladung');
export const WEITER_COOKIE = cookieName('werkbank_weiter');

export const hash = (/** @type {string} */ t) => createHash('sha256').update(t).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export function createSession(userId) {
	const token = randomToken();
	const expires = Math.floor(Date.now() / 1000) + einstellungen().sitzung_tage * 86400;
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

/** Optionen für alle Cookies der Werkbank: nur für den Server lesbar, nur über https (auf dem Server). */
// secure nur ausdrücklich setzen, wenn ORIGIN https ist. Sonst entscheidet SvelteKit selbst
// (Secure überall außer bei http://localhost) – nie ausdrücklich secure: false übergeben.
const SICHER = HTTPS ? { secure: true } : {};
export function cookieOptions(expires) {
	return { path: '/', httpOnly: true, sameSite: /** @type {const} */ ('lax'), ...SICHER, expires };
}
export function shortCookieOptions(maxAge) {
	return { path: '/', httpOnly: true, sameSite: /** @type {const} */ ('lax'), ...SICHER, maxAge };
}

const idListe = (text) => (text || '').split(',').map((s) => s.trim()).filter(Boolean);

// Admins aus der Umgebung (Discord-IDs, kommagetrennt). Wer hier steht, darf sich ohne Einladung anmelden.
export const bootstrapAdmins = () => idListe(process.env.ADMIN_DISCORD_IDS);

/**
 * Wer die Plattform betreut (Seite „Plattform“: KI-Zugang, Anmeldung). Steht absichtlich nur in der .env auf dem
 * Server und hat nichts mit der Admin-Rolle zu tun: Ein Admin kann sich das Recht nicht geben, und wer hier steht,
 * lässt sich nicht aussperren, auch ohne Admin zu sein.
 */
export const plattformIds = () => idListe(process.env.PLATTFORM_DISCORD_IDS);
export const istPlattform = (user) => !!user?.discord_id && plattformIds().includes(user.discord_id);

/** Diese Discord-ID kommt immer rein: ohne Einladung und auch, wenn sie jemand gesperrt hat. */
export const immerErlaubt = (discordId) => bootstrapAdmins().includes(discordId) || plattformIds().includes(discordId);

/** Eine Einladung gilt, solange sie nicht eingelöst (used_at) und nicht abgelaufen ist. */
export const offeneEinladung = (code) =>
	(code && db.prepare('SELECT * FROM invites WHERE code = ? AND used_at IS NULL AND expires_at > unixepoch()').get(code)) || null;

/** Lässt sie sich gerade auch einlösen? (Neue Leute können auf der Plattform-Seite pausiert sein.) */
export const validInvite = (code) => (einstellungen().einladungen_an ? offeneEinladung(code) : null);

/**
 * Einladung verbrauchen. Gibt false zurück, wenn sie inzwischen schon benutzt wurde
 * (z. B. zwei Leute gleichzeitig mit demselben Link).
 */
export function consumeInvite(code, userId) {
	const res = db
		.prepare('UPDATE invites SET used_by = ?, used_at = unixepoch() WHERE code = ? AND used_at IS NULL AND expires_at > unixepoch()')
		.run(userId, code);
	return res.changes === 1;
}

/** Wurde diese Discord-ID vom Admin gesperrt? Dann hilft auch keine neue Einladung. */
export function isBanned(discordId) {
	return !!db.prepare('SELECT 1 FROM banned WHERE discord_id = ?').get(discordId);
}

// Einfache Bremse: höchstens `max` Aufrufe pro Schlüssel (z. B. IP oder Person) und Minute.
const hits = new Map();
export function rateLimited(key, max = 20, gewicht = 1) {
	const now = Date.now();
	const entry = hits.get(key);
	if (!entry || now - entry.start > 60_000) {
		if (hits.size > 50_000) aufraeumen(now, true);
		hits.set(key, { start: now, count: gewicht });
		return gewicht > max;
	}
	entry.count += gewicht;
	return entry.count > max;
}

function aufraeumen(now = Date.now(), notfall = false) {
	for (const [k, v] of hits) if (now - v.start > 60_000) hits.delete(k);
	if (notfall && hits.size > 50_000) hits.clear();
}
setInterval(aufraeumen, 5 * 60_000).unref();

/**
 * IP-Adresse des Besuchers (hinter Caddy aus X-Forwarded-For).
 * Fehlt der Header (z. B. anderer Proxy ohne X-Forwarded-For), nehmen wir die direkte Verbindung.
 */
let xffWarnung = false;
export function besucherIp(event) {
	try {
		return event.getClientAddress();
	} catch {
		if (!xffWarnung) {
			xffWarnung = true;
			console.warn('⚠️  X-Forwarded-For fehlt. Der Proxy vor der Werkbank sollte die echte Besucher-IP mitschicken (siehe README).');
		}
		return event.platform?.req?.socket?.remoteAddress ?? 'unbekannt';
	}
}
