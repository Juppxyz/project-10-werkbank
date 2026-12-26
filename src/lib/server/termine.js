// Termine laden, prüfen und speichern. Gerechnet wird in src/lib/termine.js.
import { db } from './db.js';
import { sichererLink } from '../mods.js';
import { vorkommen, endeVon, nachZeit, istTag, istZeit, nummer, tagVon, WIEDERHOLUNG_IDS, MAX_TAGE } from '../termine.js';

// Der Server läuft meist auf Weltzeit. „Heute“ und „jetzt“ meinen immer die deutsche Uhr.
const uhr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });
/** { heute: '2026-12-31', uhrzeit: '19:30' } */
export function jetzt(datum = new Date()) {
	const [heute, uhrzeit] = uhr.format(datum).split(' ');
	return { heute, uhrzeit };
}

const SQL = `SELECT t.*, d.name AS dep_name, d.emoji AS dep_emoji, d.color AS dep_color, c.name AS created_by_name, u.name AS updated_by_name,
		(SELECT group_concat(a.tag) FROM termin_ausfall a WHERE a.termin_id = t.id) AS ausfall
	FROM termine t LEFT JOIN departments d ON d.id = t.department_id
	LEFT JOIN users c ON c.id = t.created_by LEFT JOIN users u ON u.id = t.updated_by`;
const fertig = (t) => t && { ...t, ausfall: t.ausfall ? t.ausfall.split(',') : [], ort_link: /^https?:/i.test(t.ort) ? sichererLink(t.ort) : '' };

export const terminLaden = (id) => fertig(db.prepare(`${SQL} WHERE t.id = ?`).get(id));

/** Alle Termine, die den Zeitraum berühren können (Wiederholungen rechnet der Browser aus) */
export function termineIm(von, bis) {
	return db
		.prepare(
			`${SQL} WHERE t.tag <= @bis AND CASE WHEN t.wiederholung = '' THEN COALESCE(t.ende_tag, t.tag) >= @von
			        ELSE t.wiederholen_bis IS NULL OR t.wiederholen_bis >= date(@von, '-${MAX_TAGE} days') END`
		)
		.all({ von, bis })
		.map(fertig);
}

/** Uhrzeit, ab der ein Termin an seinem letzten Tag vorbei ist. Ohne Ende rechnen wir mit drei Stunden, sonst zählt der ganze Tag. */
function schlussHeute(t) {
	const spaet = '24:00';
	if (t.ende_zeit) return !t.ende_tag && t.ende_zeit < t.zeit ? spaet : t.ende_zeit;
	if (!t.zeit || t.ende_tag) return spaet;
	const stunde = Number(t.zeit.slice(0, 2)) + 3;
	return stunde < 24 ? String(stunde).padStart(2, '0') + t.zeit.slice(2) : spaet;
}

/** Die nächsten Termine ab jetzt, höchstens ein Jahr voraus. Was ausfällt, fehlt. */
export function naechsteTermine(anzahl) {
	const { heute, uhrzeit } = jetzt();
	const bis = tagVon(nummer(heute) + 366);
	const liste = [];
	for (const t of termineIm(heute, bis)) {
		// Pro Termin reichen so viele Tage wie gesucht, plus die, die ausfallen, plus einer, der heute schon vorbei ist
		for (const tag of vorkommen(t, heute, bis, anzahl + t.ausfall.length + 1)) {
			if (t.ausfall.includes(tag)) continue;
			if (endeVon(t, tag) === heute && schlussHeute(t) <= uhrzeit) continue; // heute, aber schon vorbei
			liste.push({ id: t.id, titel: t.titel, zeit: t.zeit, ende_tag: t.ende_tag, tag, dep_name: t.dep_name, dep_emoji: t.dep_emoji, dep_color: t.dep_color });
		}
	}
	return { heute, termine: liste.sort((a, b) => a.tag.localeCompare(b.tag) || nachZeit(a, b)).slice(0, anzahl) };
}

// Kürzester Abstand zweier Wiederholungen in Tagen
const ABSTAND = { woche: 7, zwei_wochen: 14, monat: 28, monat_wochentag: 28, jahr: 365 };

const text = (v, max) => String(v ?? '').trim().slice(0, max);
const eineZeile = (v, max) => text(String(v ?? '').replace(/\s+/g, ' '), max);

/** Formular prüfen: { werte } oder { fehler } */
export function terminLesen(form) {
	const w = {
		titel: eineZeile(form.get('titel'), 100),
		tag: text(form.get('tag'), 10),
		zeit: text(form.get('zeit'), 5) || null,
		ende_tag: text(form.get('ende_tag'), 10) || null,
		ende_zeit: text(form.get('ende_zeit'), 5) || null,
		wiederholung: text(form.get('wiederholung'), 20),
		wiederholen_bis: text(form.get('wiederholen_bis'), 10) || null,
		ort: eineZeile(form.get('ort'), 200),
		notiz: text(form.get('notiz'), 2000),
		department_id: Number(form.get('department_id')) || null
	};
	if (!w.titel) return { fehler: 'Wie heißt der Termin?' };
	if (!istTag(w.tag)) return { fehler: 'An welchem Tag ist der Termin?' };
	if (w.zeit && !istZeit(w.zeit)) return { fehler: 'Die Uhrzeit stimmt nicht (z. B. 19:30).' };
	if (w.ende_zeit && !istZeit(w.ende_zeit)) return { fehler: 'Die Uhrzeit vom Ende stimmt nicht (z. B. 21:00).' };
	if (w.ende_zeit && !w.zeit) return { fehler: 'Trag auch ein, um wie viel Uhr es losgeht.' };
	if (w.ende_tag) {
		if (!istTag(w.ende_tag) || w.ende_tag < w.tag) return { fehler: 'Das Ende liegt vor dem Anfang.' };
		const tage = nummer(w.ende_tag) - nummer(w.tag);
		if (tage >= MAX_TAGE) return { fehler: `Ein Termin dauert höchstens ${MAX_TAGE} Tage.` };
		// Ausdrücklich derselbe Tag, aber das Ende vor dem Anfang: das ist ein Vertipper, nicht „über Mitternacht“
		if (tage === 0 && w.ende_zeit && w.ende_zeit < w.zeit) return { fehler: 'Das Ende liegt vor dem Anfang.' };
		// Bis in die Nacht (20:00 bis 1:00 am nächsten Tag) ist ein Abend, kein Termin über zwei Tage
		if (tage === 0 || (tage === 1 && w.ende_zeit && w.ende_zeit < w.zeit)) w.ende_tag = null;
	}
	if (!w.ende_tag && w.ende_zeit && w.ende_zeit === w.zeit) return { fehler: 'Anfang und Ende sind gleich.' };
	if (!WIEDERHOLUNG_IDS.includes(w.wiederholung)) return { fehler: 'Diese Wiederholung gibt es nicht.' };
	if (!w.wiederholung) w.wiederholen_bis = null;
	// Verwechslung abfangen: „Bis Tag“ für das Ende der ganzen Reihe gehalten
	if (w.wiederholung && w.ende_tag && nummer(w.ende_tag) - nummer(w.tag) >= ABSTAND[w.wiederholung])
		return { fehler: 'So dauert ein Termin länger als bis zur nächsten Wiederholung. „Bis Tag“ meint einen einzelnen Termin, das Ende der Reihe steht bei „Wiederholen bis“.' };
	if (w.wiederholen_bis && (!istTag(w.wiederholen_bis) || w.wiederholen_bis < w.tag)) return { fehler: 'Die Wiederholung endet vor dem ersten Termin.' };
	if (w.department_id && !db.prepare('SELECT 1 FROM departments WHERE id = ?').get(w.department_id)) return { fehler: 'Diese Abteilung gibt es nicht (mehr).' };
	return { werte: w };
}

/** Beginnt der Termin an diesem Tag? */
export const beginntAm = (t, tag) => istTag(tag) && vorkommen(t, tag, tag).includes(tag);

/** Ausfälle wegräumen, die nach einer Änderung auf keinen Termin mehr fallen. In einer Transaktion aufrufen. */
export function ausfallAufraeumen(id) {
	const t = terminLaden(id);
	for (const tag of t.ausfall) if (!beginntAm(t, tag)) db.prepare('DELETE FROM termin_ausfall WHERE termin_id = ? AND tag = ?').run(id, tag);
}
