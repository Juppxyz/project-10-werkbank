// KI-Zugang: Anmeldung der KIs (OAuth 2.1 mit PKCE) und ihre Verbindungen.
//
// Ablauf: Jemand trägt in Claude oder ChatGPT die Adresse …/mcp ein. Die KI schickt den Browser zu /ki/verbinden,
// dort meldet man sich mit Discord an und stimmt zu. Die KI bekommt einen Code, tauscht ihn bei /ki/token gegen einen
// Zugangs-Schlüssel (1 Stunde) und einen Erneuerungs-Schlüssel und ruft damit /mcp auf.
//
// Sicherheit:
//   - Es gibt eine feste Liste erlaubter KI-Dienste mit ihren Rückkehr-Adressen (DIENSTE). Nur dorthin wird
//     weitergeleitet, eine erfundene „KI“ kommt also nicht an einen Code.
//   - Ein fremder Server könnte jemanden, der ihn in Claude einträgt, zur Werkbank umleiten und auf ein Ja hoffen. Dagegen:
//     die Zustimmungs-Seite nennt die Adresse, um die es geht, jede Antwort trägt unseren Absender (iss), eine andere
//     „resource“ wird abgelehnt, und keine Angabe darf doppelt vorkommen.
//   - Was eine KI über sich selbst behauptet (Name, Adresse), wird weder abgerufen noch angezeigt.
//   - Codes und Schlüssel stehen nur als Prüfsumme in der Datenbank. Der Erneuerungs-Schlüssel wechselt bei jeder Benutzung;
//     taucht ein alter wieder auf, wird die Verbindung getrennt.
import { createHash } from 'node:crypto';
import { db } from './db.js';
import { hash, randomToken } from './auth.js';
import { einstellungen } from './einstellungen.js';

const CODE_SEK = 120;
const ZUGANG_SEK = 3600;
const ERNEUERN_TAGE = 30; // so lange ohne Benutzung, dann muss man neu verbinden
const NACHSICHT_SEK = 120; // so lange gilt ein gerade getauschter Erneuerungs-Schlüssel noch (falls die Antwort verloren ging)
const MAX_VERBINDUNGEN = 10; // pro Person

/**
 * Erlaubte Dienste. rueckkehr: Adressen, zu denen nach dem Zustimmen weitergeleitet wird. client: Kennungen als Web-Adresse
 * (Client ID Metadata Document), die zu diesem Dienst gehören. Andere Kennungen vergibt /ki/registrieren.
 * Ändert ein Dienst seine Rückkehr-Adresse, hier anpassen.
 */
export const DIENSTE = {
	claude: {
		name: 'Claude',
		schalter: 'ki_claude',
		rueckkehr: [/^https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback$/],
		client: /^https:\/\/claude\.(ai|com)\/[\w./-]+$/
	},
	chatgpt: {
		name: 'ChatGPT',
		schalter: 'ki_chatgpt',
		rueckkehr: [/^https:\/\/chatgpt\.com\/connector_platform_oauth_redirect$/, /^https:\/\/chatgpt\.com\/connector\/oauth\/[\w-]{1,200}$/],
		client: /^https:\/\/chatgpt\.com\/[\w./-]+$/
	},
	lokal: {
		name: 'Eigenes Programm',
		imSatz: 'das Programm',
		schalter: 'ki_lokal',
		// Nur der eigene Rechner. Der Port wechselt bei jedem Mal.
		rueckkehr: [/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}\/[\w./-]*$/],
		client: /^https:\/\/(claude\.(ai|com)|chatgpt\.com)\/[\w./-]+$/
	}
};
const EIGENE_KENNUNG = /^wb-[\w-]{10,60}$/;
export const neueKennung = () => 'wb-' + randomToken(16);

export const dienstName = (dienst) => DIENSTE[dienst]?.name ?? 'KI';
/** Mitten im Satz: „Was darf das Programm …“ */
export const dienstImSatz = (dienst) => DIENSTE[dienst]?.imSatz ?? dienstName(dienst);
/** Kurz für Chronik und Verlauf */
export const kiName = (dienst) => (dienst === 'lokal' ? 'eigenes Programm' : dienstName(dienst));

/** Zu welchem Dienst gehört diese Rückkehr-Adresse? null = unbekannt, wird nie benutzt. */
export function dienstVon(redirectUri) {
	const uri = String(redirectUri ?? '');
	if (uri.length > 500 || !URL.canParse(uri)) return null;
	return Object.keys(DIENSTE).find((d) => DIENSTE[d].rueckkehr.some((r) => r.test(uri))) ?? null;
}

export function kennungPasst(dienst, clientId) {
	const id = String(clientId ?? '');
	return id.length <= 500 && (EIGENE_KENNUNG.test(id) || DIENSTE[dienst].client.test(id));
}

export const adresse = (origin) => `${origin}/mcp`;
/** Ist mit „resource“ wirklich diese Werkbank gemeint? Fehlt die Angabe (ältere KIs), gilt es als ja. */
export function meintUns(resource, origin) {
	if (resource == null || resource === '') return true;
	try {
		const u = new URL(resource);
		return u.origin === origin && !u.search && !u.hash && u.pathname.replace(/\/$/, '') === '/mcp';
	} catch {
		return false;
	}
}

// ---------- Rechte (scopes) ----------
export const LESEN = 'lesen';
export const SCHREIBEN = 'schreiben';
export const scopeText = (schreiben) => (schreiben ? `${LESEN} ${SCHREIBEN}` : LESEN);

// ---------- Code ----------
export function codeAusstellen({ user, dienst, clientId, redirectUri, challenge, schreiben }) {
	const code = randomToken();
	db.prepare(
		`INSERT INTO ki_codes (code_hash, user_id, dienst, client_id, redirect_uri, challenge, schreiben, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, unixepoch() + ?)`
	).run(hash(code), user.id, dienst, clientId, redirectUri, challenge, schreiben ? 1 : 0, CODE_SEK);
	return code;
}

/** Fehler für /ki/token, mit dem Kürzel aus dem OAuth-Standard. */
export class TokenFehler extends Error {
	constructor(kuerzel, text) {
		super(text);
		this.kuerzel = kuerzel;
	}
}

const pkce = (verifier) => createHash('sha256').update(verifier).digest('base64url');

export function codeEinloesen({ code, clientId, redirectUri, verifier }) {
	const c = db.prepare('SELECT * FROM ki_codes WHERE code_hash = ?').get(hash(String(code ?? '')));
	if (!c) throw new TokenFehler('invalid_grant', 'Code unbekannt oder abgelaufen.');
	if (c.benutzt) {
		// Zweimal derselbe Code: einer von beiden hat ihn abgefangen. Verbindung lieber trennen.
		if (c.verbindung_id) trennen(c.verbindung_id);
		throw new TokenFehler('invalid_grant', 'Code wurde schon benutzt.');
	}
	if (c.expires_at < jetzt()) throw new TokenFehler('invalid_grant', 'Code unbekannt oder abgelaufen.');
	if (c.client_id !== clientId || (redirectUri != null && c.redirect_uri !== redirectUri)) throw new TokenFehler('invalid_grant', 'Code gehört zu einer anderen Anfrage.');
	if (!/^[\w.~-]{43,128}$/.test(String(verifier ?? '')) || pkce(verifier) !== c.challenge) throw new TokenFehler('invalid_grant', 'code_verifier passt nicht.');
	if (!dienstAn(c.dienst)) throw new TokenFehler('invalid_grant', 'Der KI-Zugang ist ausgeschaltet.');
	return db.transaction(() => {
		// Sehr alte Verbindungen fliegen raus, wenn jemand immer wieder neu verbindet
		const alte = db.prepare('SELECT id FROM ki_verbindungen WHERE user_id = ? ORDER BY COALESCE(zuletzt, created_at) DESC, id DESC LIMIT -1 OFFSET ?').all(c.user_id, MAX_VERBINDUNGEN - 1);
		for (const a of alte) trennen(a.id);
		const id = Number(
			db.prepare('INSERT INTO ki_verbindungen (user_id, dienst, client_id, schreiben) VALUES (?, ?, ?, ?)').run(c.user_id, c.dienst, c.client_id, c.schreiben).lastInsertRowid
		);
		db.prepare('UPDATE ki_codes SET benutzt = 1, verbindung_id = ? WHERE code_hash = ?').run(id, c.code_hash);
		return schluessel(id, !!c.schreiben);
	})();
}

// ---------- Schlüssel ----------
const jetzt = () => Math.floor(Date.now() / 1000);

function schluessel(verbindungId, schreiben) {
	const zugang = randomToken();
	const erneuern = randomToken();
	const neu = db.prepare('INSERT INTO ki_tokens (token_hash, verbindung_id, art, expires_at) VALUES (?, ?, ?, ?)');
	neu.run(hash(zugang), verbindungId, 'zugang', jetzt() + ZUGANG_SEK);
	neu.run(hash(erneuern), verbindungId, 'erneuern', jetzt() + ERNEUERN_TAGE * 86400);
	return { access_token: zugang, token_type: 'Bearer', expires_in: ZUGANG_SEK, refresh_token: erneuern, scope: scopeText(schreiben) };
}

export function erneuern({ token, clientId }) {
	const t = db
		.prepare('SELECT t.*, v.client_id, v.schreiben, v.dienst FROM ki_tokens t JOIN ki_verbindungen v ON v.id = t.verbindung_id WHERE t.token_hash = ? AND t.art = ?')
		.get(hash(String(token ?? '')), 'erneuern');
	if (!t || t.expires_at < jetzt() || t.client_id !== clientId) throw new TokenFehler('invalid_grant', 'Bitte neu verbinden.');
	if (t.benutzt_am != null && t.benutzt_am < jetzt() - NACHSICHT_SEK) {
		// Ein längst getauschter Schlüssel taucht wieder auf: vielleicht gestohlen. Alles trennen.
		trennen(t.verbindung_id);
		throw new TokenFehler('invalid_grant', 'Bitte neu verbinden.');
	}
	if (!dienstAn(t.dienst)) throw new TokenFehler('temporarily_unavailable', 'Der KI-Zugang ist gerade ausgeschaltet.');
	return db.transaction(() => {
		db.prepare('UPDATE ki_tokens SET benutzt_am = COALESCE(benutzt_am, unixepoch()) WHERE token_hash = ?').run(t.token_hash);
		return schluessel(t.verbindung_id, !!t.schreiben);
	})();
}

/** Schlüssel ungültig machen (die KI meldet sich ab). Trennt die ganze Verbindung. */
export function widerrufen(token) {
	const t = db.prepare('SELECT verbindung_id FROM ki_tokens WHERE token_hash = ?').get(hash(String(token ?? '')));
	if (t) trennen(t.verbindung_id);
}

/** Wem gehört dieser Zugangs-Schlüssel? Gibt { user, verbindung } oder null. */
export function verbindungZu(token) {
	if (!token || token.length > 200) return null;
	const z = db
		.prepare(
			`SELECT v.id, v.user_id, v.dienst, v.schreiben, v.zuletzt FROM ki_tokens t JOIN ki_verbindungen v ON v.id = t.verbindung_id
			 WHERE t.token_hash = ? AND t.art = 'zugang' AND t.expires_at > unixepoch()`
		)
		.get(hash(token));
	if (!z) return null;
	const user = db.prepare('SELECT * FROM users WHERE id = ?').get(z.user_id);
	if (!user) return null;
	if ((z.zuletzt ?? 0) < jetzt() - 60) db.prepare('UPDATE ki_verbindungen SET zuletzt = unixepoch() WHERE id = ?').run(z.id);
	return { user, verbindung: { id: z.id, dienst: z.dienst, name: kiName(z.dienst), schreiben: !!z.schreiben } };
}

// ---------- Verbindungen ----------
export function dienstAn(dienst) {
	const e = einstellungen();
	return e.ki_an && !!DIENSTE[dienst] && e[DIENSTE[dienst].schalter];
}

/** Verbindung trennen: alle ihre Schlüssel gelten sofort nicht mehr. */
export function trennen(id) {
	db.prepare('DELETE FROM ki_verbindungen WHERE id = ?').run(Number(id));
}

export const alleTrennen = () => db.prepare('DELETE FROM ki_verbindungen').run().changes;

/** Verbindungen einer Person (oder aller), mit der Zahl der Änderungen in den letzten 24 Stunden. */
export function verbindungen(userId = null) {
	return db
		.prepare(
			`SELECT v.id, v.user_id, v.dienst, v.schreiben, v.created_at, v.zuletzt, u.name AS user_name, u.avatar_url, u.color,
			        (SELECT COUNT(DISTINCT art || objekt_id) FROM verlauf h WHERE h.user_id = v.user_id AND h.ki IS NOT NULL AND h.ki_id = v.id AND h.zeit > unixepoch() - 86400) AS heute
			 FROM ki_verbindungen v JOIN users u ON u.id = v.user_id
			 WHERE ? IS NULL OR v.user_id = ? ORDER BY COALESCE(v.zuletzt, v.created_at) DESC`
		)
		.all(userId, userId)
		// jetzt: was die Verbindung gerade wirklich darf (Plattform-Einstellungen eingerechnet)
		.map((v) => ({ ...v, name: dienstName(v.dienst), jetzt: !dienstAn(v.dienst) ? 'aus' : v.schreiben && einstellungen().ki_schreiben ? 'schreiben' : 'lesen' }));
}

// ---------- Bremse ----------
/**
 * Wie viel darf diese Person über ihre KIs noch ändern? Gezählt werden angelegte und geänderte Ideen und Aufgaben aus dem
 * Verlauf, über alle ihre KIs zusammen. Ein Neustart der Werkbank setzt den Zähler also nicht zurück.
 */
export function kiSpielraum(userId) {
	const e = einstellungen();
	const seit = db.prepare('SELECT COUNT(*) AS c FROM (SELECT DISTINCT vorgang, art, objekt_id FROM verlauf WHERE user_id = ? AND ki IS NOT NULL AND zeit > unixepoch() - ?)');
	const stunde = e.ki_pro_stunde - seit.get(userId, 3600).c;
	const tag = e.ki_pro_tag - seit.get(userId, 86400).c;
	return { frei: Math.max(0, Math.min(stunde, tag)), grund: tag <= stunde ? 'tag' : 'stunde', pro_stunde: e.ki_pro_stunde, pro_tag: e.ki_pro_tag };
}

export function kiAufraeumen() {
	db.prepare('DELETE FROM ki_codes WHERE expires_at < unixepoch() - 86400').run();
	db.prepare('DELETE FROM ki_tokens WHERE expires_at < unixepoch()').run();
	// Verbindungen ohne gültigen Schlüssel sind tot
	db.prepare('DELETE FROM ki_verbindungen WHERE created_at < unixepoch() - 86400 AND NOT EXISTS (SELECT 1 FROM ki_tokens t WHERE t.verbindung_id = ki_verbindungen.id)').run();
}
