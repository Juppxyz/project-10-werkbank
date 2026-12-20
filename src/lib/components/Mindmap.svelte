<!--
	Mindmap: Knoten verschieben, verbinden, beschriften.
	Bedienung:
	- Hintergrund ziehen = Karte verschieben, Mausrad = zoomen
	- Knoten ziehen = Knoten mitsamt Ast verschieben
	- Doppelklick auf Knoten = Text bearbeiten
	- Doppelklick auf Hintergrund = neue Idee am ausgewählten Knoten (oder an der Mitte)
	- Tasten: Tab = neue Idee, Enter = bearbeiten, Entf = löschen
-->
<script>
	import { onMount, tick } from 'svelte';

	/** onDaten: wird mit jeder Antwort vom Server aufgerufen (z. B. für die Chronik daneben). */
	let { mapId, initialNodes, canEdit, onDaten = null } = $props();

	const FARBEN = ['#ffffff', '#ffd34d', '#ff8fb1', '#b18cff', '#6fd3c4', '#8fd46a', '#7ec8e3', '#ff9f5b'];

	// svelte-ignore state_referenced_locally
	let nodes = $state(structuredClone(initialNodes));
	let view = $state({ x: 0, y: 0, scale: 1 });
	let selectedId = $state(null);
	let editingId = $state(null);
	let editText = $state('');
	let fehler = $state('');
	let flaeche;
	let busy = 0; // laufende Speichervorgänge: währenddessen nicht vom Server überschreiben
	let stand = 0; // zählt eigene Änderungen; veraltete Antworten vom Server werden verworfen

	const byId = $derived(new Map(nodes.map((n) => [n.id, n])));
	const root = $derived(nodes.find((n) => n.parent_id == null));
	const selected = $derived(selectedId != null ? byId.get(selectedId) : null);

	onMount(() => {
		// Karte mittig ausrichten
		const r = flaeche.getBoundingClientRect();
		view = { x: r.width / 2 - (root?.x ?? 0), y: r.height / 2 - (root?.y ?? 0), scale: 1 };
		const timer = setInterval(aktualisieren, 4000);
		return () => clearInterval(timer);
	});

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
			}
		} catch {
			/* offline? beim nächsten Mal wieder */
		}
	}

	function zeigeFehler(text) {
		fehler = text;
		setTimeout(() => (fehler = ''), 4000);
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
				zeigeFehler(info?.message || (res.status === 429 ? 'Langsam! Zu viele Änderungen.' : 'Speichern fehlgeschlagen'));
			}
		} catch {
			zeigeFehler('Keine Verbindung zum Server.');
		}
		busy--;
		// nach einem Fehler den echten Stand vom Server holen
		if (!ergebnis && busy === 0) aktualisieren(true);
		return ergebnis;
	}

	// ---------- Ast-Helfer ----------
	function nachfahren(id) {
		const out = [id];
		for (let i = 0; i < out.length; i++) for (const n of nodes) if (n.parent_id === out[i]) out.push(n.id);
		return out;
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
		flaeche.focus({ preventScroll: true }); // ohne Scrollen, sonst rutscht der Knoten unter der Maus weg
		selectedId = n.id;
		if (!canEdit) return;
		const ids = nachfahren(n.id);
		drag = {
			art: 'knoten', sx: e.clientX, sy: e.clientY, moved: false, pointerId: e.pointerId,
			start: ids.map((id) => ({ id, x: byId.get(id).x, y: byId.get(id).y }))
		};
		// Zeiger erst festhalten, wenn wirklich gezogen wird (sonst landet ein Doppelklick beim Hintergrund)
	}

	function move(e) {
		if (!drag) return;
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
		}
	}

	function up() {
		const d = drag;
		drag = null;
		if (d?.art === 'knoten' && d.moved) {
			senden({ op: 'move', nodes: d.start.map((s) => ({ id: s.id, x: byId.get(s.id).x, y: byId.get(s.id).y })) });
		}
	}

	function wheel(e) {
		e.preventDefault();
		const r = flaeche.getBoundingClientRect();
		const mx = e.clientX - r.left, my = e.clientY - r.top;
		const neu = Math.min(2.5, Math.max(0.25, view.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
		view = { scale: neu, x: mx - ((mx - view.x) * neu) / view.scale, y: my - ((my - view.y) * neu) / view.scale };
	}

	function zentrieren() {
		const r = flaeche.getBoundingClientRect();
		view = { x: r.width / 2 - (root?.x ?? 0), y: r.height / 2 - (root?.y ?? 0), scale: 1 };
	}

	// ---------- Bearbeiten ----------
	async function neueIdee(parent = selected ?? root, pos = null) {
		if (!canEdit || !parent) return;
		const geschwister = nodes.filter((n) => n.parent_id === parent.id).length;
		let x, y;
		if (pos) ({ x, y } = pos);
		else {
			// vom Großelternteil weg nach außen, bei der Mitte rundherum
			const opa = parent.parent_id != null ? byId.get(parent.parent_id) : null;
			const basis = opa ? Math.atan2(parent.y - opa.y, parent.x - opa.x) : 0;
			const winkel = opa ? basis + (geschwister % 2 ? 1 : -1) * Math.ceil(geschwister / 2) * 0.45 : (geschwister * Math.PI * 2) / 7 - Math.PI / 2;
			const radius = opa ? 190 : 230;
			x = parent.x + Math.cos(winkel) * radius;
			y = parent.y + Math.sin(winkel) * radius;
		}
		const res = await senden({ op: 'add', parent_id: parent.id, text: 'Neue Idee', x, y, color: parent.parent_id == null ? '#ffffff' : parent.color });
		if (res?.id) {
			selectedId = res.id;
			await bearbeiten(byId.get(res.id) ?? res.nodes.find((n) => n.id === res.id));
		}
	}

	async function bearbeiten(n) {
		if (!canEdit || !n) return;
		editingId = n.id;
		editText = n.text;
		await tick();
		const el = document.getElementById('knoten-edit');
		el?.focus();
		el?.select();
	}

	async function fertig(speichern = true) {
		const id = editingId;
		editingId = null;
		if (speichern && id != null) {
			const n = byId.get(id);
			const text = editText.trim() || '…';
			if (n && n.text !== text) {
				n.text = text;
				await senden({ op: 'update', id, text });
			}
		}
		flaeche?.focus({ preventScroll: true });
	}

	async function loeschen(n = selected) {
		if (!canEdit || !n || n.parent_id == null) return;
		const anz = nachfahren(n.id).length;
		if (anz > 1 && !confirm(`„${n.text}" und ${anz - 1} weitere Ideen darunter löschen?`)) return;
		selectedId = n.parent_id;
		await senden({ op: 'delete', id: n.id });
	}

	async function faerben(farbe) {
		if (!selected || !canEdit) return;
		selected.color = farbe;
		await senden({ op: 'update', id: selected.id, color: farbe });
	}

	function taste(e) {
		// nur Tasten, die direkt auf der Karte gedrückt werden (nicht beim Tippen im Textfeld)
		if (editingId != null || e.target !== flaeche) return;
		if (e.key === 'Tab') {
			if (!canEdit || e.shiftKey) return; // sonst kommt man mit der Tastatur nicht mehr heraus
			e.preventDefault();
			neueIdee();
		}
		else if (e.key === 'Enter' && selected) { e.preventDefault(); bearbeiten(selected); }
		else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); loeschen(); }
		else if (e.key === 'Escape') selectedId = null;
	}

	function hintergrundDoppel(e) {
		if (!canEdit || editingId != null) return;
		// Doppelklick doch auf einem Knoten gelandet? Dann bearbeiten statt neue Idee.
		const knotenEl = e.target instanceof Element ? e.target.closest('.knoten') : null;
		if (knotenEl) return;
		const frueher = vorherAuswahl && e.timeStamp - vorherAuswahl.t < 800 ? byId.get(vorherAuswahl.id) : null;
		neueIdee(frueher ?? root, zuWelt(e.clientX, e.clientY));
	}

	function pfad(a, b) {
		const mx = (a.x + b.x) / 2;
		return `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
	}
</script>

<div class="werkzeug reihe">
	{#if canEdit}
		<button class="gold klein" onclick={() => neueIdee()}>✨ Neue Idee</button>
		{#if selected}
			<button class="holz klein" onclick={() => bearbeiten(selected)}>✏️ Umbenennen</button>
			<span class="farben">
				{#each FARBEN as f}
					<button class={['farbe', { 'an': selected.color === f }]} style="background:{f}" aria-label="Farbe {f}" onclick={() => faerben(f)}></button>
				{/each}
			</span>
			{#if selected.parent_id != null}<button class="klein" onclick={() => loeschen()}>🔥 Löschen</button>{/if}
		{/if}
	{/if}
	<span class="rechts reihe">
		<button class="holz klein" onclick={() => (view.scale = Math.min(2.5, view.scale * 1.2))} aria-label="Hineinzoomen">＋</button>
		<button class="holz klein" onclick={() => (view.scale = Math.max(0.25, view.scale / 1.2))} aria-label="Herauszoomen">－</button>
		<button class="holz klein" onclick={zentrieren}>🧭 Mitte</button>
	</span>
</div>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
 class={['flaeche', { 'ziehen': drag?.art === 'pan' }]}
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
	onkeydown={taste}
	style="background-position:{view.x}px {view.y}px; background-size:{40 * view.scale}px {40 * view.scale}px"
>
	<div class="welt" style="transform: translate({view.x}px, {view.y}px) scale({view.scale})">
		<svg class="linien" aria-hidden="true">
			{#each nodes as n (n.id)}
				{#if n.parent_id != null && byId.get(n.parent_id)}
					<path d={pfad(byId.get(n.parent_id), n)} />
				{/if}
			{/each}
		</svg>
		{#each nodes as n (n.id)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
			 class={['knoten', { 'mitte': n.parent_id == null, 'gewaehlt': selectedId === n.id }]}
				title={n.updated_by_name ? `Zuletzt geändert von ${n.updated_by_name}` : undefined}
				style="left:{n.x}px; top:{n.y}px; --farbe:{n.color}"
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
					{n.text}
				{/if}
			</div>
		{/each}
	</div>

	{#if fehler}<div class="fehler">⚠️ {fehler}</div>{/if}
	<div class="hilfe">Ziehen = verschieben · Mausrad = zoomen · Doppelklick = neue Idee / umbenennen · Tab, Enter, Entf</div>
</div>

<style>
	.werkzeug { margin-bottom: .6rem; height: 2.6rem; flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; }
	.rechts { margin-left: auto; gap: .4rem; }
	.farben { display: inline-flex; gap: .25rem; }
	.farbe {
		width: 24px; height: 24px; padding: 0; border-radius: 50%;
		border: 2px solid var(--tinte-blass); box-shadow: none;
	}
	.farbe.an { outline: 3px solid var(--siegel); outline-offset: 1px; }
	.flaeche {
		position: relative;
		height: 68vh; min-height: 420px;
		overflow: hidden;
		border-radius: 10px;
		border: 3px solid var(--pergament-rand);
		cursor: grab;
		touch-action: none;
		user-select: none;
		background-color: #f8ecd0;
		background-image:
			radial-gradient(circle, rgba(110, 80, 40, .25) 1.2px, transparent 1.5px);
		box-shadow: inset 0 0 40px rgba(140, 95, 40, .35);
	}
	.flaeche:focus { outline: none; box-shadow: inset 0 0 40px rgba(140, 95, 40, .35), 0 0 0 3px var(--gold); }
	.flaeche.ziehen { cursor: grabbing; }
	.welt { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
	.linien { position: absolute; overflow: visible; left: 0; top: 0; width: 1px; height: 1px; }
	.linien path {
		fill: none; stroke: #5a3d22; stroke-width: 3; stroke-linecap: round;
		stroke-dasharray: 1 7; /* Tintenpunkte */
	}
	.knoten {
		position: absolute;
		transform: translate(-50%, -50%);
		width: max-content;
		max-width: 220px;
		padding: .55em .95em;
		background: var(--farbe);
		border: 2.5px solid #5a3d22;
		border-radius: 14px 8px 14px 8px;
		box-shadow: 3px 4px 0 rgba(90, 61, 34, .55);
		font-family: var(--schrift);
		text-align: center;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		cursor: pointer;
		transition: box-shadow .15s, scale .15s;
		animation: auftauchen .35s cubic-bezier(.3, 1.6, .6, 1);
	}
	.knoten:hover { scale: 1.04; }
	.knoten.gewaehlt { box-shadow: 0 0 0 4px var(--gold), 3px 4px 0 rgba(90, 61, 34, .55); }
	.knoten.mitte {
		font-family: var(--schrift-titel);
		font-size: 1.35rem;
		padding: 1em 1.4em;
		border-radius: 50%;
		border: 4px double #5a3d22;
		min-width: 140px;
	}
	.knoten textarea {
		width: 190px; border: none; background: rgba(255,255,255,.7);
		font: inherit; text-align: center; resize: none; padding: .2em;
	}
	.fehler {
		position: absolute; top: .6rem; left: 50%; translate: -50% 0;
		background: var(--siegel); color: white; padding: .3em 1em; border-radius: 999px;
	}
	.hilfe {
		position: absolute; bottom: .4rem; right: .6rem;
		font-size: .8rem; color: var(--tinte-blass); background: rgba(250, 240, 215, .85);
		padding: .15em .6em; border-radius: 6px; pointer-events: none;
	}
	@keyframes auftauchen { from { scale: .3; opacity: 0; } to { scale: 1; opacity: 1; } }
</style>
