// Mitschrift für den Verlauf: Jede Änderung an Ideen, Aufgaben und Karten landet mit altem und neuem Wert
// in der Tabelle „verlauf“. Das machen Trigger in der Datenbank, darum kann keine Stelle im Code es vergessen
// (auch nicht, wenn mit einer Karte alle Ideen darauf verschwinden).
//
// Es sind TEMP-Trigger: sie gelten nur für die laufende Werkbank und stehen nicht in der Datei. Wer die Datei
// mit einem anderen Programm öffnet, kommt ihnen also nicht in die Quere.
import { akteur } from './akteur.js';

/**
 * art: Name im Verlauf. felder: was einzeln mitgeschrieben und zurückgenommen wird.
 * fest: gehört nur beim Anlegen und Löschen dazu (ändert sich nie).
 * Neue Spalte in nodes, tasks oder maps? Hier eintragen, sonst lässt sie sich nicht zurücknehmen.
 */
export const ARTEN = {
	idee: {
		tabelle: 'nodes',
		felder: ['parent_id', 'text', 'x', 'y', 'color', 'shape', 'size', 'icon', 'collapsed'],
		fest: ['map_id'],
		karte: (z) => `${z}.map_id`,
		abteilung: () => 'NULL'
	},
	aufgabe: {
		tabelle: 'tasks',
		felder: ['department_id', 'title', 'description', 'status', 'assignee_id', 'node_id'],
		fest: ['created_by', 'created_at'],
		karte: () => 'NULL',
		abteilung: (z) => `${z}.department_id`
	},
	karte: {
		tabelle: 'maps',
		felder: ['department_id', 'title', 'owner_id'],
		fest: ['created_by', 'created_at'],
		karte: (z) => `${z}.id`,
		abteilung: (z) => `${z}.department_id`
	}
};

const alles = (z, namen) => `json_object(${namen.map((f) => `'${f}', ${z}.${f}`).join(', ')})`;
const geaendert = (f) => `OLD.${f} IS NOT NEW.${f}`;
// Nur die Felder, die sich wirklich geändert haben
const nurGeaenderte = (z, namen) =>
	`(SELECT json_group_object(k, w) FROM (${namen.map((f) => `SELECT '${f}' AS k, ${z}.${f} AS w WHERE ${geaendert(f)}`).join(' UNION ALL ')}))`;

export function mitschriftAnschalten(db) {
	db.function('akteur_id', () => akteur()?.user?.id ?? null);
	db.function('akteur_name', () => akteur()?.user?.name ?? null);
	db.function('akteur_ki', () => akteur()?.ki?.name ?? null);
	db.function('akteur_ki_id', () => akteur()?.ki?.id ?? null);
	db.function('akteur_zurueck', () => akteur()?.zurueck ?? 0);
	db.function('akteur_still', () => (akteur()?.still ? 1 : 0));
	db.function('akteur_vorgang', () => akteur()?.vorgang ?? 'unbekannt');

	for (const [art, a] of Object.entries(ARTEN)) {
		const eintrag = (aktion, z, vorher, nachher) => `
			INSERT INTO verlauf (vorgang, user_id, user_name, ki, ki_id, zurueck, art, objekt_id, map_id, department_id, aktion, vorher, nachher)
			VALUES (akteur_vorgang(), akteur_id(), akteur_name(), akteur_ki(), akteur_ki_id(), akteur_zurueck(),
			        '${art}', ${z}.id, ${a.karte(z)}, ${a.abteilung(z)}, '${aktion}', ${vorher}, ${nachher});`;
		const voll = [...a.fest, ...a.felder];
		db.exec(`
			CREATE TEMP TRIGGER mitschrift_${art}_neu AFTER INSERT ON main.${a.tabelle}
			BEGIN ${eintrag('neu', 'NEW', 'NULL', alles('NEW', voll))} END;
			CREATE TEMP TRIGGER mitschrift_${art}_weg AFTER DELETE ON main.${a.tabelle}
			BEGIN ${eintrag('geloescht', 'OLD', alles('OLD', voll), 'NULL')} END;
			CREATE TEMP TRIGGER mitschrift_${art}_anders AFTER UPDATE ON main.${a.tabelle}
			WHEN (${a.felder.map(geaendert).join(' OR ')}) AND NOT akteur_still()
			BEGIN ${eintrag('geaendert', 'NEW', nurGeaenderte('OLD', a.felder), nurGeaenderte('NEW', a.felder))} END;
		`);
	}
}
