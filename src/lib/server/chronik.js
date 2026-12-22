// Chronik der Mindmaps: wer hat wann was gemacht.
// Kleine Änderungen kurz hintereinander (z. B. mehrmals dieselbe Idee verschieben)
// werden zu einem Eintrag zusammengefasst, damit die Chronik lesbar bleibt.
import { db } from './db.js';
import { akteur } from './akteur.js';

const ZUSAMMENFASSEN_SEK = 120;
const FELDER = `id, map_id, map_title, user_id, user_name, aktion, node_id, text, alt, anzahl, ki, created_at, updated_at`;

/**
 * @param {{ map: any, user: any, aktion: 'idee_neu'|'umbenannt'|'verschoben'|'farbe'|'aussehen'|'umgehaengt'|'eingefuegt'|'wiederhergestellt'|'geloescht'|'aufgabe'|'neu_angeordnet'|'aufgeraeumt'|'karte_neu'|'karte_geloescht'|'zurueckgenommen'|'karte_zurueck',
 *           nodeId?: number|null, text?: string|null, alt?: string|null, anzahl?: number }} e
 */
export function eintragen({ map, user, aktion, nodeId = null, text = null, alt = null, anzahl = 1 }) {
	const ki = akteur()?.ki?.name ?? null; // kommt die Änderung über eine KI? (dann steht das in der Chronik dabei)
	// Gleiche Aktion derselben Person am selben Knoten kurz zuvor? Dann den Eintrag aktualisieren.
	if (['umbenannt', 'verschoben', 'farbe', 'aussehen', 'neu_angeordnet', 'aufgeraeumt'].includes(aktion)) {
		const letzter = db
			.prepare(
				`SELECT * FROM chronik WHERE map_id = ? ORDER BY id DESC LIMIT 1`
			)
			.get(map.id);
		const frisch =
			letzter &&
			letzter.user_id === user.id &&
			letzter.node_id === nodeId &&
			letzter.ki === ki &&
			letzter.updated_at > Math.floor(Date.now() / 1000) - ZUSAMMENFASSEN_SEK;
		// Gerade erst angelegt und gleich benannt? Dann nur den Namen im „hinzugefügt"-Eintrag ändern.
		if (frisch && aktion === 'umbenannt' && letzter.aktion === 'idee_neu') {
			db.prepare('UPDATE chronik SET text = ?, updated_at = unixepoch() WHERE id = ?').run(text, letzter.id);
			return;
		}
		if (frisch && letzter.aktion === aktion) {
			db.prepare('UPDATE chronik SET text = ?, anzahl = anzahl + 1, updated_at = unixepoch() WHERE id = ?').run(text, letzter.id);
			return;
		}
	}
	db.prepare(
		`INSERT INTO chronik (department_id, map_id, map_title, user_id, user_name, aktion, node_id, text, alt, anzahl, ki)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	).run(map.department_id, map.id, map.title, user.id, user.name, aktion, nodeId, text, alt, anzahl, ki);
	// Chronik nicht endlos wachsen lassen: pro Abteilung die neuesten 5000 Einträge behalten
	if (Math.random() < 0.05) {
		db.prepare(
			`DELETE FROM chronik WHERE department_id = @dep AND id < (
				SELECT id FROM chronik WHERE department_id = @dep ORDER BY id DESC LIMIT 1 OFFSET 4999
			)`
		).run({ dep: map.department_id });
	}
}

/** Die letzten Einträge einer Karte. */
export function chronikDerKarte(mapId, limit = 50) {
	return db.prepare(`SELECT ${FELDER} FROM chronik WHERE map_id = ? ORDER BY id DESC LIMIT ?`).all(mapId, limit);
}

/** Die letzten Einträge aller Karten einer Abteilung (auch gelöschter Karten). */
export function chronikDerAbteilung(departmentId, limit = 30) {
	return db.prepare(`SELECT ${FELDER} FROM chronik WHERE department_id = ? ORDER BY id DESC LIMIT ?`).all(departmentId, limit);
}
