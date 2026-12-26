// Kalender: rechnen mit Tagen und Terminen (Browser und Server).
//
// Ein Tag ist immer ein Text wie „2026-12-31“, eine Uhrzeit „19:30“, beides in deutscher Zeit und ohne Umrechnen. Darum
// verschiebt die Zeitumstellung nichts, und alle sehen dieselbe Uhrzeit, egal wo ihr Rechner steht.
// Gerechnet wird mit fortlaufenden Tagesnummern (nummer/tagVon), nie mit Millisekunden der Ortszeit.

export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const ERSTES_JAHR = 2000;
export const LETZTES_JAHR = 2099;
export const MAX_TAGE = 60; // so viele Tage darf ein einzelner Termin höchstens dauern

const zwei = (n) => String(n).padStart(2, '0');
const teile = (tag) => tag.split('-').map(Number); // [Jahr, Monat 1–12, Tag]
/** Fortlaufende Nummer eines Tages und zurück */
export const nummer = (tag) => { const [j, m, t] = teile(tag); return Date.UTC(j, m - 1, t) / 86_400_000; };
export const tagVon = (nr) => new Date(nr * 86_400_000).toISOString().slice(0, 10);
const tagAus = (j, m, t) => `${j}-${zwei(m)}-${zwei(t)}`;
const tageImMonat = (j, m) => new Date(Date.UTC(j, m, 0)).getUTCDate();
/** 0 = Montag … 6 = Sonntag */
export const wochentag = (tag) => (((nummer(tag) + 3) % 7) + 7) % 7;

/** Gibt es diesen Tag wirklich? (kein 30. Februar) */
export function istTag(wert) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(wert ?? '')) return false;
	const [j, m, t] = teile(wert);
	return j >= ERSTES_JAHR && j <= LETZTES_JAHR && m >= 1 && m <= 12 && t >= 1 && t <= tageImMonat(j, m);
}
export const istZeit = (wert) => /^([01]\d|2[0-3]):[0-5]\d$/.test(wert ?? '');

// ---------- Wiederholungen ----------

/** Der wievielte Samstag im Monat? 1 bis 4, ab dem 29. „der letzte“ (5) */
const wievielter = (tag) => Math.ceil(teile(tag)[2] / 7);

/** Auswahl für den Dialog, passend zum gewählten Tag */
export function wiederholungen(tag) {
	const [, m, t] = teile(tag);
	const wt = WOCHENTAGE[wochentag(tag)];
	const n = wievielter(tag);
	return [
		{ id: '', name: 'einmalig' },
		{ id: 'woche', name: `jede Woche am ${wt}` },
		{ id: 'zwei_wochen', name: `alle zwei Wochen am ${wt}` },
		{ id: 'monat_wochentag', name: `jeden Monat am ${n > 4 ? 'letzten' : `${n}.`} ${wt}` },
		{ id: 'monat', name: `jeden Monat am ${t}.${t > 28 ? ' (sonst am letzten Tag)' : ''}` },
		{ id: 'jahr', name: `jedes Jahr am ${t}. ${MONATE[m - 1]}` }
	];
}
export const WIEDERHOLUNG_IDS = wiederholungen('2026-01-01').map((w) => w.id);
export const wiederholungText = (t) =>
	(wiederholungen(t.tag).find((w) => w.id === t.wiederholung)?.name ?? '') + (t.wiederholen_bis ? `, bis ${datumKurz(t.wiederholen_bis)}` : '');

/**
 * An welchen Tagen beginnt der Termin, sodass er den Zeitraum von–bis (Tage, beide eingeschlossen) berührt?
 * Höchstens `max` Tage, der früheste zuerst.
 */
export function vorkommen(t, von, bis, max = Infinity) {
	const start = nummer(t.tag);
	const dauer = t.ende_tag ? nummer(t.ende_tag) - start : 0;
	const ab = Math.max(start, nummer(von) - dauer);
	const letzter = Math.min(nummer(bis), t.wiederholung && t.wiederholen_bis ? nummer(t.wiederholen_bis) : Infinity);
	const tage = [];
	const nimm = (nr) => { if (nr >= ab && nr <= letzter && tage.length < max) tage.push(tagVon(nr)); };
	if (ab > letzter) return tage;
	if (!t.wiederholung) nimm(start);
	else if (t.wiederholung === 'woche' || t.wiederholung === 'zwei_wochen') {
		const schritt = t.wiederholung === 'woche' ? 7 : 14;
		for (let nr = start + Math.ceil((ab - start) / schritt) * schritt; nr <= letzter && tage.length < max; nr += schritt) nimm(nr);
	} else {
		const [, m0, t0] = teile(t.tag);
		const wt = wochentag(t.tag), n = wievielter(t.tag);
		const [jAb, mAb] = teile(tagVon(ab));
		const schritt = t.wiederholung === 'jahr' ? 12 : 1;
		// Monate durchzählen (Jahr * 12 + Monat), beim Jahr nur den einen
		for (let i = t.wiederholung === 'jahr' ? jAb * 12 + m0 - 1 : jAb * 12 + mAb - 1; tage.length < max; i += schritt) {
			const j = Math.floor(i / 12), m = (i % 12) + 1;
			if (nummer(tagAus(j, m, 1)) > letzter) break;
			const ende = tageImMonat(j, m);
			if (t.wiederholung === 'monat_wochentag') {
				const erster = 1 + ((wt - wochentag(tagAus(j, m, 1)) + 7) % 7);
				const tag = n > 4 ? erster + 7 * Math.floor((ende - erster) / 7) : erster + 7 * (n - 1);
				nimm(nummer(tagAus(j, m, tag)));
			} else nimm(nummer(tagAus(j, m, Math.min(t0, ende))));
		}
	}
	return tage;
}

/** Letzter Tag eines Termins, der am Tag `ab` beginnt */
export const endeVon = (t, ab) => (t.ende_tag ? tagVon(nummer(ab) + nummer(t.ende_tag) - nummer(t.tag)) : ab);

/** Ganztägige zuerst, dann nach Uhrzeit */
export const nachZeit = (a, b) => (a.zeit ?? '').localeCompare(b.zeit ?? '') || a.titel.localeCompare(b.titel, 'de') || a.id - b.id;

// ---------- Monatsblatt ----------

export const istMonat = (wert) => /^\d{4}-\d{2}$/.test(wert ?? '') && istTag(wert + '-01');
/** Monat verschieben: monatPlus('2026-12', 1) = '2027-01' (oder null außerhalb der Jahre) */
export function monatPlus(monat, n) {
	const [j, m] = monat.split('-').map(Number);
	const i = j * 12 + m - 1 + n;
	const neu = `${Math.floor(i / 12)}-${zwei((i % 12) + 1)}`;
	return istMonat(neu) ? neu : null;
}
export const monatName = (monat) => { const [j, m] = monat.split('-').map(Number); return `${MONATE[m - 1]} ${j}`; };
/** Die Tage auf dem Monatsblatt, in Wochen von Montag bis Sonntag (mit den Rand-Tagen der Nachbar-Monate) */
export function monatsblatt(monat) {
	const erster = nummer(monat + '-01');
	const letzter = erster + tageImMonat(...monat.split('-').map(Number)) - 1;
	const wochen = [];
	for (let nr = erster - wochentag(monat + '-01'); nr <= letzter; nr += 7) wochen.push(Array.from({ length: 7 }, (_, i) => tagVon(nr + i)));
	return wochen;
}

// ---------- Anzeige ----------

export const datumKurz = (tag) => { const [j, m, t] = teile(tag); return `${t}.${m}.${j}`; };
/** „Donnerstag, 31. Dezember 2026“ */
export const datumLang = (tag) => { const [j, m, t] = teile(tag); return `${WOCHENTAGE[wochentag(tag)]}, ${t}. ${MONATE[m - 1]} ${j}`; };
/** „Heute“, „Morgen“ oder „Do, 31. Dez.“ (mit Jahr, wenn es weit weg ist) */
export function datumNah(tag, heute) {
	const abstand = nummer(tag) - nummer(heute);
	if (abstand === 0) return 'Heute';
	if (abstand === 1) return 'Morgen';
	const [j, m, t] = teile(tag);
	const name = MONATE[m - 1];
	return `${WOCHENTAGE[wochentag(tag)].slice(0, 2)}, ${t}. ${name.length > 4 ? name.slice(0, 3) + '.' : name}${Math.abs(abstand) < 300 ? '' : ` ${j}`}`;
}

/** Wann genau: „19:00 bis 21:00 Uhr“, „ganztägig“, „bis Sonntag, 3. Januar 2027, 18:00 Uhr“. `ab` = Tag, an dem dieses Vorkommen beginnt. */
export function zeitraum(t, ab) {
	if (t.ende_tag) return `${datumLang(ab)}${t.zeit ? `, ${t.zeit} Uhr` : ''} bis ${datumLang(endeVon(t, ab))}${t.ende_zeit ? `, ${t.ende_zeit} Uhr` : ''}`;
	const uhr = !t.zeit ? 'ganztägig' : t.ende_zeit ? `${t.zeit} bis ${t.ende_zeit} Uhr` : `${t.zeit} Uhr`;
	return `${datumLang(ab)}, ${uhr}`;
}
