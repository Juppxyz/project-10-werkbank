// Platz für neue Ideen finden, ohne dass jemand die Karte offen hat (KI-Zugang).
// Bestehende Ideen bleiben, wo sie sind. Die neuen werden ordentlich aufgereiht (anordnen.js) und als Block so weit
// nach oben, unten oder außen geschoben, bis sie nichts verdecken.
import { anordnen } from './anordnen.js';
import { GROESSEN } from './mindmap.js';

const LUFT = 18;

// Innenabstand je Form in em, [links + rechts, oben + unten]. Gehört zu .look.f-… in Mindmap.svelte
const INNEN = {
	pille: [2.6, 1.1], oval: [3, 2], klecks: [2.6, 1.8], zettel: [1.9, 1.5], rolle: [3.4, 1.1],
	raute: [4.6, 3], sechseck: [3.4, 1.4], wappen: [2.4, 2.4], text: [1, 0.6]
};

/** Ungefähre Breite und Höhe einer Idee (die echten Maße kennt nur der Browser). */
export function schaetzeMasse(n) {
	const mitte = n.parent_id == null && n.key == null;
	const em = 16 * (GROESSEN.find((g) => g.id === n.size)?.faktor ?? 1) * (mitte ? 1.35 : 1);
	const [rx, ry] = INNEN[n.shape] ?? (mitte ? [2.8, 1.8] : [1.9, 1.1]);
	const platz = 220 - 4 - rx * em; // breiter als 220 wird keine Idee, egal wie groß die Schrift ist
	const zeichen = 0.53 * em;
	const texte = String(n.text).split('\n').map((z) => z.length * zeichen + (n.icon ? 1.5 * em : 0));
	// Umgebrochen wird nur zwischen Wörtern, darum passt nicht ganz so viel in eine Zeile
	const zeilen = texte.reduce((s, b) => s + (b <= platz ? 1 : Math.ceil(b / (platz * 0.88))), 0);
	return { w: Math.min(platz, Math.max(...texte)) + rx * em + 4, h: zeilen * 1.5 * em + ry * em + 4 };
}

/**
 * @param {{ knoten: any[], parent: any, neu: { key: string, parent: string|null, text: string }[] }} eingabe
 *   knoten: alle Ideen der Karte, parent: woran die neuen hängen, neu: wie aus listeZuIdeen(), mit ihrer Form
 * @returns dieselbe Liste mit passenden x/y
 */
export function einpassen({ knoten, parent, neu }) {
	const opa = parent.parent_id != null ? knoten.find((n) => n.id === parent.parent_id) : null;
	// Richtung: von der Mitte weg. Direkt an der Mitte: auf die Seite, auf der weniger liegt.
	const rechts = knoten.filter((n) => n.x > parent.x).length;
	const links = knoten.filter((n) => n.x < parent.x).length;
	const d = opa ? (parent.x >= opa.x ? 1 : -1) : rechts <= links ? 1 : -1;

	// Nur die neuen Ideen anordnen: „parent“ steht fest, eine gedachte Idee dahinter gibt die Richtung vor
	const nummer = new Map(neu.map((k, i) => [k.key, -10 - i]));
	const klein = [
		{ id: -1, parent_id: null, x: parent.x - d * 100, y: parent.y },
		{ id: -2, parent_id: -1, x: parent.x, y: parent.y },
		...neu.map((k, i) => ({ id: nummer.get(k.key), parent_id: k.parent == null ? -2 : nummer.get(k.parent), x: parent.x + d, y: parent.y + i }))
	];
	const masse = new Map(neu.map((k) => [nummer.get(k.key), schaetzeMasse({ ...k, parent_id: 0 })]));
	masse.set(-2, schaetzeMasse(parent));
	const pos = anordnen({ knoten: klein, startId: -2, masse });
	const kaesten = neu.map((k) => ({ ...pos.get(nummer.get(k.key)), ...masse.get(nummer.get(k.key)) }));

	const belegt = knoten.map((n) => ({ x: n.x, y: n.y, ...schaetzeMasse(n) }));
	const frei = (dx, dy) =>
		kaesten.every((k) =>
			belegt.every((b) => Math.abs(k.x + dx - b.x) >= (k.w + b.w) / 2 + LUFT || Math.abs(k.y + dy - b.y) >= (k.h + b.h) / 2 + LUFT / 2)
		);
	// Findet sich nirgends eine Lücke, kommt der Block unter alles andere: dort ist immer frei
	let versatz = { x: 0, y: Math.max(...belegt.map((b) => b.y + b.h / 2)) - Math.min(...kaesten.map((k) => k.y - k.h / 2)) + LUFT };
	suche: for (let spalte = 0; spalte < 12; spalte++) {
		for (let i = 0; i < 60; i++) {
			const dy = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 45;
			if (frei(d * spalte * 160, dy)) {
				versatz = { x: d * spalte * 160, y: dy };
				break suche;
			}
		}
	}
	return neu.map((k, i) => ({ ...k, x: Math.round(kaesten[i].x + versatz.x), y: Math.round(kaesten[i].y + versatz.y) }));
}
