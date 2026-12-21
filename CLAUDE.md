# Anleitung für KI-Assistenten (Claude, ChatGPT, ...)

Die Werkbank ist eine kleine interne Web-App für 5 bis 10 Leute. Die Leute, die daran bauen, sind **keine Entwickler**. Erkläre Änderungen in einfachem Deutsch und halte sie klein.

## Technik

- **SvelteKit 3** mit **Svelte 5** (Runes: `$state`, `$derived`, `$props`), plain JavaScript, kein TypeScript.
- SvelteKit 3 Besonderheiten: Imports aus `src/lib` mit `#lib/...` und **mit Dateiendung** (z. B. `import { db } from '#lib/server/db.js'`). `$lib` gibt es nicht mehr. Config steht in `vite.config.js` (kein `svelte.config.js`).
- CSS-Klassen bedingt: `class={['a', { b: bedingung }]}` statt `class:b=`.
- **SQLite** über `better-sqlite3` (synchron). Eine Datei: `data/werkbank.db`.
- Läuft per Docker (`Dockerfile`, `docker-compose.yml`) mit `@sveltejs/adapter-node`.

## Wo liegt was?

| Datei/Ordner | Inhalt |
|---|---|
| `src/lib/server/db.js` | Datenbank und Schema. **Neue Tabellen/Spalten nur als neuen Eintrag ans Ende von `migrations` anhängen**, nie alte Einträge ändern. |
| `src/lib/server/auth.js` | Sitzungen, Einladungen, Verbannungen, Rate-Limit, Cookie-Namen |
| `src/lib/server/rechte.js` | Wer darf was. Jede Änderung von Daten muss hier prüfen. |
| `src/hooks.server.js` | Login-Pflicht für alle Seiten, Admin-Schutz, Schreib-Bremse, Sicherheits-Header. Prüft `event.route.id`, nicht die rohe URL. |
| `src/routes/auth/` | Discord-Login (und Dev-Login, nur mit `DEV_LOGIN=true`) |
| `src/routes/api/` | JSON-Schnittstellen für Mindmap und Aufgaben |
| `src/routes/a/[slug]/` | Seite einer Abteilung (Mindmaps, Aufgaben, Notizen) |
| `src/routes/a/[slug]/notizen/` | Notizen einer Abteilung. Beim Speichern zählt `version` hoch, damit niemand still überschrieben wird. |
| `src/routes/mods/` | Mod-Liste (eine Liste für alle) mit Kategorien. Eine Kategorie entsteht beim Speichern einer Mod und verschwindet, wenn keine Mod sie mehr hat. Beim Speichern schickt der Dialog `stand` (updated_at beim Öffnen) mit, damit niemand still eine neuere Änderung überschreibt. |
| `src/lib/mods.js` | Status der Mods und Prüfung von Links (`sichererLink`: nur http/https). Jeder Link, den Nutzer eingeben, geht hier durch. Kategorien: `kategorieSchluessel` entscheidet, was als doppelt gilt (Groß/klein, Leerzeichen, Satzzeichen egal, ß = ss, ä = ae). Der Schlüssel steht in der Datenbank: wer die Regel ändert, braucht eine Migration. `passendeKategorien` liefert die Vorschläge. |
| `src/lib/notiz.js`, `src/lib/components/Notiz.svelte` | Formatierung der Notizen (Überschrift, Punkte, Häkchen, fett, Links). Zerlegt den Text in Teile und zeigt sie als normale Elemente, nie als HTML. Neue Formatierung nur hier ergänzen, und jedes Regex-Muster begrenzen (`{1,300}`), damit lange Zeilen den Server nicht ausbremsen. |
| `src/lib/server/karten.js` | Ideen einer Karte laden (samt Aufgabe, die aus einer Idee entstanden ist) |
| `src/routes/admin/` | Admin-Bereich (nur Admin) |
| `src/lib/components/` | Mindmap, Board (Kanban), Notiz, Block (Abteilungs-Kachel), Logo, Avatar, Chronik |
| `src/lib/anordnen.js` | „Neu anordnen“ der Mindmap: rechnet nur Positionen aus (verschiebt, hängt nie um). Ohne Browser testbar. |
| `src/routes/api/ich/` | Einstellungen der angemeldeten Person (eigene Farbe aus der Pipette) |
| `src/lib/mindmap.js` | Listen für die Mindmap (Formen, Größen, Symbole, Farben) plus Prüf-Funktionen für den Server. Neue Form oder neues Symbol nur hier ergänzen. |
| `src/lib/server/chronik.js`, `src/lib/chronik.js` | Chronik: `eintragen()` auf dem Server, Sätze und Symbole für die Anzeige. Neue Änderungsart = Fall in `chronikSatz` plus Symbol. |
| `src/app.css` | Design: Farb-Variablen, Panels, Knöpfe, Formularfelder, Marken |

## Regeln

1. **Sicherheit:** Jede Aktion, die Daten ändert, prüft im Server-Code die Rechte (`rechte.js`). Nie nur im Browser prüfen. Auch jede `load`-Funktion einer geschützten Seite prüft selbst (wie `istAdmin` im Admin-Bereich). Texte von Nutzern nie mit `{@html}` ausgeben. JSON in API-Routen mit `leseJson()` lesen.
   Knoten nie per Kaskade löschen lassen: vorher `detachNodes()` aus `db.js` aufrufen (sonst „triggers nested too deep" bei tiefen Ästen).
   Remote-Funktionen (`*.remote.js`) müssen `locals.user` und die Rolle selbst prüfen; `route.id` ist dort nicht vertrauenswürdig.
   Externe Weiterleitungen brauchen in SvelteKit 3 `redirect(302, url, { external: ['https://…'] })`.
   **Mehrere Leute gleichzeitig:** Beim Speichern nur die Felder schicken, die wirklich geändert wurden (Aufgaben-Dialog, Mindmap: Ziehen und sein Rückgängig als `dx`/`dy`), oder den Stand beim Öffnen mitschicken (Mods: `stand`, Notizen: `version`, Abteilungen: `vorher_…`). Nie alle Felder aus einer alten Kopie zurückschreiben, sonst gehen Änderungen anderer still verloren.
   Formulare mit `use:enhance`, deren Felder aus den Daten vorbelegt sind: `update({ reset: false })`, sonst leert das Zurücksetzen die Felder.
2. **Design:** Block-Look wie ein Minecraft-Inventar, aber aufgeräumt: dunkler Stein-Hintergrund, helle Panels mit harter Kante (`border: 2px solid var(--rand)`, kleiner Radius, harte Schatten ohne Unschärfe), Pixel-Schrift (`--schrift-titel`, Pixelify Sans) nur für Überschriften, Knöpfe und Zahlen, sonst Inter (`--schrift`). Kein Mittelalter (kein Pergament, keine Wappen, keine Wörter wie Gilde oder Thronsaal).
   Vorhandene Klassen nutzen: `.panel` (heller Block), `.seitentitel` (weiße Überschrift auf dunklem Grund), `.reihe`, `.raster`, `.blass`, `.marke`, `.liste.punkte`; Knöpfe: `button` (grün, Hauptaktion), `.holz` (grau, Zweitaktion), `.gefahr` (rot, Löschen), `.leise` (ohne Rahmen), `.klein`. Filter-Knöpfe: `.umschalter`. Fehlermeldungen: `<p class="fehler">`. Hintergrund hinter Dialogen: `var(--abdunkeln)`. Schatten nur über `var(--schatten)` (Panels) und `var(--schatten-klein)` (Karten, Kacheln), Licht immer von oben links. Farben nur über die Variablen in `app.css` (`--gruen`, `--rot`, `--flaeche`, `--rand`, `--text` …), nie hart in Komponenten. Die alten Namen (`--pergament`, `--siegel`, `.pergament`, `.banner`) gibt es nur noch als Umleitung, nicht mehr verwenden.
3. **Sprache:** Oberfläche und Code-Kommentare auf Deutsch.
4. **Klein bleiben:** kein Framework-Wechsel, keine großen neuen Abhängigkeiten ohne Rückfrage.
5. **Testen:** `DEV_LOGIN=true npm run dev`, dann im Browser ausprobieren. `npm run build` muss ohne Fehler durchlaufen.
