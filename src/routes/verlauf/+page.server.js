// Verlauf: wer hat was an Mindmaps und Aufgaben geändert, zum Nachsehen und Zurücknehmen.
import { db } from '#lib/server/db.js';
import { auswahlLesen, verlaufListe, verlaufPersonen, darfZuruecknehmen, AUFHEBEN_TAGE } from '#lib/server/verlauf.js';

const ZEITRAEUME = [3600, 24 * 3600, 7 * 24 * 3600]; // „letzte Stunde“ …, steht als zeit=… in der Adresse

export function load({ url, locals }) {
	const p = url.searchParams;
	const roh = Object.fromEntries(['person', 'ki', 'ki_id', 'karte', 'brett', 'seit', 'bis'].map((k) => [k, p.get(k)]));
	const zeit = ZEITRAEUME.find((z) => String(z) === p.get('zeit')) ?? null;
	if (zeit) Object.assign(roh, { seit: Math.floor(Date.now() / 1000) - zeit, bis: null });
	const a = auswahlLesen(roh);
	const vor = Number(p.get('vor')) || null;
	const { eintraege, weiter } = verlaufListe(a, { vor });
	const user = locals.user;
	const karte = a.karte && db.prepare('SELECT m.id, m.title, d.slug FROM maps m JOIN departments d ON d.id = m.department_id WHERE m.id = ?').get(a.karte);
	// Auch wer noch nichts gemacht hat, soll im Filter stehen, wenn gerade nach dieser Person gefiltert wird
	const personen = verlaufPersonen();
	if (a.person && !personen.some((x) => x.id === a.person))
		personen.push({ id: a.person, name: db.prepare('SELECT name FROM users WHERE id = ?').get(a.person)?.name ?? 'Unbekannt' });
	const brett = a.brett && db.prepare('SELECT id, name, slug FROM departments WHERE id = ?').get(a.brett);
	return {
		a,
		zeit: zeit ?? (a.seit != null || a.bis != null ? 'genau' : ''),
		vor,
		weiter,
		eintraege: eintraege.map((e) => {
			// Genau diese Änderungen: eine Person (und ihre KI oder ihre Hand), eine Stelle, von … bis …
			const auswahl = auswahlLesen({ person: e.user_id, ki: 'ohne', ki_id: e.ki_id, karte: e.map_id, brett: e.map_id == null ? e.department_id : null, von_id: e.von, bis_id: e.bis, zurueck: e.zurueck ? 1 : 0 });
			const davor = auswahlLesen({ karte: e.map_id, von_id: e.von });
			return { ...e, auswahl, darf: darfZuruecknehmen(user, auswahl), davor: e.map_id != null && !e.ort.weg && darfZuruecknehmen(user, davor) ? davor : null };
		}),
		// Alles auf einmal: nur wenn wirklich eingegrenzt ist
		darfAlles: (a.person != null || a.ki != null || a.karte != null || a.brett != null || a.seit != null) && darfZuruecknehmen(user, a),
		karte: karte || null,
		brett: brett || null,
		personen,
		tage: AUFHEBEN_TAGE
	};
}
