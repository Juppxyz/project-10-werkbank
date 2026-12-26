// Datenbank: eine einzige SQLite-Datei. Einfach zu sichern (Datei kopieren).
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { mitschriftAnschalten } from './mitschrift.js';

const dir = process.env.DATA_DIR || './data';
mkdirSync(dir, { recursive: true });

export const db = new Database(join(dir, 'werkbank.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Schema. Neue Tabellen/Spalten einfach unten als weitere Migration anhängen.
const migrations = [
	`
	CREATE TABLE users (
		id INTEGER PRIMARY KEY,
		discord_id TEXT UNIQUE,
		name TEXT NOT NULL,
		avatar_url TEXT,
		color TEXT NOT NULL DEFAULT '#ff8a5b',
		role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
		created_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE TABLE sessions (
		token_hash TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE invites (
		code TEXT PRIMARY KEY,
		note TEXT,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		expires_at INTEGER NOT NULL,
		used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		used_at INTEGER
	);
	CREATE TABLE departments (
		id INTEGER PRIMARY KEY,
		slug TEXT UNIQUE NOT NULL,
		name TEXT NOT NULL,
		emoji TEXT NOT NULL DEFAULT '📦',
		color TEXT NOT NULL DEFAULT '#7ec8e3',
		description TEXT NOT NULL DEFAULT '',
		is_general INTEGER NOT NULL DEFAULT 0,
		sort INTEGER NOT NULL DEFAULT 100
	);
	CREATE TABLE memberships (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		PRIMARY KEY (user_id, department_id)
	);
	-- Mindmaps: owner_id NULL = gemeinsam (alle dürfen bearbeiten), sonst persönlich (nur Besitzer bearbeitet, alle sehen)
	CREATE TABLE maps (
		id INTEGER PRIMARY KEY,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE TABLE nodes (
		id INTEGER PRIMARY KEY,
		map_id INTEGER NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
		parent_id INTEGER REFERENCES nodes(id) ON DELETE CASCADE,
		text TEXT NOT NULL,
		x REAL NOT NULL DEFAULT 0,
		y REAL NOT NULL DEFAULT 0,
		color TEXT NOT NULL DEFAULT '#ffffff',
		updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
	);
	CREATE TABLE tasks (
		id INTEGER PRIMARY KEY,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','arbeit','fertig')),
		assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	INSERT INTO departments (slug, name, emoji, color, description, is_general, sort) VALUES
		('allgemein', 'Allgemein', '🏰', '#ffd34d', 'Alles, was alle angeht.', 1, 0),
		('design', 'Design', '🎨', '#ff8fb1', 'Texturen, Logos, Look & Feel.', 0, 10),
		('fantasy', 'Fantasy', '🧙', '#b18cff', 'Magie, Kreaturen, Dungeons.', 0, 20),
		('technik', 'Technik', '⚙️', '#6fd3c4', 'Maschinen, Zahnräder, Energie.', 0, 30);
	INSERT INTO maps (department_id, title) SELECT id, 'Ideen-Sammlung' FROM departments;
	INSERT INTO nodes (map_id, text, color) SELECT m.id, d.emoji || ' ' || d.name, d.color FROM maps m JOIN departments d ON d.id = m.department_id;
	`,
	// 2: Sperrliste, Beitrittsanfragen, Indizes (schnelleres Löschen und Suchen)
	`
	CREATE TABLE banned (
		discord_id TEXT PRIMARY KEY,
		name TEXT,
		banned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		banned_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE TABLE join_requests (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		PRIMARY KEY (user_id, department_id)
	);
	CREATE INDEX nodes_parent ON nodes(parent_id);
	CREATE INDEX nodes_map ON nodes(map_id);
	CREATE INDEX nodes_upd ON nodes(updated_by);
	CREATE INDEX tasks_dep ON tasks(department_id);
	CREATE INDEX tasks_ass ON tasks(assignee_id);
	CREATE INDEX tasks_creator ON tasks(created_by);
	CREATE INDEX maps_dep ON maps(department_id);
	CREATE INDEX maps_owner ON maps(owner_id);
	CREATE INDEX memb_dep ON memberships(department_id);
	CREATE INDEX sessions_user ON sessions(user_id);
	CREATE INDEX joinreq_dep ON join_requests(department_id);
	`,
	// 3: Chronik der Mindmaps (wer hat wann was gemacht). Namen werden mitgespeichert,
	// damit die Chronik auch nach dem Löschen einer Karte oder Person lesbar bleibt.
	`
	CREATE TABLE chronik (
		id INTEGER PRIMARY KEY,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		map_id INTEGER REFERENCES maps(id) ON DELETE SET NULL,
		map_title TEXT NOT NULL,
		user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		user_name TEXT NOT NULL,
		aktion TEXT NOT NULL,
		node_id INTEGER,
		text TEXT,
		alt TEXT,
		anzahl INTEGER NOT NULL DEFAULT 1,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX chronik_map ON chronik(map_id, id);
	CREATE INDEX chronik_dep ON chronik(department_id, id);
	CREATE INDEX chronik_user ON chronik(user_id);
	`,
	// 4: Aussehen der Mindmap-Knoten (Form, Größe, Symbol) und eingeklappte Äste
	`
	ALTER TABLE nodes ADD COLUMN shape TEXT NOT NULL DEFAULT 'rund';
	ALTER TABLE nodes ADD COLUMN size TEXT NOT NULL DEFAULT 'm';
	ALTER TABLE nodes ADD COLUMN icon TEXT NOT NULL DEFAULT '';
	ALTER TABLE nodes ADD COLUMN collapsed INTEGER NOT NULL DEFAULT 0;
	`,
	// 5: Knoten-IDs nie wiederverwenden (AUTOINCREMENT). Sonst bekommt eine neue Idee die ID
	// einer gerade gelöschten, und „Rückgängig“ im Browser trifft die falsche Idee.
	// Tabelle neu aufbauen; alte Knoten vorher vom Elternteil lösen, damit DROP keine Kaskaden-Kette auslöst.
	`
	CREATE TABLE nodes_neu (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		map_id INTEGER NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
		parent_id INTEGER REFERENCES nodes_neu(id) ON DELETE CASCADE,
		text TEXT NOT NULL,
		x REAL NOT NULL DEFAULT 0,
		y REAL NOT NULL DEFAULT 0,
		color TEXT NOT NULL DEFAULT '#ffffff',
		updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		shape TEXT NOT NULL DEFAULT 'rund',
		size TEXT NOT NULL DEFAULT 'm',
		icon TEXT NOT NULL DEFAULT '',
		collapsed INTEGER NOT NULL DEFAULT 0
	);
	INSERT INTO nodes_neu (id, map_id, parent_id, text, x, y, color, updated_at, updated_by, shape, size, icon, collapsed)
		SELECT id, map_id, NULL, text, x, y, color, updated_at, updated_by, shape, size, icon, collapsed FROM nodes;
	UPDATE nodes_neu SET parent_id = (SELECT parent_id FROM nodes WHERE nodes.id = nodes_neu.id);
	UPDATE nodes SET parent_id = NULL;
	DROP TABLE nodes;
	ALTER TABLE nodes_neu RENAME TO nodes;
	CREATE INDEX nodes_parent ON nodes(parent_id);
	CREATE INDEX nodes_map ON nodes(map_id);
	CREATE INDEX nodes_upd ON nodes(updated_by);
	`,
	// 6: Neuer Look: „Allgemein“ bekommt die Weltkugel (Oberwelt) statt der Burg.
	// Nur wenn noch die alte Vorgabe drin steht; was der Admin selbst geändert hat, bleibt.
	`
	UPDATE nodes SET text = '🌍 Allgemein'
		WHERE parent_id IS NULL AND text = '🏰 Allgemein'
		AND map_id IN (SELECT m.id FROM maps m JOIN departments d ON d.id = m.department_id WHERE d.slug = 'allgemein' AND d.emoji = '🏰');
	UPDATE departments SET emoji = '🌍' WHERE slug = 'allgemein' AND emoji = '🏰';
	`,
	// 7: Mod-Liste, Notizen pro Abteilung, Aufgaben aus Mindmap-Ideen
	`
	-- AUTOINCREMENT: eine gelöschte Nummer wird nie neu vergeben (sonst könnte ein altes offenes Fenster die falsche Mod überschreiben)
	CREATE TABLE mods (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL COLLATE NOCASE UNIQUE,
		url TEXT NOT NULL DEFAULT '',
		repo_url TEXT NOT NULL DEFAULT '',
		version TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL DEFAULT 'geplant' CHECK (status IN ('geplant','test','drin','raus')),
		department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
		owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		notiz TEXT NOT NULL DEFAULT '',
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX mods_dep ON mods(department_id);
	CREATE INDEX mods_owner ON mods(owner_id);
	CREATE INDEX mods_creator ON mods(created_by);
	CREATE INDEX mods_upd ON mods(updated_by);
	-- Notizen: einfache Textseiten pro Abteilung. version zählt hoch, damit sich zwei Leute nicht still überschreiben.
	CREATE TABLE pages (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		body TEXT NOT NULL DEFAULT '',
		version INTEGER NOT NULL DEFAULT 1,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX pages_dep ON pages(department_id);
	CREATE INDEX pages_creator ON pages(created_by);
	CREATE INDEX pages_upd ON pages(updated_by);
	-- Aufgabe aus einer Mindmap-Idee: höchstens eine Aufgabe pro Idee
	ALTER TABLE tasks ADD COLUMN node_id INTEGER REFERENCES nodes(id) ON DELETE SET NULL;
	CREATE UNIQUE INDEX tasks_node ON tasks(node_id) WHERE node_id IS NOT NULL;
	`,
	// 8: Jede Person merkt sich ihre eigene Farbe aus der Pipette der Mindmap
	`
	ALTER TABLE users ADD COLUMN eigene_farbe TEXT;
	`,
	// 9: Kategorien für Mods (eigene Tags wie „RPG“ oder „Quality of Life“)
	`
	-- Jede Kategorie gibt es nur einmal: schluessel ist der Name ohne Groß/klein, Leerzeichen und Satzzeichen
	-- (berechnet in kategorieSchluessel() in src/lib/mods.js), „Quality of Life“ = „quality-of-life“.
	CREATE TABLE mod_tags (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL,
		schluessel TEXT NOT NULL UNIQUE,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX mod_tags_creator ON mod_tags(created_by);
	CREATE TABLE mod_tag_links (
		mod_id INTEGER NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
		tag_id INTEGER NOT NULL REFERENCES mod_tags(id) ON DELETE CASCADE,
		PRIMARY KEY (mod_id, tag_id)
	) WITHOUT ROWID;
	CREATE INDEX mod_tag_links_tag ON mod_tag_links(tag_id);
	`,
	// 10: Aufgaben-Nummern nie wiederverwenden (AUTOINCREMENT, wie bei Ideen und Mods).
	// Sonst bekommt eine neue Aufgabe die Nummer einer gerade gelöschten, und ein altes offenes
	// Fenster oder „Rückgängig“ in der Mindmap trifft die falsche Aufgabe.
	// Auf tasks zeigt keine andere Tabelle, darum ist DROP hier ohne Kaskaden.
	`
	CREATE TABLE tasks_neu (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen','arbeit','fertig')),
		assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
		node_id INTEGER REFERENCES nodes(id) ON DELETE SET NULL
	);
	INSERT INTO tasks_neu (id, department_id, title, description, status, assignee_id, created_by, created_at, updated_at, node_id)
		SELECT id, department_id, title, description, status, assignee_id, created_by, created_at, updated_at, node_id FROM tasks;
	DROP TABLE tasks;
	ALTER TABLE tasks_neu RENAME TO tasks;
	CREATE INDEX tasks_dep ON tasks(department_id);
	CREATE INDEX tasks_ass ON tasks(assignee_id);
	CREATE INDEX tasks_creator ON tasks(created_by);
	CREATE UNIQUE INDEX tasks_node ON tasks(node_id) WHERE node_id IS NOT NULL;
	`,
	// 11: Verlauf (zum Zurücknehmen), KI-Zugang (MCP) und Plattform-Einstellungen
	`
	-- Jede Änderung an Ideen, Aufgaben und Karten mit altem und neuem Wert (JSON). Geschrieben von den Triggern in
	-- mitschrift.js, gelesen von verlauf.js. Ohne Verweise auf andere Tabellen, damit Einträge das Löschen überleben.
	CREATE TABLE verlauf (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		zeit INTEGER NOT NULL DEFAULT (unixepoch()),
		vorgang TEXT NOT NULL,               -- alles aus einem Aufruf hat dieselbe Nummer
		user_id INTEGER,
		user_name TEXT,
		ki TEXT,                             -- „Claude“, „ChatGPT“ … oder NULL (von Hand im Browser)
		ki_id INTEGER,                       -- welche Verbindung (ki_verbindungen.id)
		zurueck INTEGER NOT NULL DEFAULT 0,  -- 1: hier wurden alte Änderungen zurückgenommen (2: mit dem Recht der Plattform-Betreuung)
		art TEXT NOT NULL CHECK (art IN ('idee','aufgabe','karte')),
		objekt_id INTEGER NOT NULL,
		map_id INTEGER,
		department_id INTEGER,
		aktion TEXT NOT NULL CHECK (aktion IN ('neu','geaendert','geloescht')),
		vorher TEXT,
		nachher TEXT,
		gilt TEXT                            -- nur beim Zurücknehmen: je Feld, vor welchem Eintrag der Stand wieder gilt (rueckbau.js)
	);
	CREATE INDEX verlauf_objekt ON verlauf(art, objekt_id, id);
	CREATE INDEX verlauf_karte ON verlauf(map_id, id);
	CREATE INDEX verlauf_person ON verlauf(user_id, id);
	CREATE INDEX verlauf_vorgang ON verlauf(vorgang, art);
	CREATE INDEX verlauf_ki ON verlauf(user_id, zeit) WHERE ki IS NOT NULL;
	CREATE INDEX verlauf_zeit ON verlauf(zeit);
	-- Nummern von Personen, Karten und Abteilungen nie neu vergeben (wie bei Ideen und Aufgaben). Sonst gehört der
	-- Verlauf einer gelöschten Karte oder gesperrten Person plötzlich zu einer neuen. Siehe naechsteNummer().
	CREATE TABLE nummern (tabelle TEXT PRIMARY KEY, letzte INTEGER NOT NULL) WITHOUT ROWID;
	INSERT INTO nummern VALUES
		('users', (SELECT COALESCE(MAX(id), 0) FROM users)),
		('maps', (SELECT COALESCE(MAX(id), 0) FROM maps)),
		('departments', (SELECT COALESCE(MAX(id), 0) FROM departments));

	ALTER TABLE chronik ADD COLUMN ki TEXT;

	-- KI-Zugang: eine Verbindung = eine KI einer Person. Token stehen nur als Prüfsumme in der Datenbank.
	CREATE TABLE ki_verbindungen (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		dienst TEXT NOT NULL,
		client_id TEXT NOT NULL,
		schreiben INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		zuletzt INTEGER
	);
	CREATE INDEX ki_verbindungen_user ON ki_verbindungen(user_id);
	CREATE TABLE ki_codes (
		code_hash TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		dienst TEXT NOT NULL,
		client_id TEXT NOT NULL,
		redirect_uri TEXT NOT NULL,
		challenge TEXT NOT NULL,
		schreiben INTEGER NOT NULL,
		expires_at INTEGER NOT NULL,
		-- gesetzt, sobald der Code eingelöst ist (ein zweites Einlösen trennt die Verbindung wieder)
		verbindung_id INTEGER REFERENCES ki_verbindungen(id) ON DELETE SET NULL,
		benutzt INTEGER NOT NULL DEFAULT 0
	);
	CREATE INDEX ki_codes_user ON ki_codes(user_id);
	CREATE INDEX ki_codes_verb ON ki_codes(verbindung_id);
	CREATE TABLE ki_tokens (
		token_hash TEXT PRIMARY KEY,
		verbindung_id INTEGER NOT NULL REFERENCES ki_verbindungen(id) ON DELETE CASCADE,
		art TEXT NOT NULL CHECK (art IN ('zugang','erneuern')),
		expires_at INTEGER NOT NULL,
		benutzt_am INTEGER
	);
	CREATE INDEX ki_tokens_verb ON ki_tokens(verbindung_id);

	-- Plattform-Einstellungen (nur was von der Vorgabe abweicht, Vorgaben in einstellungen.js)
	CREATE TABLE einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL) WITHOUT ROWID;
	`,
	// 12: Bilder in den Abteilungen und der gemeinsame Kalender
	`
	-- Die Bilder liegen mit in der Datenbank: so sind sie in jeder Sicherung dabei und verschwinden mit ihrer Abteilung.
	-- Der Inhalt steht in einer eigenen Tabelle, damit Listen schnell bleiben. Nummern werden nie neu vergeben.
	CREATE TABLE bilder (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
		titel TEXT NOT NULL DEFAULT '',
		typ TEXT NOT NULL CHECK (typ IN ('png','jpeg','webp','gif')),
		breite INTEGER NOT NULL,
		hoehe INTEGER NOT NULL,
		bytes INTEGER NOT NULL,              -- Platz für beide Größen zusammen
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX bilder_dep ON bilder(department_id, id);
	CREATE INDEX bilder_creator ON bilder(created_by);
	CREATE TABLE bild_daten (
		bild_id INTEGER PRIMARY KEY REFERENCES bilder(id) ON DELETE CASCADE,
		klein_typ TEXT CHECK (klein_typ IN ('png','jpeg','webp','gif')),
		klein BLOB,                          -- Vorschau für die Übersicht, NULL = das Bild ist selbst klein genug
		gross BLOB NOT NULL
	);

	-- Termine: Tag und Uhrzeit stehen so da, wie man sie sagt (deutsche Zeit, ohne Umrechnen). Darum verschiebt auch die
	-- Zeitumstellung nichts. Von einem wiederkehrenden Termin gibt es nur eine Zeile, die Tage rechnet src/lib/termine.js aus.
	CREATE TABLE termine (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		titel TEXT NOT NULL,
		tag TEXT NOT NULL,                   -- 2026-12-31 (bei Wiederholung: der erste)
		zeit TEXT,                           -- 19:30, NULL = ganztägig
		ende_tag TEXT,                       -- nur bei mehreren Tagen
		ende_zeit TEXT,                      -- früher als zeit und kein ende_tag = geht über Mitternacht
		wiederholung TEXT NOT NULL DEFAULT '' CHECK (wiederholung IN ('','woche','zwei_wochen','monat','monat_wochentag','jahr')),
		wiederholen_bis TEXT,                -- letzter möglicher Tag, NULL = immer weiter
		ort TEXT NOT NULL DEFAULT '',
		notiz TEXT NOT NULL DEFAULT '',
		department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
		version INTEGER NOT NULL DEFAULT 1,  -- zählt hoch, damit sich zwei Leute nicht still überschreiben
		created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at INTEGER NOT NULL DEFAULT (unixepoch()),
		updated_at INTEGER NOT NULL DEFAULT (unixepoch())
	);
	CREATE INDEX termine_dep ON termine(department_id);
	CREATE INDEX termine_creator ON termine(created_by);
	CREATE INDEX termine_upd ON termine(updated_by);
	-- An diesem Tag fällt der Termin aus
	CREATE TABLE termin_ausfall (
		termin_id INTEGER NOT NULL REFERENCES termine(id) ON DELETE CASCADE,
		tag TEXT NOT NULL,
		PRIMARY KEY (termin_id, tag)
	) WITHOUT ROWID;
	`
];

db.exec('CREATE TABLE IF NOT EXISTS _meta (key TEXT PRIMARY KEY, value TEXT)');
const current = Number(db.prepare("SELECT value FROM _meta WHERE key='version'").get()?.value ?? 0);
for (let i = current; i < migrations.length; i++) {
	db.transaction(() => {
		db.exec(migrations[i]);
		db.prepare("INSERT OR REPLACE INTO _meta (key, value) VALUES ('version', ?)").run(String(i + 1));
	})();
}

// Ab hier wird jede Änderung an Ideen, Aufgaben und Karten mitgeschrieben (nach den Migrationen, damit deren Umbauten nicht zählen)
mitschriftAnschalten(db);

/** Nächste freie Nummer für eine neue Person ('users'), Karte ('maps') oder Abteilung ('departments'). Eine einmal vergebene Nummer kommt nie wieder. */
export function naechsteNummer(tabelle) {
	if (!['users', 'maps', 'departments'].includes(tabelle)) throw new Error('Unbekannte Tabelle');
	return db
		.prepare(`UPDATE nummern SET letzte = MAX(letzte, (SELECT COALESCE(MAX(id), 0) FROM ${tabelle})) + 1 WHERE tabelle = ? RETURNING letzte`)
		.get(tabelle).letzte;
}

/**
 * Knoten löschen, ohne dass SQLite eine lange Kette von Kaskaden abarbeiten muss
 * (bei sehr tiefen Ästen würde sonst „triggers nested too deep" kommen).
 * Vorher alle betroffenen Knoten vom Elternknoten lösen, dann direkt löschen.
 * Muss innerhalb einer Transaktion aufgerufen werden.
 */
export function detachNodes(whereSql, ...params) {
	db.prepare(`UPDATE nodes SET parent_id = NULL WHERE ${whereSql}`).run(...params);
}
