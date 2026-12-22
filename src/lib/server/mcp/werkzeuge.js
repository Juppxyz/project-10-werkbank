// Die Werkzeuge, die eine verbundene KI benutzen kann.
//
// Regeln:
//   - Die KI darf nie mehr als die Person, der sie gehört: geändert wird nur über die gemeinsamen Funktionen in
//     aufgaben.js und karten.js, die die Rechte prüfen.
//   - Es gibt absichtlich kein Werkzeug zum Löschen.
//   - schreibt: true heißt, das Werkzeug ändert etwas. Dafür gelten die Mengen-Bremse (kiSpielraum) und die Erlaubnis
//     „schreiben“ der Verbindung. Beides prüft protokoll.js, bevor das Werkzeug läuft.
//   - Neues Werkzeug = neuer Eintrag in WERKZEUGE. Das Schema wird vor dem Aufruf geprüft (pruefen.js).
import { error, isHttpError } from '@sveltejs/kit';
import { db } from '../db.js';
import { canEditDepartment, canEditMap } from '../rechte.js';
import { STATUS, listUsers, aufgabeLaden, aufgabeAnlegen, aufgabeAusIdee, aufgabeAendern } from '../aufgaben.js';
import { ladeKarte, knotenDerKarte, ideenEinsetzen } from '../karten.js';
import { kiSpielraum } from '../ki.js';
import { MOD_STATUS, statusVon } from '../../mods.js';
import { listeZuIdeen, abschneiden, MAX_TEXT } from '../../ideenliste.js';
import { einpassen } from '../../einpassen.js';

const MAX_AUSGABE = 60_000; // Zeichen pro Antwort, damit die KI nicht an einer Riesen-Karte erstickt
const MAX_IDEEN = 50; // pro Aufruf
const MAX_AUFGABEN = 20;

const STATUS_NAME = { offen: 'offen', arbeit: 'in Arbeit', fertig: 'fertig' };
const einzeilig = (t) => String(t ?? '').split('\n').map((z) => z.trim()).filter(Boolean).join(' / ');
const kurz = (t, n) => (t.length > n ? abschneiden(t, n) + ' …' : t);
const klein = (t) => String(t).trim().toLocaleLowerCase('de');
const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/** Antwort aus Zeilen bauen und bei Überlänge mit einem Hinweis abschneiden. */
function ausgabe(zeilen, hinweis) {
	const teile = [];
	let laenge = 0;
	for (const z of zeilen) {
		laenge += z.length + 1;
		if (laenge > MAX_AUSGABE) {
			teile.push(`… (gekürzt) ${hinweis}`);
			break;
		}
		teile.push(z);
	}
	return teile.join('\n');
}

// ---------- Namen auflösen ----------
function findeAbteilung(name) {
	const alle = db.prepare('SELECT * FROM departments ORDER BY sort, name').all();
	const d = alle.find((x) => x.slug === klein(name)) ?? alle.find((x) => klein(x.name) === klein(name));
	if (!d) error(400, `Die Abteilung „${kurz(name, 40)}“ gibt es nicht. Es gibt: ${alle.map((x) => x.slug).join(', ')}.`);
	return d;
}

/** „ich“, „niemand“, ein Name oder „id:5“ (falls zwei gleich heißen) */
function findePerson(name, user) {
	const n = klein(name);
	if (n === 'niemand') return null;
	if (!n) error(400, '„zustaendig“ ist leer. Gib einen Namen an, „ich“ oder „niemand“, oder lass das Feld weg.');
	if (n === 'ich') return user.id;
	const alle = listUsers();
	const nummer = n.match(/^id:(\d+)$/)?.[1];
	const treffer = nummer ? alle.filter((u) => u.id === Number(nummer)) : alle.filter((u) => klein(u.name) === n);
	if (treffer.length > 1) {
		const wo = db.prepare('SELECT group_concat(d.name, \', \') AS namen FROM memberships m JOIN departments d ON d.id = m.department_id WHERE m.user_id = ? AND d.is_general = 0');
		const wer = treffer.map((u) => `id:${u.id} (${[u.id === user.id && 'du', wo.get(u.id).namen ?? 'in keiner Abteilung'].filter(Boolean).join(', ')})`);
		error(400, `„${kurz(name, 40)}“ gibt es mehrmals. Nimm die Nummer: ${wer.join(' oder ')}. Frag im Zweifel nach.`);
	}
	if (!treffer.length) error(400, `Im Team gibt es niemanden namens „${kurz(name, 40)}“. Es gibt: ${alle.map((u) => u.name).join(', ')}.`);
	return treffer[0].id;
}

/** Namen im Team (Nummer -> Name). Heißen zwei gleich, steht die Nummer dabei. */
function teamNamen() {
	const alle = listUsers();
	const anzahl = Map.groupBy(alle, (u) => klein(u.name));
	return new Map(alle.map((u) => [u.id, anzahl.get(klein(u.name)).length > 1 ? `${u.name} (id:${u.id})` : u.name]));
}

/**
 * Stand einer Aufgabe: ändert sich bei jeder Änderung. Damit die KI nichts überschreibt, was sie nicht gelesen hat.
 * Steht nichts (mehr) im Verlauf, zählt der Zeitpunkt der letzten Änderung.
 */
const standVon = (id) => db.prepare("SELECT COALESCE((SELECT MAX(id) FROM verlauf WHERE art = 'aufgabe' AND objekt_id = tasks.id), updated_at) AS s FROM tasks WHERE id = ?").get(id).s;

/** Aufgabe aus einer Idee anlegen. In der Fehlermeldung steht, um welche von mehreren es geht. */
function ausIdee(user, a, felder) {
	const bei = `Bei „${kurz(a.titel, 60)}“ (idee_id ${a.idee_id}):`;
	let f;
	try {
		f = aufgabeAusIdee(user, { ...felder, node_id: a.idee_id });
	} catch (e) {
		if (isHttpError(e)) error(e.status, `${bei} ${e.body.message} Es wurde nichts angelegt.`);
		throw e;
	}
	if (!f.schonDa && a.abteilung?.trim() && findeAbteilung(a.abteilung).slug !== f.slug)
		error(400, `${bei} Aus einer Idee entsteht die Aufgabe immer in der Abteilung der Karte (${f.slug}). Lass „abteilung“ weg und verschieb sie danach mit „aufgabe_aendern“. Es wurde nichts angelegt.`);
	return f;
}

function aufgabeZeile(t, namen = teamNamen(), mitStand = true) {
	return (
		`- [Aufgabe ${t.id}] ${einzeilig(t.title)} | Status: ${STATUS_NAME[t.status]} | Abteilung: ${t.dep_name} | zuständig: ${namen.get(t.assignee_id) ?? 'niemand'}` +
		`${t.map_title ? ` | aus Idee ${t.node_id} in „${einzeilig(t.map_title)}“` : ''}${mitStand ? ` | stand: ${standVon(t.id)}` : ''}`
	);
}

const AUFGABE_SQL = `SELECT t.*, d.name AS dep_name, d.slug AS dep_slug, m.title AS map_title
	FROM tasks t JOIN departments d ON d.id = t.department_id
	LEFT JOIN nodes n ON n.id = t.node_id LEFT JOIN maps m ON m.id = n.map_id`;

function aufgabeGanz(id, origin) {
	const t = db.prepare(`${AUFGABE_SQL} WHERE t.id = ?`).get(id);
	if (!t) error(404, `Aufgabe ${id} gibt es nicht (mehr).`);
	const namen = teamNamen();
	return [
		aufgabeZeile(t, namen),
		`angelegt von: ${namen.get(t.created_by) ?? 'unbekannt'}`,
		`Link: ${origin}/a/${t.dep_slug}/aufgaben?aufgabe=${t.id}`,
		'Beschreibung:',
		t.description || '(keine)'
	].join('\n');
}

const zahl = (beschreibung) => ({ type: 'integer', description: beschreibung });
const wort = (beschreibung, maxLength) => ({ type: 'string', description: beschreibung, maxLength });
const objekt = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false });
const auswahl = (werte, beschreibung) => ({ type: 'string', enum: werte, description: beschreibung });
const ABTEILUNG = wort('Kürzel oder Name der Abteilung, z. B. „allgemein“', 60);

export const WERKZEUGE = [
	{
		name: 'uebersicht',
		titel: 'Übersicht der Werkbank',
		beschreibung:
			'Zuerst aufrufen. Zeigt Abteilungen, alle Mindmaps mit ihrer Nummer (karte_id), die Leute im Team, wie viele Aufgaben offen sind und was du über diese Verbindung ändern darfst.',
		schema: objekt({}),
		lauf(_, { user, verbindung, darfSchreiben }) {
			const deps = db.prepare('SELECT * FROM departments ORDER BY sort, name').all();
			const karten = db
				.prepare('SELECT m.*, u.name AS owner_name, (SELECT COUNT(*) FROM nodes n WHERE n.map_id = m.id) AS anzahl FROM maps m LEFT JOIN users u ON u.id = m.owner_id ORDER BY m.title COLLATE NOCASE')
				.all();
			const zahlen = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS c FROM tasks GROUP BY status').all().map((z) => [z.status, z.c]));
			const s = kiSpielraum(user.id);
			const zeilen = [
				`Verbunden als ${user.name}. Diese Verbindung darf ${darfSchreiben ? 'lesen und schreiben (nicht löschen)' : verbindung.schreiben ? 'gerade nur lesen, weil Schreiben über KIs für alle ausgeschaltet ist' : 'nur lesen'}.`,
				...(darfSchreiben ? [`Bremse: höchstens ${s.pro_stunde} Änderungen pro Stunde und ${s.pro_tag} pro Tag. Gerade noch frei: ${s.frei}.`] : []),
				'',
				'Abteilungen und ihre Mindmaps:'
			];
			for (const d of deps) {
				zeilen.push(`- ${d.name} (Kürzel: ${d.slug}), ${canEditDepartment(user, d) ? 'du kannst mitarbeiten' : 'du kannst nur lesen'}${d.description ? `: ${einzeilig(d.description)}` : ''}`);
				for (const k of karten.filter((x) => x.department_id === d.id))
					zeilen.push(`  - karte_id ${k.id}: „${einzeilig(k.title)}“, ${k.owner_id ? `persönlich von ${k.owner_name}` : 'gemeinsam'}, ${mehrzahl(k.anzahl, 'Idee', 'Ideen')}, ${canEditMap(user, k, d) ? 'änderbar' : 'nur lesen'}`);
			}
			zeilen.push('', `Team: ${[...teamNamen()].map(([id, name]) => (id === user.id ? `${name} (du)` : name)).join(', ')}`);
			zeilen.push(`Aufgaben: ${STATUS.map((x) => `${zahlen[x] ?? 0} ${STATUS_NAME[x]}`).join(', ')}`);
			return ausgabe(zeilen, 'Es gibt sehr viele Karten.');
		}
	},
	{
		name: 'mindmap_lesen',
		titel: 'Mindmap lesen',
		beschreibung:
			'Liest eine Mindmap als eingerückte Liste. Vor jeder Idee steht ihre Nummer (idee_id) in eckigen Klammern. Mit ab_idee_id nur einen Ast lesen. Von sehr großen Karten kommen erst nur die oberen Ebenen.',
		schema: objekt({ karte_id: zahl('Nummer der Karte aus „uebersicht“'), ab_idee_id: zahl('Nur diese Idee und alles darunter') }, ['karte_id']),
		lauf({ karte_id, ab_idee_id }) {
			const { map, department } = ladeKarte(karte_id);
			const knoten = knotenDerKarte(map.id);
			const kinder = new Map();
			for (const n of knoten) (kinder.get(n.parent_id) ?? kinder.set(n.parent_id, []).get(n.parent_id)).push(n);
			const start = ab_idee_id != null ? knoten.filter((n) => n.id === ab_idee_id) : (kinder.get(null) ?? []);
			if (!start.length) error(404, 'Diese Idee gibt es auf der Karte nicht (mehr).');
			const kopf = `Mindmap „${einzeilig(map.title)}“ (karte_id ${map.id}, Abteilung ${department.name}):`;
			const liste = []; // { tiefe, zeile, darunter: wie viele Ideen im Ast darunter liegen }
			const ablaufen = (n, tiefe) => {
				const auf = n.task_id ? ` (Aufgabe ${n.task_id}, ${STATUS_NAME[n.task_status]})` : '';
				const z = { tiefe, zeile: `${'  '.repeat(tiefe)}- [${n.id}] ${n.icon ? n.icon + ' ' : ''}${einzeilig(n.text)}${auf}`, darunter: 0 };
				liste.push(z);
				for (const k of (kinder.get(n.id) ?? []).sort((a, b) => a.y - b.y || a.x - b.x)) z.darunter += 1 + ablaufen(k, tiefe + 1);
				return z.darunter;
			};
			for (const n of start) ablaufen(n, 0);

			// Zu groß für eine Antwort? Dann nur so viele Ebenen, wie hineinpassen, und dazuschreiben, wo noch etwas kommt
			const proEbene = [];
			for (const z of liste) proEbene[z.tiefe] = (proEbene[z.tiefe] ?? 0) + z.zeile.length + 25;
			let ebenen = 0;
			for (let summe = 0; ebenen < proEbene.length && summe + proEbene[ebenen] <= MAX_AUSGABE; ebenen++) summe += proEbene[ebenen];
			if (ebenen >= proEbene.length) return [kopf, ...liste.map((z) => z.zeile)].join('\n');
			ebenen = Math.max(ebenen, 2);
			return ausgabe(
				[
					kopf,
					`Die Karte ist zu groß für eine Antwort: hier nur die obersten ${ebenen} Ebenen. Lies den Rest Ast für Ast mit ab_idee_id.`,
					...liste.filter((z) => z.tiefe < ebenen).map((z) => (z.tiefe === ebenen - 1 && z.darunter ? `${z.zeile} … (+${z.darunter} darunter)` : z.zeile))
				],
				'Zu viele Ideen auf dieser Ebene.'
			);
		}
	},
	{
		name: 'aufgaben_lesen',
		titel: 'Aufgaben lesen',
		beschreibung:
			'Listet Aufgaben auf, ohne weitere Angaben alle unerledigten. Mit aufgabe_id kommt eine einzelne Aufgabe mit ganzer Beschreibung. Der „stand“ wird für „aufgabe_aendern“ gebraucht. Fehlt er in der Liste, ist die Beschreibung dort gekürzt: dann erst die Aufgabe einzeln lesen.',
		schema: objekt({
			aufgabe_id: zahl('Nur diese eine Aufgabe, dafür vollständig'),
			abteilung: ABTEILUNG,
			status: auswahl(['unerledigt', 'offen', 'arbeit', 'fertig', 'alle'], 'Vorgabe: unerledigt (offen und in Arbeit)'),
			zustaendig: wort('Name der Person, „ich“ oder „niemand“', 60),
			suche: wort('Nur Aufgaben, in deren Titel oder Beschreibung das vorkommt', 100)
		}),
		lauf(e, { user, origin }) {
			if (e.aufgabe_id != null) return aufgabeGanz(e.aufgabe_id, origin);
			const wo = [], werte = [];
			if (e.abteilung) { wo.push('t.department_id = ?'); werte.push(findeAbteilung(e.abteilung).id); }
			const status = e.status ?? 'unerledigt';
			if (status === 'unerledigt') wo.push("t.status != 'fertig'");
			else if (status !== 'alle') { wo.push('t.status = ?'); werte.push(status); }
			if (e.zustaendig?.trim()) {
				const wer = findePerson(e.zustaendig, user);
				if (wer == null) wo.push('t.assignee_id IS NULL');
				else { wo.push('t.assignee_id = ?'); werte.push(wer); }
			}
			const suche = klein(e.suche ?? '');
			const liste = db
				.prepare(`${AUFGABE_SQL} ${wo.length ? 'WHERE ' + wo.join(' AND ') : ''} ORDER BY t.updated_at DESC, t.id DESC LIMIT 5000`)
				.all(...werte)
				.filter((t) => !suche || klein(t.title).includes(suche) || klein(t.description).includes(suche));
			if (!liste.length) return 'Keine passenden Aufgaben.';
			const zeilen = [`${mehrzahl(liste.length, 'Aufgabe', 'Aufgaben')}${liste.length > 200 ? ', hier die ersten 200' : ''} (zuletzt geänderte zuerst):`];
			const namen = teamNamen();
			for (const t of liste.slice(0, 200)) {
				// Ohne „stand“ kann die KI eine Beschreibung, die sie nicht ganz gesehen hat, auch nicht ersetzen
				const ganz = t.description.length <= 200 && !t.description.includes('\n');
				zeilen.push(aufgabeZeile(t, namen, ganz));
				if (t.description) zeilen.push(`  ${ganz ? t.description : `${kurz(einzeilig(abschneiden(t.description, 1000)), 200)} (gekürzt, ganz lesen mit aufgabe_id ${t.id})`}`);
			}
			return ausgabe(zeilen, 'Grenze die Suche ein (Abteilung, Status, zuständig).');
		}
	},
	{
		name: 'mods_lesen',
		titel: 'Mod-Liste lesen',
		beschreibung: 'Listet die Mods des Modpacks mit Version, Status, Kategorien, Links und Notiz.',
		schema: objekt({
			suche: wort('Nur Mods, in deren Name, Notiz oder Kategorie das vorkommt', 100),
			status: auswahl(MOD_STATUS.map((s) => s.id), MOD_STATUS.map((s) => `${s.id} = ${s.name}`).join(', '))
		}),
		lauf(e) {
			const kategorien = new Map();
			for (const l of db.prepare('SELECT l.mod_id, t.name FROM mod_tag_links l JOIN mod_tags t ON t.id = l.tag_id ORDER BY t.name COLLATE NOCASE').all())
				(kategorien.get(l.mod_id) ?? kategorien.set(l.mod_id, []).get(l.mod_id)).push(l.name);
			const suche = klein(e.suche ?? '');
			const mods = db
				.prepare('SELECT m.*, d.name AS dep_name, o.name AS owner_name FROM mods m LEFT JOIN departments d ON d.id = m.department_id LEFT JOIN users o ON o.id = m.owner_id ORDER BY m.name COLLATE NOCASE')
				.all()
				.filter((m) => !e.status || m.status === e.status)
				.filter((m) => !suche || [m.name, m.notiz, ...(kategorien.get(m.id) ?? [])].some((t) => klein(t).includes(suche)));
			if (!mods.length) return 'Keine passenden Mods.';
			const zeilen = [`${mehrzahl(mods.length, 'Mod', 'Mods')}:`];
			for (const m of mods) {
				const teile = [`Status: ${statusVon(m.status).name}`];
				if (m.dep_name) teile.push(`Abteilung: ${m.dep_name}`);
				if (m.owner_name) teile.push(`zuständig: ${m.owner_name}`);
				if (kategorien.has(m.id)) teile.push(`Kategorien: ${kategorien.get(m.id).join(', ')}`);
				if (m.url) teile.push(m.url);
				if (m.repo_url) teile.push(`Quellcode: ${m.repo_url}`);
				zeilen.push(`- ${einzeilig(m.name)}${m.version ? ` (${einzeilig(m.version)})` : ''} | ${teile.join(' | ')}`);
				if (m.notiz) zeilen.push(`  ${kurz(einzeilig(m.notiz), 300)}`);
			}
			return ausgabe(zeilen, 'Grenze die Liste mit „suche“ oder „status“ ein.');
		}
	},
	{
		name: 'notizen_lesen',
		titel: 'Notizen lesen',
		beschreibung: 'Ohne seite_id: Liste aller Notiz-Seiten (optional nur einer Abteilung). Mit seite_id: der ganze Text dieser Seite.',
		schema: objekt({ seite_id: zahl('Diese Seite ganz lesen'), abteilung: ABTEILUNG }),
		lauf(e, { origin }) {
			if (e.seite_id != null) {
				const p = db.prepare('SELECT p.*, d.name AS dep_name, d.slug, u.name AS wer FROM pages p JOIN departments d ON d.id = p.department_id LEFT JOIN users u ON u.id = p.updated_by WHERE p.id = ?').get(e.seite_id);
				if (!p) error(404, 'Diese Seite gibt es nicht (mehr).');
				return `Notiz „${einzeilig(p.title)}“ (Abteilung ${p.dep_name}, zuletzt geändert von ${p.wer ?? 'unbekannt'}, ${origin}/a/${p.slug}/notizen/${p.id}):\n\n${p.body || '(leer)'}`;
			}
			const d = e.abteilung ? findeAbteilung(e.abteilung) : null;
			const seiten = db.prepare('SELECT p.id, p.title, length(p.body) AS laenge, d.name AS dep_name FROM pages p JOIN departments d ON d.id = p.department_id WHERE ? IS NULL OR p.department_id = ? ORDER BY d.sort, d.name, p.title COLLATE NOCASE').all(d?.id ?? null, d?.id ?? null);
			if (!seiten.length) return 'Keine Notizen.';
			return ausgabe(['Notiz-Seiten:', ...seiten.map((p) => `- [seite_id ${p.id}] ${einzeilig(p.title)} | Abteilung: ${p.dep_name} | ${p.laenge} Zeichen`)], 'Grenze die Liste mit „abteilung“ ein.');
		}
	},
	{
		name: 'aufgaben_anlegen',
		titel: 'Aufgaben anlegen',
		beschreibung: `Legt eine oder mehrere Aufgaben an (höchstens ${MAX_AUFGABEN} auf einmal, alle oder keine). Mit idee_id entsteht die Aufgabe aus einer Mindmap-Idee und bleibt mit ihr verknüpft. Vorher mit „aufgaben_lesen“ schauen, ob es sie schon gibt.`,
		schreibt: true,
		schema: objekt(
			{
				aufgaben: {
					type: 'array',
					minItems: 1,
					maxItems: MAX_AUFGABEN,
					description: 'Die neuen Aufgaben',
					items: objekt(
						{
							titel: wort('Kurz und klar', 200),
							beschreibung: wort('Einfacher Text', 5000),
							abteilung: { ...ABTEILUNG, description: 'Kürzel oder Name der Abteilung. Pflicht, außer bei idee_id (dann gilt die Abteilung der Karte)' },
							status: auswahl(STATUS, 'Vorgabe: offen'),
							zustaendig: wort('Name der Person, „ich“ oder „niemand“ (Vorgabe)', 60),
							idee_id: zahl('Aus dieser Mindmap-Idee')
						},
						['titel']
					)
				}
			},
			['aufgaben']
		),
		menge: (e) => e.aufgaben.length,
		lauf(e, { user, origin }) {
			const fertig = db.transaction(() =>
				e.aufgaben.map((a) => {
					if (!a.titel.trim()) error(400, 'Eine Aufgabe hat keinen Titel.');
					const felder = { title: a.titel, description: a.beschreibung ?? '', status: a.status ?? 'offen', assignee_id: a.zustaendig?.trim() ? findePerson(a.zustaendig, user) : null };
					if (a.idee_id != null) return ausIdee(user, a, felder);
					if (!a.abteilung) error(400, `Bei „${kurz(a.titel, 60)}“ fehlt die Abteilung.`);
					return aufgabeAnlegen(user, { ...felder, department_id: findeAbteilung(a.abteilung).id });
				})
			)();
			return fertig
				.map((f, i) => (f.schonDa ? `- Aus Idee ${e.aufgaben[i].idee_id} gibt es schon Aufgabe ${f.id}, nichts angelegt.` : `- Aufgabe ${f.id} angelegt: ${einzeilig(e.aufgaben[i].titel)}`) + ` ${origin}/a/${f.slug}/aufgaben?aufgabe=${f.id}`)
				.join('\n');
		}
	},
	{
		name: 'aufgabe_aendern',
		titel: 'Aufgabe ändern',
		beschreibung: 'Ändert eine Aufgabe. Nur die Felder angeben, die sich ändern sollen. Vorher mit „aufgaben_lesen“ lesen und deren „stand“ mitgeben, damit nichts überschrieben wird, was inzwischen jemand anderes geändert hat.',
		schreibt: true,
		aendert: true,
		schema: objekt(
			{
				aufgabe_id: zahl('Nummer der Aufgabe'),
				stand: zahl('Der „stand“ aus „aufgaben_lesen“. Steht er nicht in der Liste, die Aufgabe erst mit aufgabe_id lesen'),
				titel: wort('Neuer Titel', 200),
				beschreibung: wort('Neue Beschreibung (ersetzt die alte ganz)', 5000),
				status: auswahl(STATUS, 'offen, arbeit (in Arbeit) oder fertig'),
				zustaendig: wort('Name der Person, „ich“ oder „niemand“', 60),
				abteilung: { ...ABTEILUNG, description: 'In diese Abteilung verschieben' }
			},
			['aufgabe_id', 'stand']
		),
		menge: () => 1,
		lauf(e, { user, origin }) {
			const t = aufgabeLaden(e.aufgabe_id);
			if (e.stand !== standVon(t.id)) error(409, `Aufgabe ${t.id} hat sich geändert, seit du sie gelesen hast (oder der „stand“ stimmt nicht). Lies sie mit „aufgaben_lesen“ neu und schau, ob deine Änderung noch passt.`);
			const felder = {};
			if (e.titel != null) {
				if (!e.titel.trim()) error(400, 'Der Titel darf nicht leer sein.');
				felder.title = e.titel;
			}
			if (e.beschreibung != null) felder.description = e.beschreibung;
			if (e.status != null) felder.status = e.status;
			if (e.zustaendig != null) felder.assignee_id = findePerson(e.zustaendig, user);
			if (e.abteilung != null) felder.department_id = findeAbteilung(e.abteilung).id;
			if (!Object.keys(felder).length) error(400, 'Nichts zu ändern: Gib mindestens ein Feld an.');
			aufgabeAendern(user, t.id, felder);
			return `Geändert. So sieht sie jetzt aus:\n${aufgabeGanz(t.id, origin)}`;
		}
	},
	{
		name: 'ideen_einfuegen',
		titel: 'Ideen in eine Mindmap einfügen',
		beschreibung: `Fügt neue Ideen in eine Mindmap ein (höchstens ${MAX_IDEEN} auf einmal). „liste“: eine Idee pro Zeile, Unterideen mit zwei Leerzeichen einrücken. Bestehende Ideen bleiben unverändert. Kurze Texte (ein paar Wörter) lesen sich auf der Karte am besten, höchstens ${MAX_TEXT} Zeichen pro Idee.`,
		schreibt: true,
		schema: objekt(
			{
				karte_id: zahl('Nummer der Karte aus „uebersicht“'),
				unter_idee_id: zahl('An diese Idee anhängen (Nummer aus „mindmap_lesen“). Ohne Angabe: an die Mitte'),
				liste: wort('Zum Beispiel:\n- Drachen\n  - Eisdrache\n  - Feuerdrache\n- Golems', 20_000)
			},
			['karte_id', 'liste']
		),
		menge: (e) => listeZuIdeen(e.liste, MAX_IDEEN + 1).length,
		lauf(e, { user, origin }) {
			const { map, department } = ladeKarte(e.karte_id);
			if (!canEditMap(user, map, department)) error(403, 'Diese Karte darf die Person nicht bearbeiten.');
			const neu = listeZuIdeen(e.liste, MAX_IDEEN + 1);
			if (!neu.length) error(400, 'Die Liste ist leer.');
			if (neu.length > MAX_IDEEN) error(400, `Höchstens ${MAX_IDEEN} Ideen auf einmal. Fass sie zusammen oder teil sie auf.`);
			const lang = neu.find((k) => k.zuLang);
			if (lang) error(400, `Eine Idee darf höchstens ${MAX_TEXT} Zeichen haben. Zu lang ist: „${kurz(lang.text, 60)}“. Es wurde nichts eingefügt.`);
			const knoten = knotenDerKarte(map.id);
			const parent = e.unter_idee_id != null ? knoten.find((n) => n.id === e.unter_idee_id) : knoten.find((n) => n.parent_id == null);
			if (!parent) error(404, 'Die Idee, an die angehängt werden soll, gibt es auf dieser Karte nicht (mehr).');
			// Farbe und Form wie beim Anlegen von Hand: an der Mitte neutral, sonst wie die Idee darüber
			const look = parent.parent_id == null ? { color: '#ffffff', shape: 'rund' } : { color: parent.color, shape: parent.shape };
			const ids = ideenEinsetzen(user, map, parent, einpassen({ knoten, parent, neu: neu.map((k) => ({ ...k, ...look })) }));
			db.prepare('UPDATE maps SET updated_at = unixepoch() WHERE id = ?').run(map.id);
			return ausgabe(
				[
					`${mehrzahl(neu.length, 'Idee', 'Ideen')} in „${einzeilig(map.title)}“ eingefügt, unter „${kurz(einzeilig(parent.text), 60)}“ [${parent.id}]:`,
					...neu.map((k) => `- [${ids.get(k.key)}] ${einzeilig(k.text)}`),
					`${origin}/a/${department.slug}/karte/${map.id}?idee=${ids.get(neu[0].key)}`
				],
				''
			);
		}
	}
];

export const werkzeug = (name) => WERKZEUGE.find((w) => w.name === name);
