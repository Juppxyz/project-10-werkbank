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
| `src/hooks.server.js` | Login-Pflicht für alle Seiten, Admin-Schutz, Schreib-Bremse, Größe der Anfragen (256 KB, nur Bilder mehr), Sicherheits-Header. Prüft `event.route.id`, nicht die rohe URL. |
| `src/routes/auth/` | Discord-Login (und Dev-Login, nur mit `DEV_LOGIN=true`) |
| `src/routes/api/` | JSON-Schnittstellen für Mindmap und Aufgaben |
| `src/routes/a/[slug]/` | Seite einer Abteilung (Mindmaps, Aufgaben, Notizen, Bilder) |
| `src/routes/a/[slug]/notizen/` | Notizen einer Abteilung. Beim Speichern zählt `version` hoch, damit niemand still überschrieben wird. |
| `src/routes/a/[slug]/bilder/`, `src/lib/bilder.js`, `src/lib/server/bilder.js`, `src/routes/bild/[id]/` | Bilder einer Abteilung. `lib/bilder.js` verkleinert im Browser und baut die Vorschau, `lib/server/bilder.js` prüft den Inhalt und übernimmt nur, was zum Bild gehört, `routes/bild/[id]` liefert aus. Die Bilder liegen in der Datenbank (`bild_daten`), damit sie in jeder Sicherung sind. Nie dem Dateinamen oder dem gemeldeten Typ glauben, nie SVG zulassen. |
| `src/routes/kalender/`, `src/lib/termine.js`, `src/lib/server/termine.js` | Gemeinsamer Kalender. Tage und Uhrzeiten sind Texte in deutscher Zeit (`2026-12-31`, `19:30`) und werden nie über `Date` in Ortszeit umgerechnet. Ein wiederkehrender Termin ist eine Zeile, die Tage rechnet `vorkommen()` aus; einzelne Ausfälle stehen in `termin_ausfall`. Beim Speichern zählt `version` hoch wie bei den Notizen. |
| `src/routes/mods/` | Mod-Liste (eine Liste für alle) mit Kategorien. Eine Kategorie entsteht beim Speichern einer Mod und verschwindet, wenn keine Mod sie mehr hat. Beim Speichern schickt der Dialog `stand` (updated_at beim Öffnen) mit, damit niemand still eine neuere Änderung überschreibt. |
| `src/lib/mods.js` | Status der Mods und Prüfung von Links (`sichererLink`: nur http/https). Jeder Link, den Nutzer eingeben, geht hier durch. Kategorien: `kategorieSchluessel` entscheidet, was als doppelt gilt (Groß/klein, Leerzeichen, Satzzeichen egal, ß = ss, ä = ae). Der Schlüssel steht in der Datenbank: wer die Regel ändert, braucht eine Migration. `passendeKategorien` liefert die Vorschläge. |
| `src/lib/notiz.js`, `src/lib/components/Notiz.svelte` | Formatierung der Notizen (Überschrift, Punkte, Häkchen, fett, Links). Zerlegt den Text in Teile und zeigt sie als normale Elemente, nie als HTML. Neue Formatierung nur hier ergänzen, und jedes Regex-Muster begrenzen (`{1,300}`), damit lange Zeilen den Server nicht ausbremsen. |
| `src/lib/server/karten.js`, `src/lib/server/aufgaben.js` | Regeln zum Laden, Anlegen und Ändern von Ideen und Aufgaben. Browser und KI benutzen dieselben Funktionen, damit für beide dasselbe gilt. |
| `src/lib/ideenliste.js`, `src/lib/einpassen.js` | Eingerückte Liste in Ideen umwandeln; freien Platz für neue Ideen auf der Karte suchen |
| `src/routes/admin/` | Admin-Bereich (nur Admin) |
| `src/routes/plattform/`, `src/lib/server/einstellungen.js` | Plattform-Einstellungen: KI-Zugang, Anmeldung. Nur für `PLATTFORM_DISCORD_IDS` aus der `.env` (`istPlattform` in `auth.js`), **unabhängig von der Admin-Rolle**. Das Recht nie in der Datenbank speichern oder über die Oberfläche vergeben. Neue Einstellung = Zeile in `einstellungen.js`. |
| `src/routes/verlauf/`, `src/routes/api/verlauf/`, `src/lib/server/verlauf.js`, `rueckbau.js` | Verlauf: alte Änderungen ansehen und zurücknehmen, ohne die Arbeit anderer mitzureißen. `verlauf.js` liest die Auswahl und baut die Liste, `rueckbau.js` rechnet aus, was zurückgeht und was stehen bleibt. |
| `src/lib/server/mitschrift.js`, `akteur.js` | Schreiben den Verlauf: Trigger in der Datenbank merken sich jede Änderung an Ideen, Aufgaben und Karten, `akteur.js` weiß, wer es war und ob es über eine KI kam. |
| `src/routes/mcp/`, `src/lib/server/mcp/` | KI-Zugang (MCP): `protokoll.js` spricht mit Claude und ChatGPT, `werkzeuge.js` ist die Liste der Werkzeuge, `pruefen.js` prüft die Eingaben |
| `src/routes/ki/`, `src/lib/server/ki.js` | Eigene KI verbinden und trennen (Anmeldung nach OAuth), feste Liste erlaubter Dienste, Mengen-Bremse |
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
   **Verlauf:** Neue Spalte in `nodes`, `tasks` oder `maps`? In `ARTEN` (`mitschrift.js`) eintragen, sonst lässt sie sich nicht zurücknehmen. Neue Karten, Personen und Abteilungen bekommen ihre Nummer von `naechsteNummer()`, damit eine alte Nummer nie neu vergeben wird. Was nicht in den Verlauf soll (z. B. wenn der Admin eine Person entfernt), läuft in `ohneMitschrift()` aus `akteur.js`.
   **KI-Werkzeuge** (`mcp/werkzeuge.js`): Es gibt absichtlich keins zum Löschen, das bleibt so. Ändern nur über die Funktionen in `aufgaben.js`/`karten.js` (die prüfen die Rechte), mit `schreibt: true` und `menge`, damit die Bremse greift. Neue Rückkehr-Adressen in `ki.js` nur für bekannte Dienste, nie freie Muster.
   **Fremde Seiten:** Den Schutz gegen fremde Formulare macht `vonFremderSeite` in `hooks.server.js` (der eingebaute ist in `vite.config.js` aus, weil die KIs sonst nicht durchkommen). Nicht entfernen. Neue Adressen ohne Anmeldung nur mit gutem Grund in `PUBLIC_ROUTES` oder `KI_ROUTEN`.
   Externe Weiterleitungen brauchen in SvelteKit 3 `redirect(302, url, { external: ['https://…'] })`.
   **Mehrere Leute gleichzeitig:** Beim Speichern nur die Felder schicken, die wirklich geändert wurden (Aufgaben-Dialog, Mindmap: Ziehen und sein Rückgängig als `dx`/`dy`), oder den Stand beim Öffnen mitschicken (Mods: `stand`, Notizen und Termine: `version`, Abteilungen: `vorher_…`). Nie alle Felder aus einer alten Kopie zurückschreiben, sonst gehen Änderungen anderer still verloren.
   Formulare mit `use:enhance`, deren Felder aus den Daten vorbelegt sind: `update({ reset: false })`, sonst leert das Zurücksetzen die Felder.
2. **Design:** Block-Look wie ein Minecraft-Inventar, aber aufgeräumt: dunkler Stein-Hintergrund, helle Panels mit harter Kante (`border: 2px solid var(--rand)`, kleiner Radius, harte Schatten ohne Unschärfe), Pixel-Schrift (`--schrift-titel`, Pixelify Sans) nur für Überschriften, Knöpfe und Zahlen, sonst Inter (`--schrift`). Kein Mittelalter (kein Pergament, keine Wappen, keine Wörter wie Gilde oder Thronsaal).
   Vorhandene Klassen nutzen: `.panel` (heller Block), `.seitentitel` (weiße Überschrift auf dunklem Grund), `.reihe`, `.raster`, `.blass`, `.marke`, `.liste.punkte`; Knöpfe: `button` (grün, Hauptaktion), `.holz` (grau, Zweitaktion), `.gefahr` (rot, Löschen), `.leise` (ohne Rahmen), `.klein`. Filter-Knöpfe: `.umschalter`. Fehlermeldungen: `<p class="fehler">`. Hintergrund hinter Dialogen: `var(--abdunkeln)`. Schatten nur über `var(--schatten)` (Panels) und `var(--schatten-klein)` (Karten, Kacheln), Licht immer von oben links. Farben nur über die Variablen in `app.css` (`--gruen`, `--rot`, `--flaeche`, `--rand`, `--text` …), nie hart in Komponenten. Die alten Namen (`--pergament`, `--siegel`, `.pergament`, `.banner`) gibt es nur noch als Umleitung, nicht mehr verwenden.
3. **Sprache:** Oberfläche und Code-Kommentare auf Deutsch.
4. **Klein bleiben:** kein Framework-Wechsel, keine großen neuen Abhängigkeiten ohne Rückfrage.
5. **Testen:** `DEV_LOGIN=true npm run dev`, dann im Browser ausprobieren. `npm run build` muss ohne Fehler durchlaufen.
