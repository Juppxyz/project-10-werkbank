// Mindmap neu anordnen: berechnet für jede Idee eine neue Position. Es wird nichts umgehängt,
// nur verschoben. Die Mitte (bzw. die gewählte Idee) bleibt, wo sie ist. Liegt die gewählte Idee
// mitten in einer langen Kette, wird die ganze Kette ab ihrem Anfang neu gefaltet.
//
// So sieht das Ergebnis aus:
//   - Die Äste der Mitte verteilen sich gleichmäßig auf rechts und links.
//   - Unterideen stehen untereinander neben ihrer Idee, mit etwas Luft dazwischen.
//   - Lange Ketten (Idee unter Idee unter Idee …) werden in Spalten gefaltet, wie eine Schlange.
//     Sonst entsteht eine endlos lange Linie quer über die Karte.

export const ABSTAND_X = 90; // waagrecht zwischen Idee und Unteridee
export const ABSTAND_Y = 26; // senkrecht zwischen Geschwistern
export const MITTE_EXTRA = 40; // die Äste der Mitte halten etwas mehr Abstand
export const KETTE_AB = 4; // ab so vielen Ideen hintereinander wird gefaltet

const STANDARD = { w: 120, h: 44 };

/**
 * @param {{ knoten: { id: number, parent_id: number|null, x: number, y: number }[],
 *           startId: number, masse: Map<number, { w: number, h: number }>, zu?: Set<number> }} eingabe
 *   knoten: alle Ideen der Karte; startId: Mitte (ganze Karte) oder eine Idee (nur ihr Ast);
 *   masse: Breite und Höhe jeder sichtbaren Idee; zu: eingeklappte Ideen (ihr Ast wandert unverändert mit).
 * @returns {Map<number, { x: number, y: number }>} neue Positionen für den Start und alles darunter
 */
export function anordnen({ knoten, startId, masse, zu = new Set() }) {
	const byId = new Map(knoten.map((n) => [n.id, n]));
	let start = byId.get(startId);
	const pos = new Map();
	if (!start) return pos;

	const alleKinder = new Map();
	for (const n of knoten) {
		if (n.parent_id == null || !byId.has(n.parent_id)) continue;
		(alleKinder.get(n.parent_id) ?? alleKinder.set(n.parent_id, []).get(n.parent_id)).push(n);
	}
	// Gewählte Idee mitten in einer langen Kette? Dann ab dem Anfang der Kette anordnen,
	// sonst landet die neue Schlange auf der alten.
	if (start.parent_id != null) {
		const einziges = (n) => {
			const ks = zu.has(n.id) ? [] : (alleKinder.get(n.id) ?? []);
			return ks.length === 1 ? ks[0] : null;
		};
		let kopf = start;
		for (let p = byId.get(kopf.parent_id), i = 0; p && p.parent_id != null && einziges(p) === kopf && i < knoten.length; p = byId.get(p.parent_id), i++) kopf = p;
		let laenge = 1;
		for (let k = einziges(kopf); k && laenge < KETTE_AB; k = einziges(k)) laenge++;
		if (laenge >= KETTE_AB) start = kopf;
	}

	const mass = (id) => masse.get(id) ?? STANDARD;
	const nachY = (a, b) => a.y - b.y || a.x - b.x || a.id - b.id;
	// Schutz gegen kaputte Daten (Kreise): jede Idee nur einmal einplanen
	const besucht = new Set();
	const kinder = (n) => (zu.has(n.id) ? [] : (alleKinder.get(n.id) ?? []).filter((k) => !besucht.has(k.id)).sort(nachY));

	// Ein Block ist eine Idee samt allem darunter. Die Idee steht bei (0, 0), alles andere relativ dazu.
	// d = 1: der Ast wächst nach rechts, d = -1: nach links.
	// oben/unten: wie weit der Block nach oben/unten reicht; innen/aussen: wie weit zur Mitte hin/von ihr weg.
	function block(n, d) {
		besucht.add(n.id);
		const kette = [n];
		for (let k = n; ; ) {
			const ks = kinder(k);
			if (ks.length !== 1) break;
			k = ks[0];
			besucht.add(k.id);
			kette.push(k);
		}
		if (kette.length >= KETTE_AB) return falten(kette, d);
		// kurze Kette: ganz normal, Idee für Idee
		for (const k of kette.slice(1)) besucht.delete(k.id);
		return baum(n, d);
	}

	function baum(n, d) {
		const { w, h } = mass(n.id);
		const b = { teile: [{ id: n.id, dx: 0, dy: 0 }], oben: -h / 2, unten: h / 2, innen: w / 2, aussen: w / 2 };
		const ks = kinder(n);
		for (const k of ks) besucht.add(k.id);
		anhaengen(b, ks.map((k) => block(k, d)), d, w / 2 + ABSTAND_X, 0);
		return b;
	}

	// Lange Kette als Schlange: Spalte 1 nach unten, Spalte 2 nach oben, Spalte 3 nach unten …
	function falten(kette, d) {
		const L = kette.length;
		const zeilen = Math.max(3, Math.min(40, Math.round(Math.sqrt(2 * L))));
		const W = Math.max(...kette.map((n) => mass(n.id).w));
		const H = Math.max(...kette.map((n) => mass(n.id).h));
		const spalte = W + ABSTAND_X;
		const zeile = H + ABSTAND_Y;
		const b = { teile: [], oben: Infinity, unten: -Infinity, innen: W / 2, aussen: W / 2 };
		kette.forEach((n, i) => {
			const s = Math.floor(i / zeilen);
			const r = s % 2 ? zeilen - 1 - (i % zeilen) : i % zeilen;
			const dx = d * s * spalte;
			const dy = r * zeile;
			const { h } = mass(n.id);
			b.teile.push({ id: n.id, dx, dy });
			b.oben = Math.min(b.oben, dy - h / 2);
			b.unten = Math.max(b.unten, dy + h / 2);
			b.aussen = Math.max(b.aussen, s * spalte + W / 2);
		});
		// Hat die letzte Idee der Kette mehrere Unterideen? Die kommen außen neben die letzte Spalte.
		const letzte = kette[L - 1];
		const ks = kinder(letzte);
		for (const k of ks) besucht.add(k.id);
		const ende = b.teile[L - 1];
		anhaengen(b, ks.map((k) => block(k, d)), d, Math.floor((L - 1) / zeilen) * spalte + W / 2 + ABSTAND_X, ende.dy);
		return b;
	}

	/** Blöcke untereinander stapeln, mittig um y0, mit Abstand x0 nach außen. */
	function anhaengen(b, bloecke, d, x0, y0) {
		if (!bloecke.length) return;
		const gesamt = bloecke.reduce((s, k) => s + (k.unten - k.oben), 0) + ABSTAND_Y * (bloecke.length - 1);
		let oben = y0 - gesamt / 2;
		for (const k of bloecke) {
			const dx = d * (x0 + k.innen);
			const dy = oben - k.oben;
			for (const t of k.teile) b.teile.push({ id: t.id, dx: t.dx + dx, dy: t.dy + dy });
			b.oben = Math.min(b.oben, dy + k.oben);
			b.unten = Math.max(b.unten, dy + k.unten);
			b.aussen = Math.max(b.aussen, x0 + k.innen + k.aussen);
			oben += k.unten - k.oben + ABSTAND_Y;
		}
	}

	const setze = (b) => {
		for (const t of b.teile) pos.set(t.id, { x: Math.round(start.x + t.dx), y: Math.round(start.y + t.dy) });
	};

	if (start.parent_id == null) {
		// Mitte: Äste im Uhrzeigersinn sortieren (so bleibt die Reihenfolge erhalten):
		// rechts von oben nach unten, dann links von unten nach oben.
		// Dann die erste Hälfte nach rechts, den Rest nach links.
		besucht.add(start.id);
		const seite = (k) => (k.x >= start.x ? 0 : 1);
		const ks = kinder(start).sort((a, b) => seite(a) - seite(b) || (seite(a) ? b.y - a.y : a.y - b.y) || a.id - b.id);
		for (const k of ks) besucht.add(k.id);
		const bloecke = ks.map((k) => block(k, 1));
		const gesamt = bloecke.reduce((s, k) => s + (k.unten - k.oben), 0);
		const rechts = [], links = [];
		let summe = 0;
		for (const k of bloecke) {
			// entscheidet die Mitte des Asts: so kommt auch ein großer zweiter Ast nach links
			const hk = k.unten - k.oben;
			(summe + hk / 2 <= gesamt / 2 ? rechts : links).push(k);
			summe += hk;
		}
		// Links läuft der Uhrzeigersinn von unten nach oben: umdrehen und spiegeln
		const gespiegelt = links.reverse().map((k) => ({ ...k, teile: k.teile.map((t) => ({ ...t, dx: -t.dx })) }));
		const { w, h } = mass(start.id);
		const b = { teile: [{ id: start.id, dx: 0, dy: 0 }], oben: -h / 2, unten: h / 2, innen: w / 2, aussen: w / 2 };
		anhaengen(b, rechts, 1, w / 2 + ABSTAND_X + MITTE_EXTRA, 0);
		anhaengen(b, gespiegelt, -1, w / 2 + ABSTAND_X + MITTE_EXTRA, 0);
		setze(b);
	} else {
		// Nur ein Ast: wächst weiter in die Richtung, in der er schon von seiner Idee weg zeigt.
		// Steht er genau über/unter seiner Idee, entscheidet die Seite der Mitte.
		const eltern = byId.get(start.parent_id) ?? start;
		let mitte = eltern;
		for (let i = 0; mitte.parent_id != null && byId.has(mitte.parent_id) && i < knoten.length; i++) mitte = byId.get(mitte.parent_id);
		const d = start.x !== eltern.x ? Math.sign(start.x - eltern.x) : start.x >= mitte.x ? 1 : -1;
		setze(block(start, d));
	}

	// Eingeklappte Äste wandern unsichtbar mit ihrer Idee mit
	for (const id of [...pos.keys()]) {
		if (!zu.has(id)) continue;
		const n = byId.get(id);
		const p = pos.get(id);
		const stapel = [...(alleKinder.get(id) ?? [])];
		while (stapel.length) {
			const k = stapel.pop();
			if (pos.has(k.id)) continue;
			pos.set(k.id, { x: Math.round(k.x + p.x - n.x), y: Math.round(k.y + p.y - n.y) });
			stapel.push(...(alleKinder.get(k.id) ?? []));
		}
	}
	return pos;
}
