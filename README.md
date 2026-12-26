# ⚒️ Werkbank

Die interne Plattform für unser Modpack-Team: Mindmaps, Aufgaben-Brett, Notizen, Bilder, Kalender, Mod-Liste und Abteilungen. Im Block-Look, angelehnt an das Minecraft-Inventar.
Anmeldung nur über Discord und nur mit Einladung.

## Was kann sie (Version 0.10)?

- **Anmeldung mit Discord.** Neue Leute brauchen einen Einladungslink vom Admin (gilt 7 Tage, nur einmal). Bots und Fremde kommen nicht rein.
- **Abteilungen** mit eigenem Block-Symbol (z. B. Allgemein, Design, Fantasy, Technik). Beitritt per Anfrage: ein Mitglied der Abteilung oder der Admin bestätigt. „Allgemein“ gehört allen.
- **Mindmaps** pro Abteilung, entweder *gemeinsam* (alle Mitglieder bearbeiten) oder *persönlich* (nur du bearbeitest, alle lesen). Änderungen der anderen erscheinen nach ein paar Sekunden von selbst.
- **Mindmap-Editor**: Doppelklick bearbeitet den Text, Rückgängig/Wiederholen (Strg+Z / Strg+Y), Formen, Farben, Größen und Symbole, Ideen per Ziehen an andere hängen, Äste einklappen, Kopieren/Einfügen (auch eingerückte Listen aus ChatGPT oder Claude), Suche. **Aufräumen ▾ → Ganze Karte neu anordnen** verteilt alle Ideen mit etwas Abstand neu; lange Ketten (Idee unter Idee unter Idee) werden dabei in Spalten gefaltet. Die eigene Farbe aus dem Farbwähler (Pipette) merkt sich die Werkbank pro Person. Die Hilfe-Tafel in der Karte zeigt alle Tastenkürzel.
- **Chronik**: Neben jeder Mindmap steht live, wer wann was gemacht hat (Idee angelegt, umbenannt, verschoben, umgefärbt, umgehängt, eingefügt, gelöscht). Auf der Abteilungsseite gibt es die Chronik aller Karten, auch gelöschter.
- **Aufgaben-Brett** (Offen / In Arbeit / Fertig) pro Abteilung und gesamt. Karten ziehen, Leuten zuweisen, Klick auf die Karte öffnet sie. Löschen darf, wer die Aufgabe angelegt hat (und der Admin).
- **Idee wird Aufgabe**: In der Mindmap eine Idee auswählen und „⛏️ Als Aufgabe“ klicken. Die Aufgabe landet im Brett der Abteilung, die Idee bekommt ein kleines ⛏️ (✅ wenn erledigt). Von der Aufgabe kommt man mit 🗺️ zurück zur Idee.
- **Notizen** pro Abteilung: einfache Textseiten für Regeln und Entscheidungen. Formatierung wie in Discord (`# Überschrift`, `- Punkt`, `- [ ] Häkchen`, `**fett**`, Links), mit Vorschau beim Schreiben. Speichern zwei Leute gleichzeitig, wird nichts still überschrieben: Die Seite fragt nach.
- **Bilder** pro Abteilung: Skizzen, Texturen, Screenshots. Hochladen per Knopf, Hineinziehen oder Strg+V, auch mehrere auf einmal und vom Handy. PNG, JPG, WebP und GIF. Große Fotos macht der Browser vorher kleiner, kleine Texturen bleiben unverändert und werden in harten Pixeln gezeigt. Angaben wie Ort und Kamera werden entfernt.
- **Kalender** für das ganze Team: feste Termine mit Uhrzeit oder ganztägig, auch über mehrere Tage und wiederkehrend (jede Woche, alle zwei Wochen, jeden Monat, jedes Jahr). Einzelne Tage einer Reihe lassen sich auf „fällt aus“ setzen. Die nächsten fünf Termine stehen auf der Übersicht. Alle Uhrzeiten sind deutsche Zeit, die Zeitumstellung ändert nichts.
- **Mod-Liste** für das ganze Team: Name, Version, Status (Geplant, Im Test, Drin, Raus), Link zu Modrinth oder CurseForge, GitHub-Repo, Abteilung, wer zuständig ist, eigene Kategorien (z. B. RPG, Technik, Quality of Life) und eine kurze Notiz. Beim Eintippen einer Kategorie schlägt die Werkbank die vorhandenen vor (auch bei anderer Schreibweise, Abkürzung oder Tippfehler), damit keine doppelten entstehen. Mit Filter nach Status, Abteilung und Kategorie und Suche.
- **Team-Seite** mit allen Mitgliedern und ihrer Stufe (Holz bis Diamant, nach erledigten Aufgaben).
- **Eigene KI verbinden**: Jede Person kann ihr Claude oder ChatGPT an die Werkbank hängen (🤖 oben rechts). Die KI liest dann Mindmaps, Aufgaben, Mods und Notizen, legt Aufgaben an, ändert sie und fügt Ideen in Mindmaps ein. Löschen kann sie nicht. Anleitung weiter unten.
- **Verlauf und Zurücknehmen**: Jede Änderung an Mindmaps und Aufgaben wird 90 Tage lang aufgehoben. Man kann einzelne Änderungen zurücknehmen, alles von einer Person oder ihrer KI in einem Zeitraum, oder eine ganze Karte auf einen früheren Stand setzen. Was andere danach gemacht haben, bleibt stehen. Auch das Zurücknehmen lässt sich zurücknehmen.
- **Admin-Bereich**: Einladungen erstellen, Abteilungen anlegen/ändern, Admins ernennen, Leute sperren (kommen auch mit neuer Einladung nicht mehr rein) und entsperren.
- **Plattform-Einstellungen** (🔧 oben rechts, getrennt vom Admin): KI-Zugang, Anmeldung, verbundene KIs. Nur für Leute aus `PLATTFORM_DISCORD_IDS`.

### Schutz gegen Bots und Unfug

- Ohne Einladung oder Eintrag in `ADMIN_DISCORD_IDS` oder `PLATTFORM_DISCORD_IDS` kommt niemand rein, auch nicht mit Discord-Konto.
- Einladungslinks gelten einmal und 7 Tage. Wer gesperrt wird, kommt auch mit neuem Link nicht zurück.
- Bremsen: höchstens 20 Login-Versuche pro Minute und IP, 120 Änderungen pro Minute und Person, 300 neue Aufgaben pro Tag und Person, 100 Karten pro Person, 100 neue Notiz-Seiten, 100 Bilder, 100 Termine und 200 neue Mods pro Tag und Person.
- KIs: ausgeschaltet, bis die Plattform-Betreuung sie einschaltet. Nur Claude und ChatGPT, jeweils nach Anmeldung und Zustimmung. Höchstens 100 Änderungen pro Stunde und 300 pro Tag und Person (einstellbar), kein Löschen. In der Chronik und im Verlauf steht 🤖 dabei.
- Bilder: höchstens 5 MB pro Bild, 500 pro Abteilung und 500 MB für alle zusammen (einstellbar unter 🔧). Der Server nimmt nur echte Bilddateien an (geprüft am Inhalt, kein SVG) und zeigt sie nur Angemeldeten.
- Links in Notizen, im Kalender und in der Mod-Liste gehen nur zu `http`/`https`-Adressen und öffnen sich in einem neuen Tab.
- Cookies nur über HTTPS und nur für genau diese Subdomain (`__Host-`), Content-Security-Policy, HSTS, keine Einbettung in fremde Seiten, keine Suchmaschinen.

### Wer darf was?

| | Ansehen | Bearbeiten |
|---|---|---|
| Allgemein | alle | alle |
| andere Abteilung | alle | Mitglieder der Abteilung + Admin (Beitritt auf Anfrage) |
| persönliche Mindmap | alle | nur Besitzer |
| Notizen einer Abteilung | alle | wie die Abteilung; löschen nur, wer die Seite angelegt hat, + Admin |
| Bilder einer Abteilung | alle | hochladen und Titel ändern wie die Abteilung; löschen nur, wer das Bild hochgeladen hat, + Admin |
| Kalender | alle | alle; löschen nur, wer den Termin eingetragen hat, + Admin |
| Mod-Liste | alle | alle; löschen nur, wer die Mod eingetragen hat, + Admin |
| Aufgaben | alle | wie die Abteilung; löschen nur, wer die Aufgabe angelegt hat (die eigenen immer), + Admin |
| Verlauf | alle | die eigenen Änderungen (und die der eigenen KI) zurücknehmen: jeder; eine gemeinsame Karte zurücksetzen: wer sie bearbeiten darf; sonst Admin |
| Admin-Bereich | Admin | Admin |
| Plattform-Einstellungen | nur `PLATTFORM_DISCORD_IDS` | nur `PLATTFORM_DISCORD_IDS` |

Eine KI darf nie mehr als die Person, der sie gehört.

Die Regeln stehen an einer Stelle: `src/lib/server/rechte.js`.

---

## Auf dem Hetzner-Server einrichten

Voraussetzung: Docker und Docker Compose sind installiert, und eine Subdomain (`project-10.jupp.xyz`) zeigt per DNS-A-Record auf den Server.

### 1. Discord-App anlegen (5 Minuten)

1. <https://discord.com/developers/applications> öffnen, **New Application**, Name z. B. „Werkbank“.
2. Links **OAuth2** öffnen.
3. **Client ID** kopieren, **Reset Secret** klicken und das **Client Secret** kopieren.
4. Unter **Redirects** eintragen: `https://project-10.jupp.xyz/auth/discord/callback` und speichern.

### 2. Eigene Discord-ID herausfinden

In Discord: Einstellungen > Erweitert > **Entwicklermodus** an. Dann Rechtsklick auf deinen Namen > **User-ID kopieren**.

### 3. Starten

```bash
git clone git@github.com:Juppxyz/project-10-werkbank.git werkbank
cd werkbank
cp .env.example .env
nano .env            # ORIGIN, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, ADMIN_DISCORD_IDS, PLATTFORM_DISCORD_IDS eintragen
nano Caddyfile       # Subdomain eintragen
docker compose up -d --build
```

Fertig. Unter `https://project-10.jupp.xyz` erscheint das Login. Du meldest dich als Erster an und bist Admin. Dann im **Admin-Bereich** Einladungen erstellen und per Discord verschicken.

> Läuft auf dem Server schon ein Reverse Proxy (nginx, Traefik, ...)? Dann den `caddy`-Block in `docker-compose.yml` löschen und den vorhandenen Proxy auf `127.0.0.1:3000` zeigen lassen. Wichtig: Der Proxy muss die echte Besucher-IP mitschicken, bei nginx mit `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` (sonst teilen sich alle Besucher eine Login-Bremse). Und er muss Anfragen bis 6 MB durchlassen, sonst klappt das Hochladen von Bildern nicht (nginx: `client_max_body_size 6m;`). Startest du die Werkbank ohne Docker, gehört `BODY_SIZE_LIMIT=6M` zu den Umgebungsvariablen.

### Updates einspielen

```bash
git pull
docker compose up -d --build
```

### KI-Zugang einschalten

1. In der `.env` auf dem Server die eigene Discord-ID eintragen: `PLATTFORM_DISCORD_IDS=123456789012345678`, dann `docker compose up -d`.
2. In der Werkbank oben rechts auf 🔧 und „KIs dürfen sich verbinden“ anhaken. Danach sehen alle oben rechts das 🤖 mit der Anleitung.

Ist etwas komisch: auf derselben Seite ausschalten, dann sind sofort alle KIs draußen. Unter „Was haben KIs geändert?“ kann man es zurücknehmen.

### Admin übergeben

1. Die neue Leitung meldet sich einmal an, dann im Admin-Bereich **Zum Admin**.
2. In der `.env` die eigene ID aus `ADMIN_DISCORD_IDS` nehmen und die der neuen Leitung eintragen. In `PLATTFORM_DISCORD_IDS` bleibt die eigene ID stehen. Dann `docker compose up -d`.
3. Die neue Leitung klickt im Admin-Bereich bei der alten auf **Admin entziehen**.

Danach hat die alte Leitung nur noch die Plattform-Einstellungen. Die neue kann diese Seite nicht öffnen, sich das Recht nicht geben und niemanden aus `PLATTFORM_DISCORD_IDS` sperren.

### Sicherung

Alle Daten, auch die Bilder, liegen in **einer Datei** (`werkbank.db`) im Docker-Volume `werkbank_data`. Zum Sichern:

```bash
docker compose exec werkbank node -e "require('better-sqlite3')('/data/werkbank.db').backup('/data/backup.db')"
docker compose cp werkbank:/data/backup.db ./werkbank-backup-$(date +%F).db
```

Die Datei `werkbank-backup-….db` dann irgendwo anders hin kopieren.

---

## Lokal ausprobieren (zum Weiterbauen)

Voraussetzung: [Node.js](https://nodejs.org) 22 oder neuer.

```bash
npm install
DEV_LOGIN=true npm run dev
```

Dann <http://localhost:5173> öffnen. Mit `DEV_LOGIN=true` gibt es auf der Login-Seite ein Namensfeld, man braucht also kein Discord. Die erste Person wird Admin. Das funktioniert nur, wenn die Seite über `localhost` aufgerufen wird, auf dem Server also nie (trotzdem dort nicht einschalten).

Für die Plattform-Einstellungen beim Ausprobieren: `DEV_LOGIN=true PLATTFORM_DISCORD_IDS=dev:Max npm run dev` und als „Max“ anmelden.

Unter Windows (PowerShell): `$env:DEV_LOGIN="true"; npm run dev`

## Die eigene KI verbinden

Geht erst, wenn der KI-Zugang eingeschaltet ist. Die Adresse steht in der Werkbank unter 🤖, zum Beispiel `https://project-10.jupp.xyz/mcp`.

- **Claude** (alle Abos, kostenlos nur ein eigener Connector): Einstellungen → Connectors → eigenen Connector hinzufügen, Adresse eintragen, verbinden, mit Discord anmelden, zustimmen.
- **ChatGPT**: Im Browser unter `chatgpt.com/plugins` auf das Plus und einen eigenen MCP-Server hinzufügen. Laut OpenAI gehen lesen und schreiben nur mit Business, Enterprise und Edu, mit Pro nur lesen, kostenlos gar nicht (Stand Dezember 2026).

Dann zum Beispiel: „Lies in der Werkbank die Mindmap Drachen und leg für die fünf wichtigsten Ideen Aufgaben an.“ Die Technik dahinter heißt MCP (Model Context Protocol).

## Mit KI weiterbauen

In `CLAUDE.md` steht eine Kurzanleitung für Claude/ChatGPT: wo was liegt und welche Regeln gelten. Gib sie deiner KI am Anfang mit.
