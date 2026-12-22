// Verlauf: alte Änderungen an Mindmaps und Aufgaben ansehen und zurücknehmen.
//
// Die Einträge schreibt mitschrift.js. Zurücknehmen heißt: alles so hinstellen, als wäre eine Auswahl von Änderungen
// (z. B. „alles von Max über Claude seit gestern 23 Uhr“) nie passiert. Das Rechnen macht rueckbau.js.
// Was andere danach gemacht haben, bleibt stehen:
//   - Ein Feld (Text, Farbe, Status …) geht nur zurück, wenn die letzte Änderung daran aus der Auswahl kommt.
//   - Etwas Neues verschwindet nur, wenn sonst niemand daran weitergearbeitet hat.
//   - Gelöschtes kommt mit derselben Nummer zurück, darum passen Links und Verknüpfungen wieder.
// Das Zurücknehmen steht selbst im Verlauf und lässt sich genauso zurücknehmen.
import { error } from '@sveltejs/kit';
import { db } from './db.js';
import { mitAkteur, akteur } from './akteur.js';
import { canEditMap } from './rechte.js';
import { istPlattform } from './auth.js';
import { Rueckbau, KeinPlatz } from './rueckbau.js';

export const AUFHEBEN_TAGE = 90;
const MAX_EINTRAEGE = 60_000; // so viele Einträge auf einmal zurücknehmen

export function verlaufAufraeumen() {
	db.prepare('DELETE FROM verlauf WHERE zeit < unixepoch() - ? * 86400').run(AUFHEBEN_TAGE);
}

// ---------- Auswahl ----------
const ganz = (v) => {
	if (typeof v !== 'number' && (typeof v !== 'string' || !/^\d{1,15}$/.test(v))) return null;
	return Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : null;
};
/** Zeitpunkt in Sekunden, höchstens Jahr 2286 (darüber kann der Browser kein Datum mehr zeigen) */
const zeitpunkt = (v) => (ganz(v) == null ? null : Math.min(ganz(v), 9_999_999_999));

/** Auswahl aus einer Adresse oder Anfrage lesen (nur bekannte Felder, nur ganze Zahlen). */
export function auswahlLesen(roh) {
	const ki = ganz(roh.ki_id) ? 'eine' : ['nur', 'ohne'].includes(roh.ki) ? roh.ki : null;
	return {
		person: ganz(roh.person), // Nummer der Person
		ki, // null = egal, 'nur' = nur über KI, 'ohne' = nur von Hand, 'eine' = nur diese Verbindung
		ki_id: ki === 'eine' ? ganz(roh.ki_id) : null,
		karte: ganz(roh.karte), // nur diese Mindmap
		brett: ganz(roh.brett), // nur Aufgaben dieser Abteilung
		seit: zeitpunkt(roh.seit), // Zeitraum in Sekunden seit 1970
		bis: zeitpunkt(roh.bis),
		von_id: ganz(roh.von_id), // Einträge von … bis …
		bis_id: ganz(roh.bis_id),
		zurueck: ganz(roh.zurueck) // 1 = nur Zurückgenommenes, 0 = nur Übriges
	};
}

function bedingung(a) {
	const teile = ['1 = 1'];
	const werte = [];
	const dazu = (sql, wert) => { teile.push(sql); werte.push(wert); };
	if (a.person != null) dazu('user_id = ?', a.person);
	if (a.ki === 'nur') teile.push('ki IS NOT NULL');
	if (a.ki === 'ohne') teile.push('ki IS NULL');
	if (a.ki === 'eine') dazu('ki_id = ?', a.ki_id);
	if (a.karte != null) dazu('map_id = ?', a.karte);
	if (a.brett != null) dazu("art = 'aufgabe' AND department_id = ?", a.brett);
	if (a.seit != null) dazu('zeit >= ?', a.seit);
	if (a.bis != null) dazu('zeit <= ?', a.bis);
	if (a.von_id != null) dazu('id >= ?', a.von_id);
	if (a.bis_id != null) dazu('id <= ?', a.bis_id);
	if (a.zurueck != null) teile.push(a.zurueck ? 'zurueck > 0' : 'zurueck = 0');
	return { sql: teile.join(' AND '), werte };
}

/**
 * Darf diese Person diese Auswahl zurücknehmen? Eigene Änderungen (und die der eigenen KI) immer, der Admin alles,
 * die Plattform-Betreuung alles, was über KIs kam. Auf einer einzelnen Karte jeder, der sie bearbeiten darf.
 * Zusätzlich gilt beim Zurücknehmen für jedes einzelne Stück das normale Recht.
 */
export function darfZuruecknehmen(user, a) {
	if (!user) return false;
	if (user.role === 'admin' || a.person === user.id) return true;
	if (istPlattform(user) && (a.ki === 'nur' || a.ki === 'eine')) return true;
	if (a.karte == null) return false;
	const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(a.karte);
	return !!map && canEditMap(user, map, db.prepare('SELECT * FROM departments WHERE id = ?').get(map.department_id));
}

// ---------- Ansehen ----------
/**
 * Der Verlauf als Liste, neueste zuerst. Was jemand kurz hintereinander an derselben Stelle gemacht hat,
 * steht in einem Eintrag. vor: nur Älteres als diese Nummer (zum Weiterblättern).
 */
export function verlaufListe(a, { vor = null, limit = 40 } = {}) {
	const PAUSE = 15 * 60; // so lange Pause trennt zwei Einträge
	const FENSTER = 15_000; // so viele Zeilen werden dafür höchstens gelesen
	const b = bedingung(a);
	const zeilen = db
		.prepare(
			`SELECT id, zeit, vorgang, user_id, user_name, ki, ki_id, zurueck, art, objekt_id, map_id, department_id, aktion,
			        CASE art WHEN 'idee' THEN COALESCE(json_extract(nachher, '$.text'), json_extract(vorher, '$.text'))
			                 ELSE COALESCE(json_extract(nachher, '$.title'), json_extract(vorher, '$.title')) END AS name,
			        CASE WHEN aktion = 'geaendert' THEN (SELECT group_concat(key) FROM json_each(vorher)) END AS felder
			 FROM verlauf WHERE ${b.sql} AND (? IS NULL OR id < ?) ORDER BY id DESC LIMIT ?`
		)
		.all(...b.werte, vor, vor, FENSTER);

	const gruppen = [];
	const offen = new Map(); // Stelle und Person -> letzte Gruppe
	let weiter = null;
	for (const z of zeilen) {
		// Verknüpfung Aufgabe-Idee: ändert sich nur nebenbei, wenn eine Idee gelöscht wird
		if (z.art === 'aufgabe' && z.felder === 'node_id') continue;
		const stelle = z.map_id != null ? 'k' + z.map_id : 'b' + z.department_id;
		const schluessel = [stelle, z.user_id, z.ki_id, !!z.zurueck].join('|');
		let g = offen.get(schluessel);
		// Löschen steht immer für sich, eine gelöschte Karte und jedes Zurücknehmen auch: so lässt sich genau das zurückholen
		const loescht = z.aktion === 'geloescht';
		if (!g || (g.letzterVorgang !== z.vorgang && (g.zeitVon - z.zeit > PAUSE || z.zurueck || g.loescht !== loescht || g.karteWeg != null))) {
			if (gruppen.length >= limit) {
				weiter = z.id + 1;
				break;
			}
			g = {
				von: z.id, bis: z.id, zeitVon: z.zeit, zeitBis: z.zeit, letzterVorgang: z.vorgang, loescht,
				user_id: z.user_id, user_name: z.user_name, ki: z.ki, ki_id: z.ki_id, zurueck: z.zurueck,
				map_id: z.map_id, department_id: z.department_id,
				neu: new Set(), geloescht: new Set(), geaendert: new Set(), verschoben: new Set(), namen: new Map(), karteNeu: false, karteWeg: null
			};
			gruppen.push(g);
			offen.set(schluessel, g);
		}
		g.von = z.id;
		g.zeitVon = z.zeit;
		g.letzterVorgang = z.vorgang;
		if (z.art === 'karte') {
			if (z.aktion === 'neu') g.karteNeu = true;
			if (z.aktion === 'geloescht') g.karteWeg = z.name;
		} else {
			// Beim Löschen einer Idee wird sie vorher von ihrer Oberidee gelöst: das ist keine eigene Änderung
			const nurPlatz = z.felder && z.felder.split(',').every((f) => f === 'x' || f === 'y');
			if (z.aktion === 'geaendert') (nurPlatz ? g.verschoben : g.geaendert).add(z.objekt_id);
			else g[z.aktion].add(z.objekt_id);
			if (z.name && !g.namen.has(z.objekt_id) && !nurPlatz && g.namen.size < 40) g.namen.set(z.objekt_id, z.name);
		}
	}
	if (weiter == null && zeilen.length === FENSTER) weiter = zeilen.at(-1).id;

	const karte = db.prepare('SELECT m.id, m.title, m.owner_id, d.slug, d.name AS dep_name, d.emoji FROM maps m JOIN departments d ON d.id = m.department_id WHERE m.id = ?');
	const dep = db.prepare('SELECT slug, name AS dep_name, emoji FROM departments WHERE id = ?');
	const alterTitel = db.prepare("SELECT COALESCE(json_extract(vorher, '$.title'), json_extract(nachher, '$.title')) AS title FROM verlauf WHERE art = 'karte' AND objekt_id = ? ORDER BY id DESC LIMIT 1");
	const eintraege = gruppen.map((g) => {
		for (const id of g.geloescht) { g.geaendert.delete(id); g.verschoben.delete(id); }
		for (const id of g.neu) { g.geaendert.delete(id); g.verschoben.delete(id); }
		for (const id of g.geaendert) g.verschoben.delete(id);
		const k = g.map_id != null ? karte.get(g.map_id) : null;
		return {
			von: g.von, bis: g.bis, zeitVon: g.zeitVon, zeitBis: g.zeitBis,
			user_id: g.user_id, user_name: g.user_name, ki: g.ki, ki_id: g.ki_id, zurueck: !!g.zurueck,
			map_id: g.map_id, department_id: g.map_id == null ? g.department_id : null,
			ort: k ?? (g.map_id != null ? { title: g.karteWeg ?? alterTitel.get(g.map_id)?.title ?? 'gelöschte Karte', weg: true } : (dep.get(g.department_id) ?? { dep_name: 'gelöschte Abteilung', weg: true })),
			neu: g.neu.size, geaendert: g.geaendert.size, geloescht: g.geloescht.size, verschoben: g.verschoben.size,
			karteNeu: g.karteNeu, karteWeg: g.karteWeg != null,
			namen: [...g.namen.values()].slice(0, 4)
		};
	});
	return { eintraege, weiter };
}

/** Wer im Verlauf vorkommt (für den Filter). */
export function verlaufPersonen() {
	return db
		.prepare('SELECT user_id AS id, user_name AS name FROM verlauf WHERE id IN (SELECT MAX(id) FROM verlauf WHERE user_id IS NOT NULL GROUP BY user_id) ORDER BY name COLLATE NOCASE')
		.all();
}

// ---------- Zurücknehmen ----------
class NurProbe extends Error {}

/**
 * Die ausgewählten Einträge. Wo eine Idee oder Karte gelöscht (oder eine Karte angelegt) wurde, gehört alles dazu,
 * was derselbe Klick auf dieser Karte ausgelöst hat. Sonst käme eine Karte ohne ihre Ideen zurück.
 * von_id und bis_id sind die Grenzen ohne dieses Zubehör: damit trifft dieselbe Auswahl nach der Vorschau genau dasselbe.
 */
function auswahlHolen(a) {
	const b = bedingung(a);
	const spalten = 'v.id, v.art, v.objekt_id, v.vorgang, v.user_id, v.user_name, v.ki, v.zurueck';
	const treffer = db.prepare(`SELECT ${spalten} FROM verlauf v WHERE ${b.sql} ORDER BY id LIMIT ?`).all(...b.werte, MAX_EINTRAEGE + 1);
	const zeilen = new Map(treffer.map((z) => [z.id, z]));
	const dazu = db.prepare(
		`SELECT ${spalten} FROM (SELECT DISTINCT vorgang, map_id FROM verlauf WHERE ${b.sql} AND map_id IS NOT NULL AND (aktion = 'geloescht' OR (art = 'karte' AND aktion = 'neu'))) g
		 CROSS JOIN verlauf v ON v.vorgang = g.vorgang AND v.map_id = g.map_id LIMIT ?`
	);
	for (const z of dazu.all(...b.werte, MAX_EINTRAEGE + 1)) zeilen.set(z.id, z);
	return { zeilen: [...zeilen.values()].sort((x, y) => x.id - y.id), von_id: treffer[0]?.id, bis_id: treffer.at(-1)?.id };
}

/**
 * Auswahl zurücknehmen. Mit nurProbe: alles durchrechnen und nichts speichern (für die Vorschau).
 * Gibt zurück, was sich ändert, was stehen bleibt und wessen Änderungen betroffen sind.
 * neu: die Einträge, die dabei entstanden sind (um genau das wieder aufzuheben).
 */
export function zuruecknehmen(user, a, { nurProbe = false } = {}) {
	if (!darfZuruecknehmen(user, a)) error(403, 'Das darfst du nicht zurücknehmen. Die eigenen Änderungen gehen immer, für andere frag den Admin.');
	const { zeilen, von_id, bis_id } = auswahlHolen(a);
	if (!zeilen.length) error(400, 'In diesem Zeitraum gibt es nichts zurückzunehmen.');
	if (zeilen.length > MAX_EINTRAEGE) error(400, 'Das ist zu viel auf einmal. Nimm einen kürzeren Zeitraum.');

	// Die Plattform-Betreuung darf KI-Änderungen überall zurücknehmen, auch wo sie nicht Mitglied ist
	const plattform = istPlattform(user);
	const voll = plattform && (a.ki === 'nur' || a.ki === 'eine');
	const mitRecht = voll || (plattform && zeilen.some((z) => z.zurueck === 2 && z.user_id === user.id));
	const ganzerStand = a.person == null && a.ki == null && a.bis == null; // mit einem Ende ist es nur ein Zeitraum
	const grenzen = new Map();

	let ergebnis;
	const arbeit = db.transaction(() => {
		ergebnis = new Rueckbau({ user, zeilen, voll, ganzerStand, karte: a.karte, grenzen }).ausfuehren();
		if (nurProbe) throw new NurProbe();
		ergebnis.neu = db.prepare('SELECT MIN(id) AS von_id, MAX(id) AS bis_id, COUNT(*) AS anzahl FROM verlauf WHERE vorgang = ?').get(akteur().vorgang);
	});
	for (let versuch = 0; !ergebnis; versuch++) {
		try {
			mitAkteur({ user, ki: akteur()?.ki ?? null, zurueck: mitRecht ? 2 : 1 }, () => arbeit());
		} catch (e) {
			// Eine Karte würde zu voll: noch mal mit weniger Ideen (ab dem fünften Mal gar keine mehr)
			if (e instanceof KeinPlatz) {
				if (versuch >= 4) for (const k of grenzen.keys()) grenzen.set(k, 0);
			} else if (!(e instanceof NurProbe)) throw e;
		}
	}
	const leute = new Map();
	for (const z of zeilen) leute.set(`${z.user_id}|${z.ki ?? ''}`, z.ki ? `${z.user_name ?? 'Unbekannt'} (${z.ki})` : (z.user_name ?? 'Unbekannt'));
	return { ...ergebnis, leute: [...leute.values()], von_id, bis_id };
}
