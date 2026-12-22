// Das Rechnen hinter „Zurücknehmen“ (aufgerufen von verlauf.js, immer in einer Transaktion).
//
// Für jedes Feld (Text, Farbe, Status …) wird aus dem Verlauf nachgezeichnet, welche Änderungen daran noch gelten.
// Kommt die letzte davon aus der Auswahl, geht das Feld auf den Wert davor zurück. Sonst hat danach noch jemand
// daran gearbeitet, dann bleibt es. „Gibt es das Stück?“ wird genauso behandelt wie ein Feld.
import { db } from './db.js';
import { akteur } from './akteur.js';
import { ARTEN } from './mitschrift.js';
import { canEditDepartment, canEditMap, canDeleteMap, canDeleteTask } from './rechte.js';
import { eintragen } from './chronik.js';
import { MAX_KNOTEN, MAX_TIEFE } from './karten.js';

/** Was mit einem einzelnen Wert passiert ist. */
class Spur {
	oben = null; // letzte Änderung, die noch gilt: { unter, vor, nach, drin, id, vorgang }. unter = die Änderung davor
	wert = undefined; // Wert an dieser Stelle im Verlauf (undefined = noch nicht bekannt)
	davor = new Map(); // Eintrag -> { oben, wert } unmittelbar davor
	frueher = new Map(); // Wert -> welche Änderungen galten, als er zuletzt dastand

	/** Hier stand dieser Wert, ohne dass es eine Änderung dazu gibt (z. B. ganz am Anfang). */
	stand(wert) {
		if (wert === this.wert) return;
		this.wert = wert;
		this.frueher.set(wert, this.oben);
	}
	aendern(vor, nach, drin, e, feld) {
		this.stand(vor);
		this.davor.set(e.id, { oben: this.oben, wert: vor });
		if (vor === nach) return;
		// Etwas außerhalb der Auswahl wurde zurückgenommen: dann gelten wieder genau die Änderungen von damals
		if (e.zurueck && !drin) this.oben = this.damals(nach, e.gilt && JSON.parse(e.gilt)[feld]);
		else this.oben = { unter: this.oben, vor, nach, drin, id: e.id, vorgang: e.vorgang };
		this.wert = nach;
		this.frueher.set(nach, this.oben);
	}
	/**
	 * Welche Änderungen galten, als dieser Wert dastand? eintrag: „gilt“ aus dem Verlauf, also der Stand vor diesem Eintrag
	 * (nicht mehr da oder nicht gelesen = noch älter). Ohne diese Angabe zählt, wann der Wert zuletzt dastand.
	 */
	damals(wert, eintrag) {
		const d = this.davor.get(eintrag);
		if (eintrag && (!d || d.wert === wert)) return d?.oben ?? null;
		return this.frueher.get(wert) ?? null;
	}
	/** Die älteste Änderung aus der Auswahl, nach der nichts anderes mehr kam. */
	anfang(oben = this.oben) {
		if (!oben?.drin) return null;
		while (oben.unter?.drin) oben = oben.unter;
		return oben;
	}
	/** Kam nach diesem Eintrag noch etwas von außerhalb der Auswahl? */
	fremdNach(id) {
		for (let a = this.oben; a && a.id > id; a = a.unter) if (!a.drin) return true;
		return false;
	}
	/** Etwas aus der Auswahl steckt darunter, würde etwas ändern, ist aber schon überholt. */
	ueberholt(jetzt) {
		let a = this.oben;
		if (!a || a.drin) return false;
		while (a && !a.drin) a = a.unter;
		const vor = this.anfang(a)?.vor;
		return vor !== undefined && vor !== jetzt;
	}
}

/** Zu viele Ideen auf einer Karte: noch mal von vorn, mit weniger Platz (grenzen ist dann angepasst). */
export class KeinPlatz extends Error {}

const nurAnsicht = new Set(['x', 'y', 'collapsed', 'node_id']); // zählt nicht als „daran gearbeitet“

export class Rueckbau {
	/**
	 * zeilen: die ausgewählten Einträge. voll: darf alles außer persönlichen Karten (Plattform-Betreuung bei KI-Änderungen).
	 * ganzerStand: es geht nicht um einzelne Leute, sondern um einen ganzen Stand (z. B. „Karte wie gestern Abend“).
	 * grenzen: Karte -> so viele Ideen dürfen höchstens zurückkommen (füllt sich, wenn eine Karte zu voll würde).
	 */
	constructor({ user, zeilen, voll, ganzerStand, karte, grenzen }) {
		Object.assign(this, { user, voll, ganzerStand, karteAllein: karte, grenzen });
		this.drin = new Set(zeilen.map((z) => z.id));
		this.vorgaenge = new Set(zeilen.map((z) => z.vorgang));
		this.objekte = { karte: new Map(), idee: new Map(), aufgabe: new Map() }; // art -> Nummer -> { ab: erster Eintrag, voll }
		for (const z of zeilen) {
			if (!this.objekte[z.art].has(z.objekt_id)) this.objekte[z.art].set(z.objekt_id, { ab: z.id, voll });
			// Eigenes Zurücknehmen mit Plattform-Recht lässt sich mit demselben Recht wieder aufheben
			if (z.zurueck === 2 && z.user_id === user.id) this.objekte[z.art].get(z.objekt_id).voll = true;
		}
		this.zaehler = {
			ideen: { zurueck: 0, geaendert: 0, weg: 0 },
			aufgaben: { zurueck: 0, geaendert: 0, weg: 0 },
			karten: { zurueck: 0, weg: 0 },
			bleibt: { andere: 0, rechte: 0, passtNicht: 0, platz: 0 }
		};
		this.namen = { weg: [], zurueck: [] };
		this.proKarte = new Map(); // Karte -> wie viele Ideen sich dort ändern
		this.geholt = new Map(); // Karte -> wie viele Ideen dorthin zurückkommen
		this.wer = [...new Set(zeilen.map((z) => (z.ki ? `${z.user_name} (${z.ki})` : z.user_name)))];
		this.kartenRecht = new Map();
		this.lesen = db.prepare('SELECT * FROM verlauf WHERE art = ? AND objekt_id = ? AND id >= ? ORDER BY id');
	}

	ausfuehren() {
		const start = db.prepare('SELECT MAX(id) AS id FROM verlauf').get().id;
		const karten = this.plaene('karte');
		const ideen = this.plaene('idee');
		const aufgaben = this.plaene('aufgabe');
		const mit = (plaene, ziel) => plaene.filter((p) => p.ziel === ziel);

		for (const p of mit(karten, 'zurueck')) this.karteZurueck(p, ideen);
		// Aufgaben erst löschen, damit ihre Ideen für andere Aufgaben frei sind
		for (const p of mit(aufgaben, 'weg')) this.aufgabeWeg(p);
		this.ideenSetzen(ideen);
		for (const p of mit(aufgaben, 'zurueck')) this.aufgabeZurueck(p);
		for (const p of mit(aufgaben, 'aendern')) this.aufgabeAendern(p);
		this.verknuepfungenZurueck(ideen);
		this.kartenWeg(mit(karten, 'weg'), ideen);
		this.ideenWeg(mit(ideen, 'weg'));
		this.platzPruefen();
		for (const p of [...ideen, ...aufgaben]) if (p.ueberholt) this.zaehler.bleibt.andere++;
		// Dazuschreiben, welcher Stand jetzt wieder gilt. Über den Wert allein lässt sich das später nicht sagen (offen, fertig, offen …)
		const gilt = db.prepare('UPDATE verlauf SET gilt = ? WHERE art = ? AND objekt_id = ? AND id > ?');
		for (const [art, plaene] of Object.entries({ karte: karten, idee: ideen, aufgabe: aufgaben }))
			for (const p of plaene) if (p.ziel) gilt.run(p.gilt, art, p.id, start);
		this.chronikSchreiben();
		return { ...this.zaehler, namen: this.namen };
	}

	// ----- Ausrechnen, was zu tun ist -----
	plaene(art) {
		const jetzt = db.prepare(`SELECT * FROM ${ARTEN[art].tabelle} WHERE id = ?`);
		return [...this.objekte[art]].map(([id, o]) => ({ ...this.plan(ARTEN[art].felder, jetzt.get(id) ?? null, this.eintraege(art, id, o.ab)), id, voll: o.voll }));
	}

	eintraege(art, id, ab = 0) { return this.lesen.all(art, id, ab); }

	/** ziel: 'zurueck' (kommt wieder), 'weg' (verschwindet), 'aendern' (neu = Felder mit altem Wert) oder null. */
	plan(felder, jetzt, eintraege) {
		const gibt = new Spur(); // gibt es das Stück?
		const spuren = new Map(felder.map((f) => [f, new Spur()]));
		let basis = null; // alle Werte beim letzten Löschen
		for (const e of eintraege) {
			const drin = this.drin.has(e.id);
			const vorher = e.vorher ? JSON.parse(e.vorher) : {};
			const nachher = e.nachher ? JSON.parse(e.nachher) : {};
			if (e.aktion === 'geaendert') {
				for (const f in nachher) {
					// Vor dem Löschen wird jede Idee erst von ihrer Oberidee gelöst (detachNodes). Das ist kein Umhängen:
					// gemerkt bleibt, wo sie wirklich hing. Nur die Mitte einer Karte hat keine Oberidee.
					if (f === 'parent_id' && nachher[f] === null) spuren.get(f).stand(vorher[f]);
					else spuren.get(f)?.aendern(vorher[f], nachher[f], drin, e, f);
				}
			} else if (e.aktion === 'geloescht') {
				gibt.aendern(true, false, drin, e, 'gibt');
				basis = vorher;
				for (const f of felder) {
					const s = spuren.get(f);
					if (f === 'parent_id' && vorher[f] === null && s.wert != null) basis[f] = s.wert;
					else s.stand(vorher[f]);
				}
			} else {
				gibt.aendern(false, true, drin, e, 'gibt');
				for (const f of felder) spuren.get(f).aendern(spuren.get(f).wert, nachher[f], drin, e, f);
			}
		}

		const p = { jetzt, ziel: null, alt: {}, andere: false, ueberholt: false };
		for (const [f, s] of spuren) {
			const vor = s.anfang()?.vor;
			if (vor !== undefined) p.alt[f] = vor;
		}
		const anfang = gibt.anfang();
		p.gilt = JSON.stringify(Object.fromEntries([...spuren, ['gibt', gibt]].map(([f, s]) => [f, s.anfang()?.id])));
		const soll = anfang ? anfang.vor : !!jetzt;
		if (!jetzt && soll) {
			p.ziel = 'zurueck';
			p.werte = { ...basis, ...p.alt };
			p.geloeschtIn = anfang.vorgang;
		} else if (jetzt && !soll) {
			p.ziel = 'weg';
			p.andere = [...spuren].some(([f, s]) => !nurAnsicht.has(f) && s.fremdNach(anfang.id));
		} else if (jetzt) {
			p.neu = Object.fromEntries(Object.entries(p.alt).filter(([f, w]) => w !== jetzt[f]));
			if (Object.keys(p.neu).length) p.ziel = 'aendern';
			p.ueberholt = [...spuren].some(([f, s]) => f !== 'collapsed' && f !== 'node_id' && s.ueberholt(jetzt[f]));
		}
		return p;
	}

	// ----- Rechte und Verweise -----
	abteilung(id) { return db.prepare('SELECT * FROM departments WHERE id = ?').get(id); }
	person(id) { return id != null && db.prepare('SELECT 1 FROM users WHERE id = ?').get(id) ? id : null; }

	/** true, false oder null (die Karte gibt es nicht) */
	darfKarte(mapId, voll) {
		if (!this.kartenRecht.has(mapId)) {
			const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
			// Persönliche Karten gehören nur dem Besitzer, da hilft auch kein Admin-Recht
			this.kartenRecht.set(mapId, map ? { darf: canEditMap(this.user, map, this.abteilung(map.department_id)), gemeinsam: !map.owner_id } : null);
		}
		const r = this.kartenRecht.get(mapId);
		return r && (r.darf || (voll && r.gemeinsam));
	}

	/** Prüft das Recht und zählt mit, wenn etwas deshalb stehen bleibt. */
	erlaubt(recht) {
		if (recht) return true;
		this.zaehler.bleibt[recht == null ? 'passtNicht' : 'rechte']++;
		return false;
	}

	merken(mapId) { this.proKarte.set(mapId, (this.proKarte.get(mapId) ?? 0) + 1); }
	name(liste, text) { if (text && liste.length < 5) liste.push(String(text)); }

	// ----- Karten -----
	karteZurueck(p, ideenPlaene) {
		const w = p.werte;
		const d = this.abteilung(w.department_id);
		// Ohne ihre Mitte (die Idee ohne Oberidee) wäre die Karte kaputt
		const mitte = ideenPlaene.some((i) => i.ziel === 'zurueck' && i.werte.map_id === p.id && i.werte.parent_id == null);
		if (!d || !mitte) return this.erlaubt(null);
		w.owner_id = this.person(w.owner_id);
		w.created_by = this.person(w.created_by);
		if (!this.erlaubt(canDeleteMap(this.user, w, d) || canEditMap(this.user, w, d) || (p.voll && !w.owner_id))) return;
		db.prepare('INSERT INTO maps (id, department_id, title, owner_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(p.id, d.id, w.title, w.owner_id, w.created_by, w.created_at);
		// Wer die Karte zurückholen darf, darf auch ihre Ideen zurückholen (auch der Admin bei einer persönlichen)
		this.kartenRecht.set(p.id, { darf: true });
		this.zaehler.karten.zurueck++;
		this.name(this.namen.zurueck, w.title);
	}

	/** Eine Karte verschwindet nur, wenn auch alles darauf verschwinden kann. Sonst bleibt sie mit dem, was andere gemacht haben. */
	kartenWeg(plaene, ideenPlaene) {
		if (!plaene.length) return;
		const planVon = new Map(ideenPlaene.map((p) => [p.id, p]));
		const { geht } = this.wegbar(ideenPlaene, { rechte: false });
		for (const p of plaene) {
			const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(p.id);
			if (!map) continue;
			const ideen = db.prepare('SELECT id, parent_id FROM nodes WHERE map_id = ?').all(p.id);
			const mitteGeht = (m) => m?.ziel === 'weg' && !m.andere && !this.fremdeAufgabe(m.id);
			if (p.andere || !ideen.every((n) => (n.parent_id == null ? mitteGeht(planVon.get(n.id)) : geht(n.id)))) {
				this.zaehler.bleibt.andere++;
				continue;
			}
			if (!this.erlaubt(canDeleteMap(this.user, map, this.abteilung(map.department_id)) || (p.voll && !map.owner_id))) continue;
			db.prepare('UPDATE nodes SET parent_id = NULL WHERE map_id = ?').run(p.id);
			db.prepare('DELETE FROM maps WHERE id = ?').run(p.id);
			this.proKarte.delete(p.id);
			this.zaehler.karten.weg++;
			this.zaehler.ideen.weg += ideen.length;
			this.name(this.namen.weg, map.title);
		}
	}

	// ----- Ideen -----
	/** Ideen zurückholen und alte Werte setzen. Pro Karte wird erst ausgerechnet, wo am Ende alles hängt. */
	ideenSetzen(plaene) {
		const proKarte = new Map();
		for (const p of plaene) {
			if (p.ziel !== 'zurueck' && p.ziel !== 'aendern') continue;
			const mapId = (p.werte ?? p.jetzt).map_id;
			if (!this.erlaubt(this.darfKarte(mapId, p.voll))) continue;
			if (!proKarte.has(mapId)) proKarte.set(mapId, []);
			proKarte.get(mapId).push(p);
		}
		for (const [mapId, liste] of proKarte) this.ideenDerKarte(mapId, liste);
	}

	ideenDerKarte(mapId, liste) {
		const vorhanden = db.prepare('SELECT id, parent_id FROM nodes WHERE map_id = ? ORDER BY id').all(mapId);
		const baum = new Map(vorhanden.map((n) => [n.id, n.parent_id])); // Idee -> Oberidee, so wie es am Ende aussieht
		let neue = liste.filter((p) => p.ziel === 'zurueck');
		const geaendert = liste.filter((p) => p.ziel === 'aendern');

		// Kommt die ganze Karte zurück, dann zuerst ihre Mitte (die einzige Idee ohne Oberidee)
		const mitte = vorhanden.find((n) => n.parent_id == null)?.id ?? neue.find((p) => p.werte.parent_id == null)?.id;
		if (mitte == null) {
			this.zaehler.bleibt.passtNicht += neue.length;
			return;
		}
		// Oberideen vor ihren Unterideen, und nur so viele, wie auf die Karte passen
		const neu = new Map(neue.map((p) => [p.id, p]));
		const reihenfolge = new Set(neu.has(mitte) ? [mitte] : []);
		const einreihen = (p) => {
			const weg = [];
			for (let q = p; q && !reihenfolge.has(q.id) && !weg.includes(q); q = neu.get(q.werte.parent_id)) weg.push(q);
			for (const q of weg.reverse()) reihenfolge.add(q.id);
		};
		neue.forEach(einreihen);
		const grenze = this.grenzen.get(mapId) ?? Infinity;
		neue = [...reihenfolge].slice(0, grenze).map((id) => neu.get(id));
		this.geholt.set(mapId, neue.length);
		this.zaehler.bleibt.platz += reihenfolge.size - neue.length;

		const ersatz = new Map(); // Idee -> Platz, falls sie nicht dorthin passt, wo sie war
		for (const p of neue) {
			baum.set(p.id, p.id === mitte ? null : (p.werte.parent_id ?? mitte));
			if (p.id !== mitte) ersatz.set(p.id, mitte);
		}
		for (const p of geaendert) {
			if (p.neu.parent_id == null || p.jetzt.parent_id == null) continue; // die Mitte bleibt die Mitte
			ersatz.set(p.id, p.jetzt.parent_id);
			baum.set(p.id, p.neu.parent_id);
		}
		const ausweichen = (id) => { baum.set(id, ersatz.get(id)); ersatz.delete(id); };
		for (const id of [...ersatz.keys()]) if (!baum.has(baum.get(id))) ausweichen(id); // Oberidee gibt es nicht mehr
		let sortiert;
		for (;;) {
			const s = ordnen(baum, mitte, ersatz);
			sortiert = s.reihe;
			if (s.stoert == null) break;
			ausweichen(s.stoert);
		}

		const platz = new Map(sortiert.map((id, i) => [id, i]));
		const einfuegen = db.prepare(
			`INSERT INTO nodes (id, map_id, parent_id, text, x, y, color, shape, size, icon, collapsed, updated_by)
			 VALUES (@id, @map_id, @parent_id, @text, @x, @y, @color, @shape, @size, @icon, @collapsed, @wer)`
		);
		// Eine zurückgeholte Idee kann unter einer hängen, die selbst erst zurückkommt: von oben nach unten einfügen
		for (const p of neue.sort((a, b) => platz.get(a.id) - platz.get(b.id))) {
			einfuegen.run({ ...p.werte, id: p.id, parent_id: baum.get(p.id), wer: this.user.id });
			p.geholt = true;
			this.zaehler.ideen.zurueck++;
			this.name(this.namen.zurueck, p.werte.text);
			this.merken(mapId);
		}
		for (const p of geaendert) {
			const neu = { ...p.neu };
			delete neu.parent_id;
			if (p.neu.parent_id != null && p.jetzt.parent_id != null) {
				if (baum.get(p.id) !== p.jetzt.parent_id) neu.parent_id = baum.get(p.id);
				else this.zaehler.bleibt.passtNicht++;
			}
			const felder = Object.keys(neu);
			if (!felder.length) continue;
			db.prepare(`UPDATE nodes SET ${felder.map((f) => `${f} = @${f}`).join(', ')}, updated_at = unixepoch(), updated_by = @wer WHERE id = @id`).run({ ...neu, id: p.id, wer: this.user.id });
			this.zaehler.ideen.geaendert++;
			this.merken(mapId);
		}
	}

	/**
	 * Hängt an dieser Idee eine Aufgabe von jemand anderem? Dann bleibt die Idee (außer beim Zurücksetzen eines ganzen Stands).
	 * Nicht gemeint sind Aufgaben, die nur deshalb hier hängen, weil die Auswahl diese Idee zurückgeholt oder kopiert hat.
	 */
	fremdeAufgabe(nodeId) {
		if (this.ganzerStand) return false;
		const t = db.prepare('SELECT id FROM tasks WHERE node_id = ?').get(nodeId);
		if (!t) return false;
		const spur = new Spur();
		for (const e of this.eintraege('aufgabe', t.id)) {
			const { node_id } = JSON.parse(e.nachher ?? '{}');
			if (node_id !== undefined) spur.aendern(e.aktion === 'geaendert' ? JSON.parse(e.vorher).node_id : spur.wert, node_id, this.vorgaenge.has(e.vorgang), e, 'node_id');
		}
		return spur.anfang()?.vor !== null;
	}

	/**
	 * Welche neuen Ideen können wieder verschwinden? Nur, wenn danach niemand daran gearbeitet hat und auch alles darunter weggeht.
	 * reihe: alle, für die das schon feststeht, von unten nach oben.
	 */
	wegbar(plaene, { rechte = true, aufgaben = true } = {}) {
		const plan = new Map(plaene.filter((p) => p.ziel === 'weg' && !p.andere).map((p) => [p.id, p]));
		const kinder = db.prepare('SELECT id FROM nodes WHERE parent_id = ?');
		const fertig = new Map();
		const reihe = [];
		const geht = (id) => {
			if (fertig.has(id)) return fertig.get(id);
			const p = plan.get(id);
			const ja =
				!!p && p.jetzt.parent_id != null &&
				(!rechte || !!this.darfKarte(p.jetzt.map_id, p.voll)) &&
				!(aufgaben && this.fremdeAufgabe(id)) &&
				kinder.all(id).every((k) => geht(k.id));
			fertig.set(id, ja);
			if (ja) reihe.push(id);
			return ja;
		};
		return { geht, reihe };
	}

	ideenWeg(plaene) {
		const lesen = db.prepare('SELECT map_id, parent_id, text FROM nodes WHERE id = ?');
		const { geht, reihe } = this.wegbar(plaene);
		for (const p of plaene) {
			const n = lesen.get(p.id);
			if (!n || n.parent_id == null) continue; // schon weg (mit der Karte) oder die Mitte
			if (this.erlaubt(this.darfKarte(n.map_id, p.voll)) && !geht(p.id)) this.zaehler.bleibt.andere++;
		}
		const loeschen = db.prepare('DELETE FROM nodes WHERE id = ?');
		for (const id of reihe) {
			const n = lesen.get(id);
			loeschen.run(id);
			this.zaehler.ideen.weg++;
			this.name(this.namen.weg, n.text);
			this.merken(n.map_id);
		}
	}

	/** Zurückgeholte Ideen dürfen eine Karte nicht über ihre Grenze füllen. */
	platzPruefen() {
		let zuVoll = false;
		const anzahl = db.prepare('SELECT COUNT(*) AS c FROM nodes WHERE map_id = ?');
		for (const [mapId, geholt] of this.geholt) {
			const zuviel = anzahl.get(mapId).c - MAX_KNOTEN;
			if (zuviel <= 0 || !geholt) continue;
			this.grenzen.set(mapId, Math.max(0, geholt - zuviel));
			zuVoll = true;
		}
		if (zuVoll) throw new KeinPlatz();
	}

	// ----- Aufgaben -----
	freieIdee(nodeId, taskId) {
		if (nodeId == null || !db.prepare('SELECT 1 FROM nodes WHERE id = ?').get(nodeId)) return null;
		return db.prepare('SELECT 1 FROM tasks WHERE node_id = ? AND id != ?').get(nodeId, taskId) ? null : nodeId;
	}

	aufgabeZurueck(p) {
		const w = p.werte;
		const d = this.abteilung(w.department_id);
		if (!d) return this.erlaubt(null);
		if (!this.erlaubt(p.voll || canEditDepartment(this.user, d) || canDeleteTask(this.user, w))) return;
		db.prepare(
			`INSERT INTO tasks (id, department_id, title, description, status, assignee_id, created_by, created_at, node_id)
			 VALUES (@id, @department_id, @title, @description, @status, @assignee_id, @created_by, @created_at, @node_id)`
		).run({ ...w, id: p.id, assignee_id: this.person(w.assignee_id), created_by: this.person(w.created_by), node_id: this.freieIdee(w.node_id, p.id) });
		this.zaehler.aufgaben.zurueck++;
		this.name(this.namen.zurueck, w.title);
	}

	aufgabeAendern(p) {
		const neu = { ...p.neu };
		if ('assignee_id' in neu) neu.assignee_id = this.person(neu.assignee_id);
		// Eine Verknüpfung wird nie von hier gelöst: sie verschwindet von selbst, wenn die Idee verschwindet
		if ('node_id' in neu && !this.freieIdee(neu.node_id, p.id)) delete neu.node_id;
		const ziel = 'department_id' in neu ? this.abteilung(neu.department_id) : null;
		if ('department_id' in neu && !ziel) {
			delete neu.department_id;
			this.zaehler.bleibt.passtNicht++;
		}
		const felder = Object.keys(neu).filter((f) => neu[f] !== p.jetzt[f]);
		if (!felder.length) return;
		if (!this.erlaubt(p.voll || (canEditDepartment(this.user, this.abteilung(p.jetzt.department_id)) && (!ziel || canEditDepartment(this.user, ziel))))) return;
		db.prepare(`UPDATE tasks SET ${felder.map((f) => `${f} = @${f}`).join(', ')}, updated_at = unixepoch() WHERE id = @id`).run({ ...neu, id: p.id });
		if (felder.some((f) => f !== 'node_id')) this.zaehler.aufgaben.geaendert++;
	}

	aufgabeWeg(p) {
		if (p.andere) return void this.zaehler.bleibt.andere++;
		if (!this.erlaubt(p.voll || canDeleteTask(this.user, p.jetzt))) return;
		db.prepare('DELETE FROM tasks WHERE id = ?').run(p.id);
		this.zaehler.aufgaben.weg++;
		this.name(this.namen.weg, p.jetzt.title);
	}

	/**
	 * Aufgaben, die beim Löschen ihrer Idee die Verknüpfung verloren haben, wieder an die zurückgeholte Idee hängen.
	 * Auch dann, wenn sie inzwischen an einer Kopie hängen, die gleich verschwindet (Strg+Z in der Mindmap macht Kopien).
	 */
	verknuepfungenZurueck(ideen) {
		const geholt = ideen.filter((p) => p.geholt);
		if (!geholt.length) return;
		const suche = db.prepare("SELECT objekt_id FROM verlauf WHERE vorgang = ? AND art = 'aufgabe' AND json_extract(vorher, '$.node_id') = ?");
		const { geht } = this.wegbar(ideen, { aufgaben: false });
		for (const p of geholt) {
			const id = suche.get(p.geloeschtIn, p.id)?.objekt_id;
			const t = id && db.prepare('SELECT node_id FROM tasks WHERE id = ?').get(id);
			if (t && this.freieIdee(p.id, id) && (t.node_id == null || geht(t.node_id))) db.prepare('UPDATE tasks SET node_id = ? WHERE id = ?').run(p.id, id);
		}
	}

	// ----- Chronik -----
	chronikSchreiben() {
		for (const [mapId, anzahl] of this.proKarte) {
			const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
			if (!map) continue;
			db.prepare('UPDATE maps SET updated_at = unixepoch() WHERE id = ?').run(mapId);
			if (this.ganzerStand && this.karteAllein === mapId) eintragen({ map, user: this.user, aktion: 'karte_zurueck' });
			else eintragen({ map, user: this.user, aktion: 'zurueckgenommen', anzahl, text: this.wer.length <= 3 ? this.wer.join(', ') : null });
		}
	}
}

/**
 * Den Baum von der Mitte aus ablaufen. reihe: alle Ideen, Oberideen zuerst.
 * stoert: eine Idee aus „ersatz“, die einen Kreis oder zu viel Tiefe macht und deshalb ausweichen muss (oder null).
 */
function ordnen(baum, mitte, ersatz) {
	const kinder = new Map();
	for (const [id, oben] of baum) {
		if (!kinder.has(oben)) kinder.set(oben, []);
		kinder.get(oben).push(id);
	}
	const reihe = [mitte];
	const tiefe = new Map([[mitte, 1]]);
	for (const id of reihe) {
		for (const k of kinder.get(id) ?? []) {
			tiefe.set(k, tiefe.get(id) + 1);
			reihe.push(k);
			if (tiefe.get(k) > MAX_TIEFE) for (let x = k; x != null; x = baum.get(x)) if (ersatz.has(x)) return { reihe, stoert: x };
		}
	}
	// Wer von der Mitte aus nicht zu erreichen ist, hängt in einem Kreis (oder darunter)
	const lose = reihe.length < baum.size ? [...baum.keys()].find((id) => !tiefe.has(id)) : undefined;
	if (lose === undefined) return { reihe, stoert: null };
	const weg = [];
	let x = lose;
	while (!weg.includes(x)) { weg.push(x); x = baum.get(x); }
	return { reihe, stoert: weg.slice(weg.indexOf(x)).find((id) => ersatz.has(id)) ?? null };
}
