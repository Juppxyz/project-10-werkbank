<!--
	Mindmap: Ideen sammeln, verbinden, gestalten.
	Bedienung (Kurzfassung, die ausführliche Hilfe steckt hinter dem ?-Knopf):
	- Hintergrund ziehen = Karte verschieben, Mausrad = zoomen
	- Idee ziehen = Idee samt Ast verschieben; auf eine andere Idee fallen lassen = dort anhängen
	- Doppelklick auf eine Idee = Text bearbeiten, Doppelklick auf den Hintergrund = neue Idee
	- Tasten: Tab = Unteridee, Strg+Enter = Nachbaridee, Enter/F2 = bearbeiten, Entf = löschen,
	  Pfeile = Auswahl wandern, Leertaste = Ast ein-/ausklappen, Strg+Z / Strg+Y = rückgängig / wiederholen,
	  Strg+C / Strg+V = kopieren / einfügen (auch Listen aus ChatGPT oder Claude!), Strg+D = duplizieren
	- F oder Knopf ⛶ = Vollbild (Browser-Vollbild; wo das nicht geht, füllt die Karte das Fenster)
-->
<script>
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { SvelteMap } from 'svelte/reactivity';
	import { FORMEN, GROESSEN, SYMBOLE, FARBEN } from '../mindmap.js';
	import { anordnen } from '../anordnen.js';

	/**
	 * onDaten: wird mit jeder Antwort vom Server aufgerufen (z. B. für die Chronik daneben).
	 * darfAufgaben: darf aus Ideen Aufgaben machen (Mitglied der Abteilung).
	 * startIdee: diese Idee beim Öffnen auswählen und ins Bild holen (z. B. vom Aufgaben-Brett aus).
	 * eigeneFarbe: die zuletzt mit der Pipette gewählte Farbe dieser Person (wird gespeichert).
	 */
	let { mapId, initialNodes, canEdit, onDaten = null, darfAufgaben = false, startIdee = null, eigeneFarbe = null } = $props();

	const ABLAGE = 'werkbank-mindmap-ablage'; // eigene Zwischenablage im Browser (behält Formen und Farben)
	const groesse = Object.fromEntries(GROESSEN.map((g) => [g.id, g.faktor]));

	// svelte-ignore state_referenced_locally
	let nodes = $state(structuredClone(initialNodes));
	let view = $state({ x: 0, y: 0, scale: 1 });
	let selectedId = $state(null);
	let editingId = $state(null);
	let editText = $state('');
	let meldung = $state(null); // { text, art: 'fehler' | 'ok' }
	let offen = $state(null); // welches Aufklapp-Menü offen ist
	let hilfeOffen = $state(false);
	let suche = $state('');
	let trefferNr = $state(-1);
	let gleiten = $state(false); // kurz weiche Bewegung beim Neu-Anordnen
	// svelte-ignore state_referenced_locally
	let meineFarbe = $state(eigeneFarbe); // eigene Farbe aus der Pipette, bleibt für die nächsten Besuche
	let zielId = $state(null); // Idee, an die beim Loslassen angehängt wird
	let flaeche;
	let editor;
	let suchfeld;
	let vollbild = $state(false); // Mindmap füllt den ganzen Bildschirm
	let busy = 0; // laufende Speichervorgänge: währenddessen nicht vom Server überschreiben
	let stand = 0; // zählt eigene Änderungen; veraltete Antworten vom Server werden verworfen

	const byId = $derived(new Map(nodes.map((n) => [n.id, n])));
	const root = $derived(nodes.find((n) => n.parent_id == null));
	const selected = $derived(selectedId != null ? byId.get(selectedId) : null);
	const kinderMap = $derived.by(() => {
		const m = new Map();
		for (const n of nodes) if (n.parent_id != null) (m.get(n.parent_id) ?? m.set(n.parent_id, []).get(n.parent_id)).push(n.id);
		return m;
	});

	// ---------- Ein- und Ausklappen ----------
	// Wer bearbeiten darf, speichert das Einklappen für alle. Wer nur liest, klappt nur bei sich.
	const lokalZu = new SvelteMap();
	const istZu = (n) => (lokalZu.has(n.id) ? lokalZu.get(n.id) : !!n.collapsed);
	const hatKinder = (n) => (kinderMap.get(n.id)?.length ?? 0) > 0;
	const versteckt = $derived.by(() => {
		const set = new Set();
		const rein = (id) => {
			for (const k of kinderMap.get(id) ?? []) if (!set.has(k)) { set.add(k); rein(k); }
		};
		for (const n of nodes) if (istZu(n)) rein(n.id);
		return set;
	});
	const sichtbar = $derived(nodes.filter((n) => !versteckt.has(n.id)));

	// ---------- Suche ----------
	const treffer = $derived.by(() => {
		const s = suche.trim().toLowerCase();
		if (!s) return [];
		return nodes.filter((n) => n.text.toLowerCase().includes(s)).sort((a, b) => a.y - b.y || a.x - b.x);
	});
	const trefferIds = $derived(new Set(treffer.map((n) => n.id)));

	// ---------- Rückgängig / Wiederholen ----------
	// Jeder Eintrag kennt zwei Wege: zurueck() und vor(). Beide liefern true, wenn es geklappt hat.
	// Wird eine gelöschte Idee zurückgeholt, bekommt sie eine neue Nummer: „alias" merkt sich alt -> neu.
	let verlauf = $state.raw([]);
	let zukunft = $state.raw([]);
	let verlaufArbeitet = $state(false);
	const alias = new Map();
	const echt = (id) => {
		for (let i = 0; i < 1000 && alias.has(id); i++) id = alias.get(id);
		return id;
	};

	function merken(eintrag) {
		verlauf = [...verlauf.slice(-99), eintrag];
		zukunft = [];
	}

	// Warum der letzte Schritt nicht ging (Antwort vom Server oder eigener Hinweis)
	let letzterFehler = null;
	const geht_nicht = (grund) => ((letzterFehler = grund), false);
	// Läuft gerade noch das Speichern eines Textes? Dann erst das abwarten, sonst wird der falsche Schritt rückgängig gemacht.
	let textSpeichert = null;

	/** Einen Schritt rückgängig machen (richtung = 'zurueck') oder wiederholen ('vor'). */
	async function schritt(richtung) {
		if (verlaufArbeitet || !canEdit || editingId != null) return;
		verlaufArbeitet = true;
		try {
			if (textSpeichert) await textSpeichert;
			const zurueck = richtung === 'zurueck';
			const e = (zurueck ? verlauf : zukunft).at(-1);
			if (!e) return;
			if (zurueck) verlauf = verlauf.slice(0, -1);
			else zukunft = zukunft.slice(0, -1);
			letzterFehler = null;
			const ergebnis = await e[richtung]();
			if (ergebnis === 'abbruch') {
				// selbst abgebrochen: Schritt bleibt, wo er war
				if (zurueck) verlauf = [...verlauf, e];
				else zukunft = [...zukunft, e];
			} else if (ergebnis) {
				if (zurueck) zukunft = [...zukunft, e];
				else verlauf = [...verlauf, e];
				zeige(`${zurueck ? '↩️' : '↪️'} ${e.name} ${zurueck ? 'rückgängig gemacht' : 'wiederholt'}`, 'ok');
			} else {
				zeige(`„${e.name}" ließ sich nicht ${zurueck ? 'rückgängig machen' : 'wiederholen'}${letzterFehler ? `: ${letzterFehler}` : '.'}`);
			}
		} finally {
			verlaufArbeitet = false;
			// Ein Knopf, der gerade gesperrt wurde, verliert den Fokus: zurück auf die Karte, damit Strg+Z weiter geht
			await tick();
			if (!editor?.contains(document.activeElement) || document.activeElement?.disabled) flaeche?.focus({ preventScroll: true });
		}
	}
	const zurueck = () => schritt('zurueck');
	const wiederholen = () => schritt('vor');

	// Gegen gedrückt gehaltene Tasten und Doppelklicks: diese Aktionen laufen nie zweimal gleichzeitig
	let sperre = false;
	async function einmal(fn) {
		if (sperre) return;
		sperre = true;
		try { await fn(); } finally { sperre = false; }
	}

	// ---------- Server ----------
	onMount(() => {
		// Karte mittig ausrichten
		const r = flaeche.getBoundingClientRect();
		view = { x: r.width / 2 - (root?.x ?? 0), y: r.height / 2 - (root?.y ?? 0), scale: 1 };
		const start = startIdee != null ? byId.get(Number(startIdee)) : null;
		if (start) {
			for (let p = byId.get(start.parent_id); p; p = byId.get(p.parent_id)) if (istZu(p)) lokalZu.set(p.id, false);
			selectedId = start.id;
			insBild(start, true);
			// Die Karte samt Werkzeugleiste ins Bild holen (sie steht weiter unten auf der Seite)
			setTimeout(() => editor.scrollIntoView({ block: 'start' }));
		}
		const timer = setInterval(aktualisieren, 4000);
		// Ändert sich die Größe der Fläche (Vollbild, Fenster, Chronik auf/zu), bleibt der Punkt in der Mitte stehen.
		let groesseVorher = { w: r.width, h: r.height };
		const beobachter = new ResizeObserver(() => {
			const jetzt = flaeche.getBoundingClientRect();
			view = { ...view, x: view.x + (jetzt.width - groesseVorher.w) / 2, y: view.y + (jetzt.height - groesseVorher.h) / 2 };
			groesseVorher = { w: jetzt.width, h: jetzt.height };
		});
		beobachter.observe(flaeche);
		// Vollbild per Esc oder Browser beendet? Dann Zustand angleichen.
		const vollbildGeaendert = () => (vollbild = document.fullscreenElement === editor);
		document.addEventListener('fullscreenchange', vollbildGeaendert);
		return () => {
			clearInterval(timer);
			beobachter.disconnect();
			document.removeEventListener('fullscreenchange', vollbildGeaendert);
			if (document.fullscreenElement === editor) document.exitFullscreen?.().catch(() => {});
		};
	});

	// ---------- Vollbild ----------
	async function vollbildUmschalten() {
		offen = null;
		if (document.fullscreenElement === editor) return document.exitFullscreen().catch(() => {});
		if (!vollbild && editor.requestFullscreen) {
			try {
				await editor.requestFullscreen({ navigationUI: 'hide' });
				flaeche.focus({ preventScroll: true });
				return; // der Rest passiert in „fullscreenchange"
			} catch {
				/* Browser erlaubt kein echtes Vollbild (z. B. iPhone): dann wenigstens das ganze Fenster füllen */
			}
		}
		vollbild = !vollbild;
		flaeche.focus({ preventScroll: true });
	}

	async function aktualisieren(erzwingen = false) {
		if (!erzwingen && (drag || editingId != null || busy > 0 || document.hidden)) return;
		const vorher = stand;
		try {
			const res = await fetch(`/api/karten/${mapId}`);
			const data = res.ok ? await res.json() : null;
			// nur übernehmen, wenn sich lokal in der Zwischenzeit nichts geändert hat
			if (data && stand === vorher && !drag && editingId == null && busy === 0) {
				nodes = data.nodes;
				onDaten?.(data);
				if (selectedId != null && !data.nodes.some((n) => n.id === selectedId)) selectedId = null;
				auswahlSichtbarMachen();
			}
		} catch {
			/* offline? beim nächsten Mal wieder */
		}
	}

	let meldungTimer;
	function zeige(text, art = 'fehler') {
		meldung = { text, art };
		clearTimeout(meldungTimer);
		meldungTimer = setTimeout(() => (meldung = null), art === 'ok' ? 2200 : 4500);
	}

	async function senden(body) {
		busy++;
		stand++;
		let ergebnis = null;
		try {
			const res = await fetch(`/api/karten/${mapId}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (res.ok) {
				ergebnis = await res.json();
				nodes = ergebnis.nodes;
				onDaten?.(ergebnis);
			} else {
				const info = await res.json().catch(() => null);
				letzterFehler = info?.message || (res.status === 429 ? 'Langsam! Zu viele Änderungen.' : res.status === 413 ? 'Zu groß für eine Anfrage.' : 'Speichern fehlgeschlagen');
				zeige(letzterFehler);
			}
		} catch {
			letzterFehler = 'Keine Verbindung zum Server.';
			zeige(letzterFehler);
		}
		busy--;
		// nach einem Fehler den echten Stand vom Server holen
		if (!ergebnis && busy === 0) aktualisieren(true);
		return ergebnis;
	}

	// ---------- Aufgabe aus einer Idee ----------
	const zurAufgabe = (n) => `/a/${n.task_slug}/aufgaben?aufgabe=${n.task_id}`;

	/** Aus der ausgewählten Idee eine Aufgabe machen (oder zur vorhandenen springen). */
	async function aufgabeMachen(n = selected) {
		if (!n) return;
		if (n.task_id) return goto(zurAufgabe(n));
		if (!darfAufgaben) return zeige('Aufgaben anlegen dürfen nur Mitglieder der Abteilung.');
		busy++;
		try {
			const res = await fetch('/api/aufgaben', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ node_id: n.id })
			});
			const info = await res.json().catch(() => null);
			if (!res.ok) return zeige(info?.message || (res.status === 429 ? 'Langsam! Zu viele Änderungen.' : 'Hat nicht geklappt.'));
			zeige(info.schonDa ? '⛏️ Dazu gibt es schon eine Aufgabe.' : '⛏️ Aufgabe angelegt. Sie steht unter „Offen“.', 'ok');
		} catch {
			zeige('Keine Verbindung zum Server.');
		} finally {
			busy--;
		}
		await aktualisieren(true);
	}

	// ---------- Ast-Helfer ----------
	/** Der Knoten selbst und alles darunter (Eltern immer vor ihren Kindern). */
	function nachfahren(id) {
		const out = [id];
		for (let i = 0; i < out.length; i++) for (const k of kinderMap.get(out[i]) ?? []) out.push(k);
		return out;
	}

	const FELDER = ['text', 'x', 'y', 'color', 'shape', 'size', 'icon', 'collapsed'];

	/** Momentaufnahme eines Astes, z. B. um ihn nach dem Löschen zurückzuholen. */
	function schnappschuss(id) {
		const n = byId.get(id);
		if (!n) return null;
		return {
			parent: n.parent_id,
			nodes: nachfahren(id).map((i) => {
				const k = byId.get(i);
				// task_id: beim Rückgängig-Machen hängt der Server die Aufgabe wieder an die Idee
				const eintrag = { key: i, parent: i === id ? null : k.parent_id, task_id: k.task_id ?? null };
				for (const f of FELDER) eintrag[f] = k[f];
				return eintrag;
			})
		};
	}

	/** Passt ein Ast in eine einzige Anfrage zum Zurückholen? (Server: höchstens 500 Ideen und begrenzte Größe) */
	const rueckholbar = (snap) => snap.nodes.length <= 500 && new TextEncoder().encode(JSON.stringify(snap.nodes)).length < 200_000;

	/** Gelöschten Ast zurückholen. Die neuen Nummern werden in „alias" vermerkt. */
	async function zurueckholen(snap) {
		if (!snap) return false;
		if (!byId.has(echt(snap.parent))) return geht_nicht('Die Idee darüber gibt es nicht mehr.');
		if (!rueckholbar(snap)) return geht_nicht('So viele Ideen auf einmal lassen sich nicht zurückholen.');
		const res = await senden({ op: 'einsetzen', parent_id: echt(snap.parent), nodes: snap.nodes, grund: 'rueckgaengig' });
		if (!res) return false;
		for (const [alt, neu] of Object.entries(res.ids)) alias.set(Number(alt), neu);
		return true;
	}

	/**
	 * Darf ein Ast jetzt gelöscht werden? Hat er inzwischen mehr Ideen als „erwartet"
	 * (z. B. weil andere etwas darunter gehängt haben), wird nachgefragt.
	 */
	function astLoeschenOk(snaps, erwartet) {
		const jetzt = snaps.reduce((s, x) => s + x.nodes.length, 0);
		if (jetzt <= erwartet) return true;
		const erster = byId.get(snaps[0].nodes[0].key);
		return confirm(
			`„${erster?.text ?? '…'}" hat inzwischen ${jetzt - erwartet} weitere ${jetzt - erwartet === 1 ? 'Idee' : 'Ideen'} darunter, vielleicht auch von anderen.\nTrotzdem alles löschen?`
		);
	}

	/** Verlaufseintrag für neu entstandene Ideen (neu, eingefügt, dupliziert). anzahl = so viele Ideen sind dabei entstanden. */
	function merkeNeu(ids, name, anzahl = ids.length) {
		let snaps = [];
		merken({
			name,
			ids,
			frisch: true, // gleich danach benennen zählt noch zum Anlegen
			async zurueck() {
				const neu = ids.map((id) => schnappschuss(echt(id)));
				if (neu.some((s) => !s)) return geht_nicht('Die Idee gibt es nicht mehr.');
				if (!astLoeschenOk(neu, anzahl)) return 'abbruch';
				snaps = neu;
				for (const s of snaps) if (!(await senden({ op: 'delete', id: s.nodes[0].key }))) return false;
				if (ids.map(echt).includes(selectedId)) selectedId = null;
				return true;
			},
			async vor() {
				for (const s of snaps) if (!(await zurueckholen(s))) return false;
				return true;
			}
		});
	}

	/** Verlaufseintrag für geänderte Felder einer Idee (Text, Farbe, Form …). */
	function merkeAenderung(id, vorher, nachher, name) {
		merken({
			name,
			zurueck: async () => (byId.has(echt(id)) ? !!(await senden({ op: 'update', id: echt(id), ...vorher })) : geht_nicht('Die Idee gibt es nicht mehr.')),
			vor: async () => (byId.has(echt(id)) ? !!(await senden({ op: 'update', id: echt(id), ...nachher })) : geht_nicht('Die Idee gibt es nicht mehr.'))
		});
	}

	/** Verlaufseintrag für verschobene Ideen. */
	/** extra: bei „Neu anordnen“ { grund, start_id }, damit auch Rückgängig richtig in der Chronik steht. */
	function merkeBewegung(vorher, nachher, name, extra = {}) {
		const grund = extra.grund ? { grund: extra.grund, start_id: echt(extra.start_id) } : {};
		const schicke = (liste) => senden({ op: 'move', ...grund, nodes: liste.map((p) => ({ id: echt(p.id), x: p.x, y: p.y })) });
		merken({ name, zurueck: async () => !!(await schicke(vorher)), vor: async () => !!(await schicke(nachher)) });
	}

	// ---------- Ziehen & Zoomen ----------
	let drag = $state.raw(null);

	function zuWelt(clientX, clientY) {
		const r = flaeche.getBoundingClientRect();
		return { x: (clientX - r.left - view.x) / view.scale, y: (clientY - r.top - view.y) / view.scale };
	}

	// Auswahl vor einem Klick auf den Hintergrund merken (für „Doppelklick = Idee am ausgewählten Knoten")
	let vorherAuswahl = null;

	function hintergrundDown(e) {
		if (e.button !== 0) return;
		vorherAuswahl = selectedId != null ? { id: selectedId, t: e.timeStamp } : vorherAuswahl;
		selectedId = null;
		drag = { art: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
		flaeche.setPointerCapture(e.pointerId);
	}

	function knotenDown(e, n) {
		if (e.button !== 0 || editingId === n.id) return;
		e.stopPropagation();
		offen = null;
		flaeche.focus({ preventScroll: true }); // ohne Scrollen, sonst rutscht der Knoten unter der Maus weg
		selectedId = n.id;
		if (!canEdit) return;
		const ids = nachfahren(n.id);
		drag = {
			art: 'knoten', sx: e.clientX, sy: e.clientY, moved: false, pointerId: e.pointerId,
			ids: new Set(ids),
			start: ids.map((id) => ({ id, x: byId.get(id).x, y: byId.get(id).y }))
		};
		// Zeiger erst festhalten, wenn wirklich gezogen wird (sonst landet ein Doppelklick beim Hintergrund)
	}

	function move(e) {
		if (!drag) return;
		// Maustaste schon draußen losgelassen? Dann jetzt beenden, sonst klebt die Idee am Zeiger.
		if (e.buttons === 0 && e.pointerType === 'mouse') { up(); return; }
		const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
		if (drag.art === 'pan') {
			view.x = drag.vx + dx;
			view.y = drag.vy + dy;
		} else {
			if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 3) {
				drag.moved = true;
				try { flaeche.setPointerCapture(drag.pointerId); } catch { /* Zeiger schon weg */ }
			}
			if (!drag.moved) return;
			for (const s of drag.start) {
				const n = byId.get(s.id);
				if (n) { n.x = s.x + dx / view.scale; n.y = s.y + dy / view.scale; }
			}
			// Liegt unter dem Mauszeiger eine andere Idee? Dann wird dort angehängt.
			const unter = document.elementsFromPoint(e.clientX, e.clientY)
				.map((el) => el.closest?.('.knoten'))
				.find((el) => el && !drag.ids.has(Number(el.dataset.id)));
			zielId = unter ? Number(unter.dataset.id) : null;
		}
	}

	async function up() {
		const d = drag;
		drag = null;
		const ziel = zielId;
		zielId = null;
		if (d?.art !== 'knoten' || !d.moved) return;
		const nachher = d.start.map((s) => ({ id: s.id, x: byId.get(s.id)?.x ?? s.x, y: byId.get(s.id)?.y ?? s.y }));
		const n = byId.get(d.start[0].id);
		// Beim Ziehen nur die Verschiebung (dx/dy) schicken, keine festen Plätze: die Karte hier kann ein paar
		// Sekunden alt sein, und sonst rutschen Unterideen, die jemand anderes gerade verschoben hat, zurück.
		const dx = nachher[0].x - d.start[0].x, dy = nachher[0].y - d.start[0].y;
		// f = 1: hin, f = -1: zurück (Rückgängig). Erst beim Schicken bauen, damit echt() neue Nummern findet.
		const um = (f) => d.start.map((s) => ({ id: echt(s.id), dx: f * dx, dy: f * dy }));
		if (ziel != null && n && n.parent_id != null && ziel !== n.parent_id) {
			// Umhängen: erst den neuen Elternteil setzen, dann die Positionen speichern
			const altParent = n.parent_id;
			const umhaengen = async (parent, nodes) =>
				!!(await senden({ op: 'update', id: echt(n.id), parent_id: echt(parent) })) &&
				!!(await senden({ op: 'move', nodes }));
			if (await umhaengen(ziel, um(1))) {
				// Rückgängig/Wiederholen schieben auch nur um die eigene Verschiebung zurück bzw. wieder hin
				merken({ name: 'Umhängen', zurueck: () => umhaengen(altParent, um(-1)), vor: () => umhaengen(ziel, um(1)) });
				zeige(`🪢 an „${byId.get(ziel)?.text ?? '…'}" gehängt`, 'ok');
				auswahlSichtbarMachen(); // auf eine eingeklappte Idee gezogen? Dann diese auswählen
			}
			return;
		}
		if (await senden({ op: 'move', nodes: um(1) }))
			merken({ name: 'Verschieben', zurueck: async () => !!(await senden({ op: 'move', nodes: um(-1) })), vor: async () => !!(await senden({ op: 'move', nodes: um(1) })) });
	}

	function zoomUm(faktor, mx, my) {
		const neu = Math.min(2.5, Math.max(0.2, view.scale * faktor));
		view = { scale: neu, x: mx - ((mx - view.x) * neu) / view.scale, y: my - ((my - view.y) * neu) / view.scale };
	}

	function wheel(e) {
		e.preventDefault();
		const r = flaeche.getBoundingClientRect();
		zoomUm(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
	}

	function zoomMitte(faktor) {
		const r = flaeche.getBoundingClientRect();
		zoomUm(faktor, r.width / 2, r.height / 2);
	}

	function zentrieren() {
		const r = flaeche.getBoundingClientRect();
		view = { x: r.width / 2 - (root?.x ?? 0), y: r.height / 2 - (root?.y ?? 0), scale: 1 };
	}

	function messen(id) {
		const el = flaeche?.querySelector(`[data-id="${id}"]`);
		return el ? { w: el.offsetWidth, h: el.offsetHeight } : { w: 120, h: 44 };
	}

	/** Zoom und Ausschnitt so wählen, dass die Ideen (standard: alle sichtbaren) hineinpassen. maxScale: höchstens so weit hineinzoomen. */
	function allesZeigen(liste = sichtbar, maxScale = 1.5) {
		if (!liste.length) return;
		let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
		for (const n of liste) {
			const { w, h } = messen(n.id);
			x1 = Math.min(x1, n.x - w / 2); x2 = Math.max(x2, n.x + w / 2);
			y1 = Math.min(y1, n.y - h / 2); y2 = Math.max(y2, n.y + h / 2);
		}
		const r = flaeche.getBoundingClientRect();
		const scale = Math.min(maxScale, Math.max(0.2, Math.min((r.width - 60) / (x2 - x1), (r.height - 60) / (y2 - y1))));
		view = { scale, x: r.width / 2 - ((x1 + x2) / 2) * scale, y: r.height / 2 - ((y1 + y2) / 2) * scale };
	}

	/** Idee ins Bild holen, falls sie gerade außerhalb liegt. */
	function insBild(n, immer = false) {
		const r = flaeche.getBoundingClientRect();
		const sx = n.x * view.scale + view.x, sy = n.y * view.scale + view.y;
		if (immer || sx < 60 || sy < 40 || sx > r.width - 60 || sy > r.height - 40)
			view = { ...view, x: r.width / 2 - n.x * view.scale, y: r.height / 2 - n.y * view.scale };
	}

	// ---------- Bearbeiten ----------
	/** Ein freier Platz für eine neue Unteridee von „parent". */
	function freierPlatz(parent) {
		const geschwister = kinderMap.get(parent.id)?.length ?? 0;
		// vom Großelternteil weg nach außen, bei der Mitte rundherum
		const opa = parent.parent_id != null ? byId.get(parent.parent_id) : null;
		const basis = opa ? Math.atan2(parent.y - opa.y, parent.x - opa.x) : 0;
		const winkel = opa ? basis + (geschwister % 2 ? 1 : -1) * Math.ceil(geschwister / 2) * 0.45 : (geschwister * Math.PI * 2) / 7 - Math.PI / 2;
		const radius = opa ? 190 : 230;
		return { x: parent.x + Math.cos(winkel) * radius, y: parent.y + Math.sin(winkel) * radius };
	}

	async function neueIdee(parent = selected ?? root, pos = null) {
		if (!canEdit || !parent) return;
		await aufdecken(parent); // sonst wäre die neue Idee gleich unsichtbar
		parent = byId.get(parent.id) ?? parent;
		const { x, y } = pos ?? freierPlatz(parent);
		const unterMitte = parent.parent_id == null;
		const res = await senden({
			op: 'add', parent_id: parent.id, text: 'Neue Idee', x, y,
			color: unterMitte ? '#ffffff' : parent.color,
			shape: unterMitte ? 'rund' : parent.shape
		});
		if (res?.id) {
			merkeNeu([res.id], 'Neue Idee');
			selectedId = res.id;
			await bearbeiten(byId.get(res.id) ?? res.nodes.find((n) => n.id === res.id));
		}
	}

	function nachbarIdee() {
		const s = selected;
		if (!s || s.parent_id == null) return neueIdee(root);
		return neueIdee(byId.get(s.parent_id));
	}

	async function bearbeiten(n) {
		if (!canEdit || !n) return;
		offen = null;
		editingId = n.id;
		editText = n.text;
		await tick();
		const el = document.getElementById('knoten-edit');
		if (!el) {
			// Idee ist gerade nicht sichtbar (z. B. eingeklappt): nicht im Bearbeiten-Zustand hängen bleiben
			editingId = null;
			return;
		}
		el.focus({ preventScroll: true }); // sonst verrutscht die Fläche
		el.select();
	}

	async function fertig(speichern = true) {
		const id = editingId;
		if (id == null) return; // schon erledigt (z. B. Enter und danach noch das Verlassen des Feldes)
		editingId = null;
		const letzter = verlauf.at(-1);
		const frischAngelegt = letzter?.frisch && letzter.ids.length === 1 && echt(letzter.ids[0]) === id;
		if (letzter?.frisch) letzter.frisch = false; // eine neue Idee zählt nur, solange man sie direkt benennt
		if (speichern) {
			const n = byId.get(id);
			const text = editText.trim() || '…';
			if (n && n.text !== text) {
				const alt = n.text;
				n.text = text;
				const arbeit = (async () => {
					if (await senden({ op: 'update', id, text })) {
						// Direkt nach „Neue Idee" gehört das Benennen noch zum Anlegen (ein Schritt zum Rückgängigmachen)
						if (!frischAngelegt) merkeAenderung(id, { text: alt }, { text }, 'Text ändern');
					}
				})();
				textSpeichert = arbeit;
				await arbeit;
				if (textSpeichert === arbeit) textSpeichert = null;
			}
		}
		flaeche?.focus({ preventScroll: true });
	}

	async function loeschen(n = selected) {
		if (!canEdit || !n || n.parent_id == null) return;
		let snap = schnappschuss(n.id);
		const anz = snap.nodes.length;
		// Sehr große Äste passen nicht in eine Anfrage zum Zurückholen: dann ehrlich warnen und keinen Rückgängig-Schritt anbieten
		const kannZurueck = rueckholbar(snap);
		if (!kannZurueck) {
			if (!confirm(`„${n.text}" und ${anz - 1} weitere Ideen darunter löschen?\n\nAchtung: So viele Ideen lassen sich danach NICHT zurückholen!`)) return;
		} else if (anz > 1 && !confirm(`„${n.text}" und ${anz - 1} weitere Ideen darunter löschen?\n(Mit Strg+Z kannst du es rückgängig machen.)`)) return;
		const id = n.id;
		selectedId = n.parent_id;
		if (!(await senden({ op: 'delete', id }))) return;
		if (!kannZurueck) return;
		merken({
			name: 'Löschen',
			zurueck: () => zurueckholen(snap),
			async vor() {
				const neu = schnappschuss(echt(id));
				if (!neu) return geht_nicht('Die Idee gibt es nicht mehr.');
				if (!astLoeschenOk([neu], snap.nodes.length)) return 'abbruch';
				snap = neu;
				return !!(await senden({ op: 'delete', id: echt(id) }));
			}
		});
	}

	/** Ein Aussehen-Feld (Farbe, Form, Größe, Symbol) der ausgewählten Idee ändern. */
	async function aendern(feld, wert, name) {
		const n = selected;
		if (!n || !canEdit || n[feld] === wert) return;
		const alt = n[feld];
		n[feld] = wert;
		if (await senden({ op: 'update', id: n.id, [feld]: wert })) merkeAenderung(n.id, { [feld]: alt }, { [feld]: wert }, name);
	}

	/** Die Idee selbst und alle Ideen darüber aufklappen, damit sie (und neue Unterideen) sichtbar sind. */
	async function aufdecken(n) {
		const kette = [];
		for (let p = n; p; p = p.parent_id != null ? byId.get(p.parent_id) : null) kette.push(p.id);
		for (const id of kette.reverse()) {
			const p = byId.get(id);
			if (p && istZu(p)) await umklappen(p);
		}
	}

	/** Liegt die Auswahl in einem eingeklappten Ast? Dann die nächste sichtbare Idee darüber auswählen. */
	function auswahlSichtbarMachen() {
		let n = selectedId != null ? byId.get(selectedId) : null;
		if (!n || !versteckt.has(n.id)) return;
		while (n && versteckt.has(n.id)) n = byId.get(n.parent_id);
		selectedId = n?.id ?? null;
	}

	async function umklappen(n = selected) {
		if (!n || !hatKinder(n)) return;
		const zu = !istZu(n);
		if (canEdit) {
			lokalZu.delete(n.id);
			n.collapsed = zu ? 1 : 0;
			await senden({ op: 'update', id: n.id, collapsed: zu });
		} else lokalZu.set(n.id, zu);
	}

	// ---------- Kopieren & Einfügen ----------
	/** Ast als eingerückte Liste (so versteht ihn auch eine KI oder ein Texteditor). */
	function gliederung(id, tiefe = 0) {
		const n = byId.get(id);
		if (!n) return '';
		const zeile = `${'  '.repeat(tiefe)}- ${n.icon ? n.icon + ' ' : ''}${n.text.replace(/\s*\n\s*/g, ' ')}`;
		const kinder = (kinderMap.get(id) ?? []).map((k) => byId.get(k)).sort((a, b) => a.y - b.y || a.x - b.x);
		return [zeile, ...kinder.map((k) => gliederung(k.id, tiefe + 1))].join('\n');
	}

	function kopieren(e = null) {
		const n = selected;
		if (!n) return;
		const snap = schnappschuss(n.id);
		const ablage = {
			text: gliederung(n.id),
			nodes: snap.nodes.map((k) => ({ ...k, x: k.x - n.x, y: k.y - n.y }))
		};
		try { localStorage.setItem(ABLAGE, JSON.stringify(ablage)); } catch { /* voll oder gesperrt */ }
		if (e?.clipboardData) {
			e.clipboardData.setData('text/plain', ablage.text);
			e.preventDefault();
		} else navigator.clipboard?.writeText(ablage.text).catch(() => {});
		zeige(`📋 „${n.text}"${snap.nodes.length > 1 ? ` samt ${snap.nodes.length - 1} Unterideen` : ''} kopiert`, 'ok');
	}

	async function alsListeKopieren() {
		const text = gliederung(selected?.id ?? root.id);
		try {
			await navigator.clipboard.writeText(text);
			zeige('📝 Als Liste kopiert. Du kannst sie z. B. in einen Chat mit der KI einfügen.', 'ok');
		} catch {
			zeige('Kopieren hat der Browser nicht erlaubt.');
		}
	}

	/** Eingerückten Text (z. B. eine Liste von ChatGPT) in Ideen verwandeln, ordentlich nach rechts aufgereiht. */
	function ausText(text) {
		const zeilen = text.replace(/\t/g, '    ').split(/\r?\n/).filter((z) => z.trim());
		const liste = [];
		const stapel = []; // { einzug, key }
		for (const z of zeilen.slice(0, 500)) {
			const einzug = z.match(/^\s*/)[0].length;
			const inhalt = z.trim().replace(/^([-*•+]|\d+[.)])\s+/, '').replace(/^#+\s*/, '').replace(/\*\*(.+?)\*\*/g, '$1').slice(0, 300);
			while (stapel.length && stapel.at(-1).einzug >= einzug) stapel.pop();
			const key = `t${liste.length}`;
			liste.push({ key, parent: stapel.at(-1)?.key ?? null, text: inhalt || '…', x: 0, y: 0, color: '#ffffff', shape: 'rund', size: 'm', icon: '', collapsed: 0 });
			stapel.push({ einzug, key });
		}
		// einfache Baum-Anordnung: Tiefe nach rechts, Blätter untereinander
		const kinder = new Map();
		for (const k of liste) if (k.parent) (kinder.get(k.parent) ?? kinder.set(k.parent, []).get(k.parent)).push(k);
		let zeile = 0;
		const lege = (k, tiefe) => {
			const ks = kinder.get(k.key) ?? [];
			k.x = tiefe * 210;
			if (!ks.length) k.y = zeile++ * 62;
			else {
				for (const c of ks) lege(c, tiefe + 1);
				k.y = (ks[0].y + ks.at(-1).y) / 2;
			}
		};
		const oben = liste.filter((k) => !k.parent);
		for (const k of oben) lege(k, 0);
		const mitte = ((oben[0]?.y ?? 0) + (oben.at(-1)?.y ?? 0)) / 2;
		for (const k of liste) k.y -= mitte;
		return liste;
	}

	async function einsetzenNeu(liste, parent, anker, name) {
		if (!canEdit || !parent || !liste.length) return;
		if (liste.length > 500) return zeige('Höchstens 500 Ideen auf einmal.');
		await aufdecken(parent);
		const res = await senden({
			op: 'einsetzen',
			parent_id: parent.id,
			nodes: liste.map((k) => ({ ...k, x: anker.x + k.x, y: anker.y + k.y }))
		});
		if (!res) return;
		const ids = liste.filter((k) => k.parent == null).map((k) => res.ids[String(k.key)]);
		merkeNeu(ids, name, liste.length);
		verlauf.at(-1).frisch = false;
		selectedId = ids[0];
		await tick();
		const n = byId.get(ids[0]);
		if (n) insBild(n);
		zeige(`📥 ${liste.length === 1 ? 'Eine Idee' : `${liste.length} Ideen`} eingefügt`, 'ok');
	}

	/** Einfügen: aus der eigenen Ablage (mit Formen und Farben) oder als Text-Liste. */
	async function einfuegen(text = null) {
		if (!canEdit || !root) return;
		let ablage = null;
		try { ablage = JSON.parse(localStorage.getItem(ABLAGE) || 'null'); } catch { /* kaputt */ }
		let liste;
		const eigene = ablage?.nodes?.length && (text == null || text.trim() === ablage.text.trim());
		if (eigene) liste = ablage.nodes;
		else if (text?.trim()) liste = ausText(text);
		else return zeige('Die Zwischenablage ist leer. Erst eine Idee kopieren (Strg+C).');
		const parent = selected ?? root;
		const opa = parent.parent_id != null ? byId.get(parent.parent_id) : null;
		const vorne = opa ? Math.sign(parent.x - opa.x) || 1 : 1;
		const anker = eigene ? freierPlatz(parent) : { x: parent.x + vorne * 230, y: parent.y };
		await einsetzenNeu(liste, parent, anker, 'Einfügen');
	}

	async function einfuegenKnopf() {
		let text = null;
		try { text = await navigator.clipboard.readText(); } catch { /* Browser erlaubt es nicht: eigene Ablage nehmen */ }
		await einfuegen(text);
	}

	async function duplizieren() {
		const n = selected;
		if (!canEdit || !n || n.parent_id == null) return;
		const snap = schnappschuss(n.id);
		const liste = snap.nodes.map((k) => ({ ...k, x: k.x - n.x, y: k.y - n.y }));
		await einsetzenNeu(liste, byId.get(n.parent_id), { x: n.x + 36, y: n.y + 48 }, 'Duplizieren');
	}

	// ---------- Neu anordnen ----------
	/**
	 * Ganze Karte (oder nur den ausgewählten Ast) mit etwas Abstand neu anordnen.
	 * Die Rechnung steht in anordnen.js; hier wird nur gemessen, verschoben und gespeichert.
	 */
	async function neuAnordnen(nurAst = false) {
		if (!canEdit || !root) return;
		offen = null;
		// Fokus zurück auf die Karte, sonst geht Strg+Z danach ins Leere
		flaeche?.focus({ preventScroll: true });
		const startId = nurAst && selected && selected.parent_id != null ? selected.id : root.id;
		// erst den neuesten Stand holen, damit auch gerade hinzugekommene Ideen mit eingeordnet werden
		await aktualisieren(true);
		await tick();
		const start = byId.get(startId);
		if (!start) return zeige('Die Idee gibt es nicht mehr.');
		const ganzeKarte = start.id === root?.id;
		const masse = new Map(sichtbar.map((n) => [n.id, messen(n.id)]));
		const zu = new Set(nodes.filter((n) => istZu(n)).map((n) => n.id));
		const pos = anordnen({ knoten: nodes, startId: start.id, masse, zu });
		const vorher = [], nachher = [];
		for (const [id, p] of pos) {
			const n = byId.get(id);
			if (!n || Math.abs(n.x - p.x) + Math.abs(n.y - p.y) < 0.5) continue;
			vorher.push({ id, x: n.x, y: n.y });
			nachher.push({ id, x: p.x, y: p.y });
		}
		if (!nachher.length) return zeige('🧹 Schon ordentlich!', 'ok');
		gleiten = true;
		for (const p of nachher) Object.assign(byId.get(p.id), { x: p.x, y: p.y });
		setTimeout(() => (gleiten = false), 450);
		// Danach das Ergebnis ins Bild holen: höchstens bis 100 % hineinzoomen (oder so nah, wie es schon war)
		const bewegt = sichtbar.filter((n) => pos.has(n.id));
		const maxScale = Math.max(view.scale, 1);
		const r = flaeche.getBoundingClientRect();
		const draussen = (n) => {
			const sx = n.x * view.scale + view.x, sy = n.y * view.scale + view.y;
			return sx < 0 || sy < 0 || sx > r.width || sy > r.height;
		};
		if (ganzeKarte) allesZeigen(sichtbar, maxScale);
		else if (bewegt.some(draussen)) allesZeigen(bewegt, maxScale);
		const name = ganzeKarte ? 'Neu anordnen' : 'Ast aufräumen';
		const extra = { grund: ganzeKarte ? 'karte' : 'ast', start_id: start.id };
		if (await senden({ op: 'move', nodes: nachher, ...extra })) merkeBewegung(vorher, nachher, name, extra);
	}

	// ---------- Tastatur ----------
	/** Mit den Pfeiltasten zur nächsten Idee in diese Richtung springen. */
	function wandern(dx, dy) {
		const von = selected ?? root;
		if (!von) return;
		let beste = null, wert = Infinity;
		for (const n of sichtbar) {
			if (n.id === von.id) continue;
			const vx = n.x - von.x, vy = n.y - von.y;
			const entlang = vx * dx + vy * dy;
			if (entlang <= 5) continue;
			const w = entlang + Math.abs(vx * dy - vy * dx) * 2;
			if (w < wert) { wert = w; beste = n; }
		}
		if (beste) { selectedId = beste.id; insBild(beste); }
	}

	function taste(e) {
		if (editingId != null) return;
		const tippt = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
		if (tippt) return;
		const strg = e.ctrlKey || e.metaKey;
		const k = e.key.toLowerCase();
		// Gedrückt gehaltene Taste: diese Aktionen nicht dauernd wiederholen (sonst füllt sich die Karte mit Kopien)
		if (e.repeat && ((strg && (k === 'd' || k === 'v')) || e.key === ' ' || e.key === 'Tab')) {
			e.preventDefault();
			return;
		}
		// Kürzel, die überall im Editor gehen (auch wenn gerade ein Knopf den Fokus hat)
		if (strg && k === 'z' && !e.shiftKey) { e.preventDefault(); zurueck(); return; }
		if (strg && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); wiederholen(); return; }
		if (strg && k === 'f') { e.preventDefault(); suchfeld?.focus(); suchfeld?.select(); return; }
		if (strg && k === 'd') { e.preventDefault(); einmal(duplizieren); return; }
		// Esc schließt ein offenes Menü auch dann, wenn gerade ein Knopf darin den Fokus hat
		if (e.key === 'Escape' && (offen || hilfeOffen)) {
			e.preventDefault();
			offen = null;
			hilfeOffen = false;
			flaeche?.focus({ preventScroll: true });
			return;
		}
		// Der Rest nur direkt auf der Karte
		if (e.target !== flaeche) return;
		if (e.key === 'Tab') {
			// nur mit ausgewählter Idee, sonst kommt man mit der Tastatur nicht mehr heraus (und erzeugt Müll-Ideen)
			if (!canEdit || e.shiftKey || selectedId == null) return;
			e.preventDefault();
			neueIdee();
		} else if (e.key === 'Enter' && strg) { e.preventDefault(); nachbarIdee(); }
		else if ((e.key === 'Enter' || e.key === 'F2') && selected) { e.preventDefault(); bearbeiten(selected); }
		else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); loeschen(); }
		else if (e.key === ' ' && selected) { e.preventDefault(); einmal(() => umklappen()); }
		else if (e.key === 'ArrowLeft') { e.preventDefault(); wandern(-1, 0); }
		else if (e.key === 'ArrowRight') { e.preventDefault(); wandern(1, 0); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); wandern(0, -1); }
		else if (e.key === 'ArrowDown') { e.preventDefault(); wandern(0, 1); }
		else if (k === 'f' && !strg && !e.altKey) { e.preventDefault(); vollbildUmschalten(); }
		else if (e.key === 'Escape') {
			if (vollbild && !document.fullscreenElement && !selectedId && !offen && !hilfeOffen) vollbildUmschalten();
			selectedId = null; offen = null; hilfeOffen = false;
		}
	}

	const imEditor = () => {
		const a = document.activeElement;
		return !!a && !!editor?.contains(a) && !a.closest('input, textarea');
	};

	function hintergrundDoppel(e) {
		if (!canEdit || editingId != null) return;
		// Doppelklick doch auf einem Knoten gelandet? Dann bearbeiten statt neue Idee.
		const knotenEl = e.target instanceof Element ? e.target.closest('.knoten, .hilfe-tafel') : null;
		if (knotenEl) return;
		const frueher = vorherAuswahl && e.timeStamp - vorherAuswahl.t < 800 ? byId.get(vorherAuswahl.id) : null;
		neueIdee(frueher ?? root, zuWelt(e.clientX, e.clientY));
	}

	function sucheWeiter(rueckwaerts = false) {
		if (!treffer.length) return;
		trefferNr = (trefferNr + (rueckwaerts ? -1 : 1) + treffer.length) % treffer.length;
		const n = treffer[trefferNr];
		// eingeklappte Äste über dem Treffer bei mir aufklappen
		for (let p = byId.get(n.parent_id); p; p = byId.get(p.parent_id)) if (istZu(p)) lokalZu.set(p.id, false);
		selectedId = n.id;
		insBild(n, true);
	}

	function pfad(a, b) {
		const mx = (a.x + b.x) / 2;
		return `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
	}

	const umschalten = (name) => (offen = offen === name ? null : name);

	/** Farbe aus dem Farbwähler: der Idee geben und für die nächsten Besuche merken. */
	async function farbeAussuchen(farbe) {
		if (!/^#[0-9a-f]{6}$/i.test(farbe)) return;
		farbe = farbe.toLowerCase();
		const vorher = meineFarbe;
		meineFarbe = farbe;
		aendern('color', farbe, 'Farbe ändern');
		try {
			const res = await fetch('/api/ich', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ eigene_farbe: farbe })
			});
			if (!res.ok) throw new Error();
		} catch {
			// Merken hat nicht geklappt: Die Idee hat die Farbe trotzdem, nur beim nächsten Besuch ist sie nicht mehr da
			if (meineFarbe === farbe) meineFarbe = vorher;
			zeige('Deine Farbe ließ sich nicht merken. Die Idee hat sie trotzdem.');
		}
	}
</script>

<svelte:window
	onpointerdown={(e) => { if (offen && !(e.target instanceof Element && e.target.closest('.aufklapp'))) offen = null; }}
	oncopy={(e) => { if (imEditor() && selected) kopieren(e); }}
	onpaste={(e) => { if (imEditor() && canEdit) { e.preventDefault(); const text = e.clipboardData?.getData('text/plain') ?? null; einmal(() => einfuegen(text)); } }}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['editor', { vollbild }]} bind:this={editor} onkeydown={taste}>
	{#if canEdit}
		<div class="werkzeug reihe" aria-label="Idee bearbeiten">
			<button class="gold klein" onclick={() => neueIdee()} title="Unteridee an der ausgewählten Idee (Tab)">✨ Neue Idee</button>
			<button class="holz klein" disabled={!selected} onclick={() => bearbeiten(selected)} title="Text bearbeiten (Doppelklick, Enter oder F2)">✏️ Text</button>
			<button
				class="holz klein aufgabe-knopf"
				disabled={!selected || (!selected.task_id && !darfAufgaben)}
				onclick={() => einmal(() => aufgabeMachen())}
				title={selected?.task_id ? 'Zur Aufgabe dieser Idee' : darfAufgaben ? 'Aus dieser Idee eine Aufgabe machen' : 'Aufgaben anlegen dürfen nur Mitglieder der Abteilung'}
			>⛏️ {selected?.task_id ? 'Zur Aufgabe' : 'Als Aufgabe'}</button>
			<span class="trenner"></span>

			<span class="aufklapp">
				<button class="holz klein" disabled={!selected} aria-expanded={offen === 'form'} onclick={() => umschalten('form')}>🔷 Form ▾</button>
				{#if offen === 'form' && selected}
					<div class="menue formen" role="menu">
						{#each FORMEN as f (f.id)}
							<button class={['wahl', { an: selected.shape === f.id }]} role="menuitem" title={f.name} onclick={() => aendern('shape', f.id, 'Form ändern')}>
								<span class="look muster f-{f.id}" style="--farbe:{selected.color}">Abc</span>
								<small>{f.name}</small>
							</button>
						{/each}
					</div>
				{/if}
			</span>

			<span class="aufklapp">
				<button class="holz klein" disabled={!selected} aria-expanded={offen === 'farbe'} onclick={() => umschalten('farbe')}>
					<span class="punkt" style="background:{selected?.color ?? '#fff'}"></span> Farbe ▾
				</button>
				{#if offen === 'farbe' && selected}
					<div class="menue farben" role="menu">
						{#each FARBEN as f (f)}
							<button class={['farbe', { an: selected.color === f }]} style="background:{f}" aria-label="Farbe {f}" aria-pressed={selected.color === f} onclick={() => aendern('color', f, 'Farbe ändern')}></button>
						{/each}
						<div class="eigene">
							{#if meineFarbe}
								<span>Deine:</span>
								<button
									class={['farbe', { an: selected.color === meineFarbe }]}
									style="background:{meineFarbe}"
									title="Deine Farbe"
									aria-label="Deine Farbe {meineFarbe}"
									aria-pressed={selected.color === meineFarbe}
									onclick={() => aendern('color', meineFarbe, 'Farbe ändern')}
								></button>
							{/if}
							<!-- Das Farbfeld des Browsers ist unsichtbar im Knopf, damit die Farbe nicht doppelt zu sehen ist -->
							<label class="knopf holz klein pipette" title="Neue Farbe aussuchen (auch mit Pipette)">
								🎨 {meineFarbe ? 'Andere …' : 'Eigene Farbe …'}
								<input type="color" class="versteckt" value={meineFarbe ?? selected.color} onchange={(e) => farbeAussuchen(e.currentTarget.value)} aria-label="Neue eigene Farbe aussuchen" />
							</label>
						</div>
					</div>
				{/if}
			</span>

			<span class="aufklapp">
				<button class="holz klein" disabled={!selected} aria-expanded={offen === 'groesse'} onclick={() => umschalten('groesse')}>🔠 Größe ▾</button>
				{#if offen === 'groesse' && selected}
					<div class="menue liste" role="menu">
						{#each GROESSEN as g (g.id)}
							<button class={['wahl zeile', { an: selected.size === g.id }]} role="menuitem" onclick={() => aendern('size', g.id, 'Größe ändern')}>
								<span style="font-size:{g.faktor}rem">Aa</span> {g.name}
							</button>
						{/each}
					</div>
				{/if}
			</span>

			<span class="aufklapp">
				<button class="holz klein" disabled={!selected} aria-expanded={offen === 'symbol'} onclick={() => umschalten('symbol')}>{selected?.icon || '😀'} Symbol ▾</button>
				{#if offen === 'symbol' && selected}
					<div class="menue symbole" role="menu">
						<button class={['wahl', { an: !selected.icon }]} title="Kein Symbol" onclick={() => aendern('icon', '', 'Symbol entfernen')}>✖</button>
						{#each SYMBOLE as s (s)}
							<button class={['wahl', { an: selected.icon === s }]} onclick={() => aendern('icon', s, 'Symbol ändern')}>{s}</button>
						{/each}
					</div>
				{/if}
			</span>
			<span class="trenner"></span>

			<button class="holz klein klapp-knopf" disabled={!selected || !hatKinder(selected)} onclick={() => einmal(() => umklappen())} title="Ast ein- oder ausklappen (Leertaste)">
				{selected && istZu(selected) ? '➕ Aufklappen' : '➖ Einklappen'}
			</button>
			<button class="holz klein" disabled={!selected || selected.parent_id == null} onclick={() => einmal(duplizieren)} title="Idee samt Ast verdoppeln (Strg+D)">👯 Duplizieren</button>
			<button class="gefahr klein" disabled={!selected || selected.parent_id == null} onclick={() => loeschen()} title="Löschen (Entf)">🗑️ Löschen</button>
		</div>
	{/if}

	<div class="werkzeug reihe" aria-label="Karte">
		{#if canEdit}
			<button class="holz klein" disabled={!verlauf.length || verlaufArbeitet} onclick={zurueck} title={verlauf.length ? `Rückgängig: ${verlauf.at(-1).name} (Strg+Z)` : 'Nichts rückgängig zu machen'} aria-label="Rückgängig">↩️</button>
			<button class="holz klein" disabled={!zukunft.length || verlaufArbeitet} onclick={wiederholen} title={zukunft.length ? `Wiederholen: ${zukunft.at(-1).name} (Strg+Y)` : 'Nichts zu wiederholen'} aria-label="Wiederholen">↪️</button>
			<span class="trenner"></span>
		{/if}
		<button class="holz klein" disabled={!selected} onclick={() => kopieren()} title="Idee samt Ast kopieren (Strg+C)">📋 Kopieren</button>
		{#if canEdit}
			<button class="holz klein" onclick={() => einmal(einfuegenKnopf)} title="Einfügen an der ausgewählten Idee (Strg+V). Klappt auch mit Listen aus ChatGPT oder Claude.">📥 Einfügen</button>
			<span class="aufklapp">
				<button class="holz klein" aria-expanded={offen === 'ordnen'} onclick={() => umschalten('ordnen')} title="Ideen mit etwas Abstand neu anordnen">🧹 Aufräumen ▾</button>
				{#if offen === 'ordnen'}
					<div class="menue liste ordnen" role="menu">
						<button class="wahl zeile" role="menuitem" onclick={() => einmal(() => neuAnordnen(false))}>🗺️ Ganze Karte neu anordnen</button>
						<button class="wahl zeile" role="menuitem" disabled={!selected || selected.parent_id == null} onclick={() => einmal(() => neuAnordnen(true))}>🌿 Nur den ausgewählten Ast</button>
						<small class="blass">Rückgängig mit ↩️ oder Strg+Z</small>
					</div>
				{/if}
			</span>
		{/if}
		<button class="holz klein" onclick={alsListeKopieren} title="Ausgewählten Ast (oder alles) als Text-Liste kopieren">📝 Als Liste</button>
		<span class="suche">
			<input
				bind:this={suchfeld}
				type="search"
				placeholder="🔍 Suchen …"
				bind:value={suche}
				oninput={() => (trefferNr = -1)}
				onkeydown={(e) => {
					if (e.key === 'Enter') { e.preventDefault(); sucheWeiter(e.shiftKey); }
					if (e.key === 'Escape') { suche = ''; flaeche.focus({ preventScroll: true }); }
				}}
				aria-label="Ideen suchen"
			/>
			{#if suche.trim()}<small class="blass">{treffer.length ? `${Math.max(trefferNr, 0) + 1}/${treffer.length}` : 'nichts'}</small>{/if}
		</span>
		<span class="rechts reihe">
			<button class="holz klein" onclick={() => zoomMitte(1 / 1.2)} aria-label="Herauszoomen">－</button>
			<small class="zoom">{Math.round(view.scale * 100)} %</small>
			<button class="holz klein" onclick={() => zoomMitte(1.2)} aria-label="Hineinzoomen">＋</button>
			<button class="holz klein" onclick={zentrieren} title="Zur Mitte" aria-label="Zur Mitte">🧭</button>
			<button class="holz klein" onclick={() => allesZeigen()} title="Alles zeigen" aria-label="Alles zeigen">🔭</button>
			<button class="holz klein" onclick={vollbildUmschalten} aria-pressed={vollbild} title={vollbild ? 'Vollbild verlassen (F oder Esc)' : 'Vollbild (F)'}>
				{vollbild ? '↙ Verlassen' : '⛶ Vollbild'}
			</button>
			<button class="holz klein" onclick={() => (hilfeOffen = !hilfeOffen)} aria-expanded={hilfeOffen} title="Hilfe" aria-label="Hilfe">?</button>
		</span>
	</div>

	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<div
		class={['flaeche', { ziehen: drag?.art === 'pan', gleiten }]}
		bind:this={flaeche}
		tabindex="0"
		role="application"
		aria-label="Mindmap"
		onpointerdown={hintergrundDown}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		ondblclick={hintergrundDoppel}
		onwheel={wheel}
		style="background-position:{view.x}px {view.y}px; background-size:{40 * view.scale}px {40 * view.scale}px"
	>
		<div class="welt" style="transform: translate({view.x}px, {view.y}px) scale({view.scale})">
			<svg class="linien" aria-hidden="true">
				{#each sichtbar as n (n.id)}
					{#if n.parent_id != null && byId.get(n.parent_id)}
						<path d={pfad(byId.get(n.parent_id), n)} />
					{/if}
				{/each}
			</svg>
			{#each sichtbar as n (n.id)}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class={['knoten look', `f-${n.shape ?? 'rund'}`, {
						mitte: n.parent_id == null,
						gewaehlt: selectedId === n.id,
						treffer: trefferIds.has(n.id),
						ziel: zielId === n.id
					}]}
					data-id={n.id}
					title={n.updated_by_name ? `Zuletzt geändert von ${n.updated_by_name}` : undefined}
					style="left:{n.x}px; top:{n.y}px; --farbe:{n.color}; --g:{groesse[n.size] ?? 1}"
					onpointerdown={(e) => knotenDown(e, n)}
					ondblclick={(e) => { e.stopPropagation(); if (editingId !== n.id) bearbeiten(n); }}
				>
					{#if editingId === n.id}
						<textarea
							id="knoten-edit"
							bind:value={editText}
							maxlength="300"
							rows="2"
							onpointerdown={(e) => e.stopPropagation()}
							ondblclick={(e) => e.stopPropagation()}
							onkeydown={(e) => {
								e.stopPropagation();
								if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); fertig(); }
								if (e.key === 'Escape') fertig(false);
							}}
							onblur={() => fertig()}
						></textarea>
					{:else}
						{#if n.icon}<span class="symbol">{n.icon}</span>{/if}<span class="txt">{n.text}</span>
					{/if}
					{#if istZu(n) && hatKinder(n)}
						<button
							class="zu"
							title="Aufklappen"
							onpointerdown={(e) => e.stopPropagation()}
							ondblclick={(e) => e.stopPropagation()}
							onclick={(e) => { e.stopPropagation(); einmal(() => umklappen(n)); }}
						>+{nachfahren(n.id).length - 1}</button>
					{/if}
					{#if zielId === n.id}<span class="ziel-hinweis">🪢 hier anhängen</span>{/if}
					{#if n.task_id && editingId !== n.id}
						<a
							class={['auftrag', { erledigt: n.task_status === 'fertig' }]}
							href={zurAufgabe(n)}
							title={n.task_status === 'fertig' ? 'Aufgabe erledigt' : n.task_status === 'arbeit' ? 'Aufgabe in Arbeit' : 'Aufgabe offen'}
							aria-label={n.task_status === 'fertig' ? 'Aufgabe erledigt' : n.task_status === 'arbeit' ? 'Aufgabe in Arbeit' : 'Aufgabe offen'}
							onpointerdown={(e) => e.stopPropagation()}
							ondblclick={(e) => e.stopPropagation()}
						>{n.task_status === 'fertig' ? '✅' : '⛏️'}</a>
					{/if}
				</div>
			{/each}
		</div>

		{#if meldung}<div class={['meldung', meldung.art]} role="status">{meldung.art === 'fehler' ? '⚠️ ' : ''}{meldung.text}</div>{/if}
		{#if hilfeOffen}
			<div class="hilfe-tafel panel" onpointerdown={(e) => e.stopPropagation()} onwheel={(e) => e.stopPropagation()}>
				<button class="leise schliessen" onclick={() => (hilfeOffen = false)} aria-label="Hilfe schließen">✖</button>
				<h3>So geht's</h3>
				<ul>
					<li><b>Doppelklick</b> auf eine Idee: Text ändern. Auf den Hintergrund: neue Idee.</li>
					<li><b>Ziehen</b>: Idee samt Ast verschieben. Auf eine andere Idee <b>fallen lassen</b>: dort anhängen.</li>
					<li><kbd>Tab</kbd> Unteridee · <kbd>Strg</kbd>+<kbd>Enter</kbd> Nachbaridee · <kbd>Enter</kbd>/<kbd>F2</kbd> Text · <kbd>Entf</kbd> löschen</li>
					<li><kbd>Strg</kbd>+<kbd>Z</kbd> rückgängig · <kbd>Strg</kbd>+<kbd>Y</kbd> wiederholen</li>
					<li><kbd>Strg</kbd>+<kbd>C</kbd> / <kbd>V</kbd> kopieren / einfügen · <kbd>Strg</kbd>+<kbd>D</kbd> duplizieren</li>
					<li><b>Tipp:</b> Lass dir von ChatGPT oder Claude eine Stichpunkt-Liste schreiben, kopiere sie und drück hier <kbd>Strg</kbd>+<kbd>V</kbd>. Daraus werden Ideen samt Unterideen.</li>
					<li><kbd>Pfeiltasten</kbd> von Idee zu Idee · <kbd>Leertaste</kbd> Ast ein-/ausklappen · <kbd>Strg</kbd>+<kbd>F</kbd> suchen</li>
					<li><b>Mausrad</b> zoomen · 🧭 zur Mitte · 🔭 alles zeigen · 🧹 ordentlich anordnen</li>
					<li><kbd>F</kbd> oder ⛶ Vollbild an und aus · <kbd>Esc</kbd> verlässt das Vollbild</li>
				</ul>
			</div>
		{/if}
		<div class="hilfe">Doppelklick = neue Idee / Text ändern · Strg+Z = rückgängig · ? = alle Kniffe</div>
	</div>
</div>

<style>
	/* Abstand oben beim Hinscrollen: die Kopfleiste klebt oben und würde sonst die Werkzeugleiste verdecken */
	.editor { position: relative; scroll-margin-top: 6rem; }
	/* Vollbild: Werkzeugleisten oben, die Karte nimmt den ganzen Rest */
	.editor.vollbild {
		position: fixed; inset: 0; z-index: 1000;
		display: flex; flex-direction: column;
		padding: .6rem .8rem .8rem;
		background: var(--flaeche);
	}
	.editor.vollbild .flaeche { flex: 1; height: auto; min-height: 0; }
	.werkzeug { margin-bottom: .45rem; gap: .3rem; flex-wrap: wrap; align-items: center; }
	.werkzeug :global(button.klein) { padding: .3em .65em; }
	/* Knöpfe nie quetschen; die Leisten brechen lieber um. Inhalt ändert sich bei Auswahl nicht, die Karte springt also nicht. */
	.werkzeug > *, .rechts > * { flex-shrink: 0; white-space: nowrap; }
	/* … außer der Zoom-Gruppe rechts: die darf in sich umbrechen, sonst ragt sie auf schmalen Handys über den Rand */
	.werkzeug > .rechts { flex-shrink: 1; min-width: 0; }
	.klapp-knopf { min-width: 8.2em; }
	.suche small { min-width: 2.6em; }
	.werkzeug button:disabled { opacity: .45; cursor: not-allowed; transform: none; }
	.trenner { width: 2px; align-self: stretch; margin: .2rem .15rem; background: var(--rand-hell); }
	/* feste Breite, damit die Leiste beim Wechsel „Als Aufgabe“ / „Zur Aufgabe“ nicht springt */
	.aufgabe-knopf { min-width: 9.2em; justify-content: center; }
	.rechts { margin-left: auto; gap: .35rem; align-items: center; }
	.zoom { min-width: 3.2em; text-align: center; color: var(--text-blass); }
	.suche { display: inline-flex; align-items: center; gap: .3rem; }
	.suche input { width: 11rem; padding: .15em .5em; }
	.punkt { display: inline-block; width: .9em; height: .9em; border-radius: 1px; border: 2px solid var(--rand); vertical-align: -.1em; }

	/* Aufklapp-Menüs */
	.aufklapp { position: relative; display: inline-block; }
	.menue {
		position: absolute; top: calc(100% + 6px); left: 0; z-index: 30;
		background: var(--weiss);
		border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: 4px 4px 0 rgba(0, 0, 0, .25);
		padding: .5rem;
		animation: auftauchen .18s ease-out;
	}
	.menue.formen { display: grid; grid-template-columns: repeat(4, 5.6rem); gap: .35rem; }
	.menue.farben { display: grid; grid-template-columns: repeat(6, 28px); gap: .4rem; align-items: center; }
	.menue.symbole { display: grid; grid-template-columns: repeat(5, 2.5rem); gap: .25rem; }
	.menue.liste { display: flex; flex-direction: column; gap: .25rem; min-width: 9rem; }
	.wahl {
		background: transparent; color: var(--text); box-shadow: none; text-shadow: none; border: 2px solid transparent;
		border-radius: var(--radius); padding: .35rem .2rem; font-family: var(--schrift); font-size: 1.15rem;
		display: flex; flex-direction: column; align-items: center; gap: .35rem;
	}
	.wahl:hover { background: var(--flaeche-2); }
	.wahl.an { border-color: var(--gruen); background: var(--gruen-blass); }
	.wahl small { font-size: .7rem; }
	.wahl.zeile { flex-direction: row; justify-content: flex-start; gap: .6rem; font-size: 1rem; }
	.farbe { width: 28px; height: 28px; padding: 0; border-radius: var(--radius); border: 2px solid var(--rand); box-shadow: inset -3px -3px 0 rgba(0, 0, 0, .15); }
	/* Ring als Schatten statt outline, damit der blaue Fokus-Rahmen sichtbar bleibt */
	.farbe.an { box-shadow: inset -3px -3px 0 rgba(0, 0, 0, .15), 0 0 0 2px var(--weiss), 0 0 0 5px var(--gruen); }
	.eigene { grid-column: span 6; display: flex; align-items: center; gap: .4rem; font-size: .9rem; }
	.pipette { position: relative; }
	.pipette:focus-within { outline: 3px solid var(--fokus); outline-offset: 2px; }
	/* nicht display:none, sonst öffnet der Klick auf den Knopf nichts und Tab findet das Feld nicht */
	.versteckt { position: absolute; left: 0; bottom: 0; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; }
	.ordnen small { font-size: .78rem; padding: .15rem .4rem 0; }

	.flaeche {
		position: relative;
		height: 68vh; min-height: 420px;
		overflow: clip;
		border-radius: var(--radius);
		border: 2px solid var(--rand);
		cursor: grab;
		touch-action: none;
		user-select: none;
		/* helles Block-Raster */
		background-color: #f7f8f9;
		background-image:
			linear-gradient(rgba(30, 30, 31, .06) 1px, transparent 1px),
			linear-gradient(90deg, rgba(30, 30, 31, .06) 1px, transparent 1px);
		background-size: 32px 32px;
		box-shadow: inset 3px 3px 0 rgba(0, 0, 0, .06);
	}
	.flaeche:focus { outline: none; box-shadow: inset 3px 3px 0 rgba(0, 0, 0, .06), 0 0 0 3px var(--fokus); }
	.flaeche.ziehen { cursor: grabbing; }
	.welt { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
	.linien { position: absolute; overflow: visible; left: 0; top: 0; width: 1px; height: 1px; }
	.linien path {
		fill: none; stroke: #6b6e74; stroke-width: 3; stroke-linecap: square;
	}
	.gleiten .knoten { transition: left .4s ease, top .4s ease, box-shadow .15s, scale .15s; }

	/* ---------- Aussehen der Ideen (gilt auch für die kleinen Muster im Form-Menü) ---------- */
	.look {
		background: var(--farbe);
		border: 2px solid var(--rand);
		border-radius: 6px;
		box-shadow: inset 0 -3px 0 rgba(0, 0, 0, .14), 3px 3px 0 rgba(0, 0, 0, .28);
		padding: .55em .95em;
	}
	.look.f-kasten { border-radius: 3px; }
	.look.f-pille { border-radius: 999px; padding: .55em 1.3em; }
	.look.f-oval { border-radius: 50%; padding: 1em 1.5em; }
	.look.f-klecks { border-radius: 63% 37% 54% 46% / 55% 48% 52% 45%; padding: .9em 1.3em; }
	.look.f-zettel {
		border-radius: 2px; border-width: 1px; rotate: -2deg;
		box-shadow: 3px 3px 0 rgba(0, 0, 0, .28);
		padding-top: .9em;
	}
	.look.f-zettel::before { content: '📌'; position: absolute; top: -.75em; left: 50%; translate: -50% 0; font-size: .9em; }
	.look.f-rolle {
		border-radius: 4px; border-width: 2.5px 9px; border-style: solid double;
		background: linear-gradient(90deg, rgba(0, 0, 0, .18), transparent 14%, transparent 86%, rgba(0, 0, 0, .18)), var(--farbe);
		padding: .55em 1.2em;
	}
	.look.f-text { background: transparent; border-color: transparent; box-shadow: none; font-weight: bold; padding: .3em .5em; }
	/* Formen mit Ecken: Rand und Füllung als zwei ausgeschnittene Flächen hintereinander */
	.look.f-raute, .look.f-sechseck, .look.f-wappen {
		background: transparent; border-color: transparent; box-shadow: none;
		filter: drop-shadow(3px 3px 0 rgba(0, 0, 0, .28));
	}
	.look.f-raute { --form: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); padding: 1.5em 2.3em; }
	.look.f-sechseck { --form: polygon(14% 0, 86% 0, 100% 50%, 86% 100%, 14% 100%, 0 50%); padding: .7em 1.7em; }
	.look.f-wappen { --form: polygon(0 0, 100% 0, 100% 58%, 50% 100%, 0 58%); padding: .6em 1.2em 1.8em; }
	.look.f-raute::before, .look.f-sechseck::before, .look.f-wappen::before,
	.look.f-raute::after, .look.f-sechseck::after, .look.f-wappen::after {
		content: ''; position: absolute; z-index: -1; clip-path: var(--form);
	}
	.look.f-raute::before, .look.f-sechseck::before, .look.f-wappen::before { inset: -2px; background: var(--rand); }
	.look.f-raute::after, .look.f-sechseck::after, .look.f-wappen::after { inset: 2px; background: var(--farbe); }

	.muster {
		position: relative; isolation: isolate; display: inline-block;
		font-size: .62rem; line-height: 1.1; min-width: 3.2rem; text-align: center;
	}

	.knoten {
		position: absolute;
		isolation: isolate;
		transform: translate(-50%, -50%);
		width: max-content;
		max-width: 220px;
		font-family: var(--schrift);
		font-size: calc(1em * var(--g, 1));
		text-align: center;
		overflow-wrap: anywhere;
		cursor: pointer;
		transition: box-shadow .15s, scale .15s, filter .15s;
		animation: auftauchen .35s cubic-bezier(.3, 1.6, .6, 1);
	}
	.knoten .txt { white-space: pre-wrap; }
	.knoten .symbol { margin-right: .3em; }
	.knoten:hover { scale: 1.04; }
	.knoten.gewaehlt { box-shadow: 0 0 0 2px var(--weiss), 0 0 0 5px var(--gruen), 3px 3px 0 5px rgba(0, 0, 0, .2); }
	.knoten.gewaehlt.f-zettel { box-shadow: 0 0 0 2px var(--weiss), 0 0 0 5px var(--gruen), 3px 3px 0 rgba(0, 0, 0, .28); }
	.knoten.gewaehlt.f-text { box-shadow: none; outline: 3px dashed var(--gruen); }
	.knoten.gewaehlt.f-raute, .knoten.gewaehlt.f-sechseck, .knoten.gewaehlt.f-wappen {
		box-shadow: none;
		filter: drop-shadow(0 0 2px var(--gruen)) drop-shadow(0 0 2px var(--gruen)) drop-shadow(3px 3px 0 rgba(0, 0, 0, .28));
	}
	.knoten.mitte {
		font-family: var(--schrift-titel); font-weight: 600;
		font-size: calc(1.35rem * var(--g, 1));
		min-width: 140px;
	}
	.knoten.mitte.f-rund { border-radius: 4px; border-width: 3px; padding: .9em 1.4em; box-shadow: inset 4px 4px 0 rgba(255, 255, 255, .35), inset -4px -4px 0 rgba(0, 0, 0, .18), 4px 4px 0 rgba(0, 0, 0, .3); }
	/* fester Schein als Rückfall, falls Animationen abgeschaltet sind */
	.knoten.treffer { filter: drop-shadow(0 0 6px #ffb700) drop-shadow(0 0 3px #ffb700); animation: leuchten 1.2s ease-in-out infinite alternate; }
	.knoten.ziel { scale: 1.12; outline: 3px dashed var(--gruen); outline-offset: 5px; }
	.ziel-hinweis {
		position: absolute; top: -2.1em; left: 50%; translate: -50% 0; white-space: nowrap;
		font-size: .75rem; background: var(--gruen); color: white; padding: .1em .6em; border: 2px solid var(--rand); border-radius: var(--radius);
	}
	.zu {
		position: absolute; right: -.9em; bottom: -.7em;
		min-width: 1.9em; padding: .1em .35em; font-size: .7rem; line-height: 1.3;
		border-radius: var(--radius); border: 2px solid var(--rand); text-shadow: none;
		background: var(--gold); color: var(--text); box-shadow: 2px 2px 0 rgba(0, 0, 0, .3);
	}
	/* Kleines Abzeichen oben rechts: aus dieser Idee wurde eine Aufgabe */
	.auftrag {
		position: absolute; right: -.8em; top: -.8em; z-index: 2;
		display: grid; place-items: center; width: 1.7em; height: 1.7em;
		font-size: .72rem; line-height: 1; text-decoration: none;
		background: var(--weiss); border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: var(--schatten-klein); cursor: pointer;
	}
	.auftrag.erledigt { background: var(--gruen-blass); }
	.auftrag:hover { transform: translateY(-1px); }
	.knoten textarea {
		width: 190px; border: none; background: rgba(255,255,255,.7);
		font: inherit; text-align: center; resize: none; padding: .2em;
	}
	.meldung {
		position: absolute; top: .6rem; left: 50%; translate: -50% 0; z-index: 20;
		background: var(--rot); color: white; padding: .3em 1em; border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: 3px 3px 0 rgba(0, 0, 0, .25);
		max-width: 90%; text-align: center;
	}
	.meldung.ok { background: var(--gruen); }
	.hilfe {
		position: absolute; bottom: .4rem; right: .6rem;
		font-size: .8rem; color: var(--text-blass); background: rgba(255, 255, 255, .88);
		padding: .15em .6em; border-radius: var(--radius); pointer-events: none;
	}
	.hilfe-tafel {
		position: absolute; top: .8rem; right: .8rem; z-index: 25; max-width: 30rem;
		max-height: calc(100% - 1.6rem); overflow-y: auto; overscroll-behavior: contain;
		padding: .8rem 1.1rem; cursor: auto; user-select: text; font-size: .92rem;
	}
	.hilfe-tafel h3 { margin: 0 0 .3rem; }
	.hilfe-tafel ul { margin: 0; padding-left: 1.1rem; display: grid; gap: .3rem; }
	.schliessen { position: absolute; top: .3rem; right: .4rem; }
	kbd {
		font-family: inherit; font-size: .85em; padding: 0 .35em; border-radius: var(--radius);
		border: 2px solid var(--rand); background: var(--weiss); box-shadow: 0 2px 0 var(--rand);
	}
	@keyframes auftauchen { from { scale: .3; opacity: 0; } to { scale: 1; opacity: 1; } }

	/* Handy: Menüs über die ganze Breite der Leiste, damit nichts über den Rand ragt */
	@media (max-width: 600px) {
		.werkzeug { position: relative; }
		.aufklapp { position: static; }
		.menue { left: 0; right: 0; max-width: 100%; }
		.menue.formen { grid-template-columns: repeat(auto-fill, minmax(5rem, 1fr)); }
		.menue.symbole { grid-template-columns: repeat(auto-fill, 2.5rem); }
		.hilfe-tafel { left: .8rem; }
	}
	@keyframes leuchten { from { filter: drop-shadow(0 0 0 #ffd34d); } to { filter: drop-shadow(0 0 10px #ffb700) drop-shadow(0 0 4px #ffb700); } }
</style>
