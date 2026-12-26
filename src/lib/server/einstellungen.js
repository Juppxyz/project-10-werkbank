// Plattform-Einstellungen. In der Datenbank steht nur, was von der Vorgabe abweicht.
// Ändern darf sie nur, wer in PLATTFORM_DISCORD_IDS steht (Seite /plattform).
import { db } from './db.js';

const schalter = { lesen: (v) => v === '1', pruefen: (v) => (v ? '1' : '0') };
const zahl = (min, max) => ({
	lesen: Number,
	pruefen: (v) => {
		const n = Math.round(Number(v));
		return Number.isFinite(n) ? String(Math.min(max, Math.max(min, n))) : null;
	}
});

/** Neue Einstellung = neue Zeile hier (vorgabe als Text, so wie sie in der Datenbank stünde). */
const EINSTELLUNGEN = {
	ki_an: { vorgabe: '0', ...schalter }, // KI-Zugang überhaupt? Aus, bis ihn jemand bewusst einschaltet.
	ki_schreiben: { vorgabe: '1', ...schalter }, // dürfen KIs auch anlegen und ändern?
	ki_claude: { vorgabe: '1', ...schalter },
	ki_chatgpt: { vorgabe: '1', ...schalter },
	ki_lokal: { vorgabe: '0', ...schalter }, // Programme auf dem eigenen Rechner (Claude Code, Codex …)
	ki_pro_stunde: { vorgabe: '100', ...zahl(1, 2000) }, // Änderungen pro Person über ihre KIs
	ki_pro_tag: { vorgabe: '300', ...zahl(1, 10000) },
	einladungen_an: { vorgabe: '1', ...schalter }, // können neue Leute per Einladung dazukommen?
	sitzung_tage: { vorgabe: '30', ...zahl(1, 90) }, // so lange bleibt man angemeldet
	bilder_mb: { vorgabe: '500', ...zahl(1, 20000) } // so viel Platz dürfen alle Bilder zusammen belegen
};

/** Alle Einstellungen als fertige Werte (true/false oder Zahl). */
export function einstellungen() {
	const gespeichert = new Map(db.prepare('SELECT schluessel, wert FROM einstellungen').all().map((z) => [z.schluessel, z.wert]));
	return Object.fromEntries(Object.entries(EINSTELLUNGEN).map(([k, e]) => [k, e.lesen(gespeichert.get(k) ?? e.vorgabe)]));
}

/** Nur die übergebenen Einstellungen ändern. Unbekannte Namen und unbrauchbare Werte werden übergangen. */
export function einstellungenSpeichern(neu) {
	db.transaction(() => {
		for (const [k, v] of Object.entries(neu)) {
			const e = Object.hasOwn(EINSTELLUNGEN, k) ? EINSTELLUNGEN[k] : null;
			const wert = e?.pruefen(v);
			if (wert == null) continue;
			if (wert === e.vorgabe) db.prepare('DELETE FROM einstellungen WHERE schluessel = ?').run(k);
			else db.prepare('INSERT OR REPLACE INTO einstellungen (schluessel, wert) VALUES (?, ?)').run(k, wert);
		}
	})();
}
