<!-- Kanban-Board: Offen / In Arbeit / Fertig. Karten per Ziehen verschieben, Klick irgendwo auf die Karte zum Bearbeiten. -->
<script>
	import { onMount, tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Avatar from './Avatar.svelte';

	/**
	 * departments: Abteilungen, in denen man Aufgaben anlegen darf.
	 * fixedDepartment: Board einer einzelnen Abteilung.
	 * standardDepartment: wohin neue Aufgaben auf dem Gesamt-Brett kommen.
	 * assignToMe: neue Aufgaben gleich dieser Person zuweisen (Ansicht „Nur meine").
	 * oeffneId: diese Aufgabe gleich im Dialog öffnen (z. B. vom Abzeichen in der Mindmap aus).
	 */
	let { tasks, users, departments, fixedDepartment = null, standardDepartment = null, assignToMe = null, canEdit = true, oeffneId = null } = $props();

	const SPALTEN = [
		{ id: 'offen', name: 'Offen', icon: '📋' },
		{ id: 'arbeit', name: 'In Arbeit', icon: '⛏️' },
		{ id: 'fertig', name: 'Fertig', icon: '✅' }
	];

	// Lokale Kopie, damit verschobene Karten sofort umspringen. Wird bei neuen Daten vom Server ersetzt.
	// svelte-ignore state_referenced_locally
	let lokal = $state(tasks.map((t) => ({ ...t })));
	$effect(() => { lokal = tasks.map((t) => ({ ...t })); });

	let gezogen = $state(null);
	let ueber = $state(null);
	let neuIn = $state(null);
	let neuTitel = $state('');
	let offen = $state(null); // Aufgabe im Bearbeiten-Dialog
	let fehler = $state('');
	let funken = $state([]);
	let dialog;

	const darf = (t) => canEdit && departments.some((d) => d.id === t.department_id);

	async function api(method, body) {
		const res = await fetch('/api/aufgaben', {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		if (!res.ok) {
			const info = await res.json().catch(() => null);
			fehler = info?.message || (res.status === 429 ? 'Langsam! Zu viele Änderungen.' : 'Hat nicht geklappt');
			setTimeout(() => (fehler = ''), 4000);
		}
		await invalidateAll();
		return res.ok;
	}

	function feiern(e) {
		const x = e?.clientX ?? innerWidth / 2, y = e?.clientY ?? innerHeight / 2;
		const neu = Array.from({ length: 14 }, (_, i) => ({
			id: Math.random(), x, y,
			dx: Math.cos((i / 14) * Math.PI * 2) * (60 + Math.random() * 60),
			dy: Math.sin((i / 14) * Math.PI * 2) * (60 + Math.random() * 60) - 40,
			e: ['✨', '💎', '🟩', '⭐'][i % 4]
		}));
		funken = [...funken, ...neu];
		setTimeout(() => (funken = funken.filter((f) => !neu.includes(f))), 900);
	}

	async function ablegen(e, status) {
		e.preventDefault();
		ueber = null;
		const t = lokal.find((x) => x.id === gezogen);
		gezogen = null;
		if (!t || t.status === status) return;
		t.status = status;
		if (status === 'fertig') feiern(e);
		await api('PATCH', { id: t.id, status });
	}

	async function anlegen(status) {
		const titel = neuTitel.trim();
		if (!titel) { neuIn = null; return; }
		const depId = fixedDepartment ?? standardDepartment ?? departments[0]?.id;
		neuTitel = '';
		await api('POST', { department_id: depId, title: titel, status, assignee_id: assignToMe });
	}

	/** Link zurück zur Idee in der Mindmap, aus der die Aufgabe entstanden ist */
	const zurIdee = (t) => `/a/${t.map_slug}/karte/${t.map_id}?idee=${t.node_id}`;

	let hinweis = $state('');
	onMount(() => {
		if (oeffneId == null) return;
		const t = lokal.find((x) => x.id === Number(oeffneId));
		if (t) oeffnen(t);
		else hinweis = 'Diese Aufgabe gibt es nicht mehr oder sie ist schon länger erledigt und steht nicht mehr auf dem Brett.';
	});

	let beimOeffnen = null; // so sah die Aufgabe beim Öffnen des Dialogs aus
	async function oeffnen(t) {
		offen = { ...t, assignee_id: t.assignee_id ?? '' };
		beimOeffnen = { ...offen };
		await tick(); // erst die Felder zeichnen, dann öffnen (sonst greift autofocus nicht)
		dialog.showModal();
	}

	async function speichern() {
		const t = offen;
		dialog.close();
		// Nur schicken, was im Dialog geändert wurde. Sonst setzt ein älteres Brett zurück,
		// was jemand anderes inzwischen geändert hat (Status, Zuständig, Beschreibung …).
		const aenderung = { id: t.id };
		for (const f of ['title', 'description', 'status', 'assignee_id', 'department_id']) if (t[f] !== beimOeffnen[f]) aenderung[f] = t[f];
		if (Object.keys(aenderung).length === 1) return;
		if ('assignee_id' in aenderung) aenderung.assignee_id = aenderung.assignee_id === '' ? null : Number(aenderung.assignee_id);
		if ('department_id' in aenderung) aenderung.department_id = Number(aenderung.department_id);
		await api('PATCH', aenderung);
	}

	async function entfernen() {
		if (!confirm(`„${offen.title}" wirklich löschen?`)) return;
		const id = offen.id;
		dialog.close();
		await api('DELETE', { id });
	}
</script>

{#if fehler}<p class="fehler">⚠️ {fehler}</p>{/if}
{#if hinweis}<p class="hinweis blass">ℹ️ {hinweis}</p>{/if}

<div class="board">
	{#each SPALTEN as s (s.id)}
		{const karten = $derived(lokal.filter((t) => t.status === s.id))}
		<section
		 class={['spalte', { 'ueber': ueber === s.id }]}
			role="list"
			ondragover={(e) => { e.preventDefault(); ueber = s.id; }}
			ondragleave={() => (ueber = null)}
			ondrop={(e) => ablegen(e, s.id)}
		>
			<h3>{s.icon} {s.name} <span class="anzahl">{karten.length}</span></h3>

			{#each karten as t (t.id)}
				<!-- Die ganze Karte öffnet beim Klick (nicht nur der Titel). Mit der Tastatur geht es über den Titel-Knopf,
				     dessen Klick hier hochblubbert. Der Link zur Mindmap-Idee bleibt ein Link. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<div
				 class={['aufgabe', { 'fertig': t.status === 'fertig' }]}
					role="listitem"
					onclick={(e) => { if (!e.target.closest('a')) oeffnen(t); }}
					draggable={darf(t)}
					ondragstart={(e) => {
						gezogen = t.id;
						e.dataTransfer?.setData('text/plain', String(t.id));
						if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
					}}
					ondragend={() => (gezogen = null)}
				>
					<button class="titelknopf">{t.title}</button>
					<div class="unten">
						{#if !fixedDepartment}
							<span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span>
						{/if}
						{#if t.description}<span title="Hat Beschreibung">📝</span>{/if}
						{#if t.map_id}<a class="idee" href={zurIdee(t)} title="Aus der Mindmap „{t.map_title}“" aria-label="Zur Idee in der Mindmap „{t.map_title}“">🗺️</a>{/if}
						<span class="wer">
							{#if t.assignee_id}
								<Avatar user={{ name: t.assignee_name, avatar_url: t.assignee_avatar, color: t.assignee_color }} size={24} />
							{:else}
								<span class="blass klein">niemand</span>
							{/if}
						</span>
					</div>
				</div>
			{/each}

			{#if canEdit && departments.length}
				{#if neuIn === s.id}
					<!-- svelte-ignore a11y_autofocus -->
					<input
						class="neu"
						bind:value={neuTitel}
						placeholder="Was ist zu tun?"
						maxlength="200"
						autofocus
						onkeydown={(e) => {
							if (e.key === 'Enter') anlegen(s.id);
							if (e.key === 'Escape') { neuTitel = ''; neuIn = null; }
						}}
						onblur={() => { if (neuIn === s.id) anlegen(s.id); }}
					/>
				{:else}
					<button class="leise plus" onclick={() => { neuIn = s.id; neuTitel = ''; }}>＋ Aufgabe</button>
				{/if}
			{/if}
		</section>
	{/each}
</div>

{#each funken as f (f.id)}
	<span class="funke" style="left:{f.x}px; top:{f.y}px; --dx:{f.dx}px; --dy:{f.dy}px">{f.e}</span>
{/each}

<dialog bind:this={dialog} class="panel">
	{#if offen}
		{const editierbar = $derived(darf(offen))}
		<form method="dialog" onsubmit={(e) => { e.preventDefault(); speichern(); }}>
			<input class="gross" bind:value={offen.title} maxlength="200" required disabled={!editierbar} />
			{#if offen.map_id}
				<p class="herkunft">🗺️ Aus der Mindmap <a href={zurIdee(offen)}>„{offen.map_title}“</a></p>
			{/if}
			<label>Beschreibung
				<textarea bind:value={offen.description} rows="5" maxlength="5000" disabled={!editierbar}></textarea>
			</label>
			<div class="felder">
				<label>Zuständig
					<select bind:value={offen.assignee_id} disabled={!editierbar}>
						<option value="">niemand</option>
						{#each users as u (u.id)}<option value={u.id}>{u.name}</option>{/each}
					</select>
				</label>
				<label>Status
					<select bind:value={offen.status} disabled={!editierbar}>
						{#each SPALTEN as s (s.id)}<option value={s.id}>{s.icon} {s.name}</option>{/each}
					</select>
				</label>
				<label>Abteilung
					<select bind:value={offen.department_id} disabled={!editierbar}>
						{#each departments as d (d.id)}<option value={d.id}>{d.emoji} {d.name}</option>{/each}
						{#if !departments.some((d) => d.id === offen.department_id)}
							<option value={offen.department_id}>{offen.dep_emoji} {offen.dep_name}</option>
						{/if}
					</select>
				</label>
			</div>
			{#if editierbar && !offen.darf_loeschen}
				<p class="blass klein loeschhinweis">{offen.created_by_name ? `Löschen kann nur ${offen.created_by_name} oder der Admin.` : 'Löschen kann nur der Admin.'}</p>
			{/if}
			<div class="reihe aktionen">
				{#if editierbar}
					{#if offen.darf_loeschen}<button type="button" class="gefahr" onclick={entfernen}>🗑️ Löschen</button>{/if}
					<span style="flex:1"></span>
					<button type="button" class="holz" onclick={() => dialog.close()}>Abbrechen</button>
					<button type="submit" class="gold">Speichern</button>
				{:else}
					<span class="blass">
						Du bist nicht in dieser Abteilung und kannst nur lesen{offen.darf_loeschen ? '. Deine eigene Aufgabe kannst du aber löschen.' : '.'}
					</span>
					{#if offen.darf_loeschen}<button type="button" class="gefahr" onclick={entfernen}>🗑️ Löschen</button>{/if}
					<span style="flex:1"></span>
					<!-- Erster Fokus auf Schließen, nicht auf Löschen (Enter soll nur schließen) -->
					<!-- svelte-ignore a11y_autofocus -->
					<button type="button" class="holz" autofocus onclick={() => dialog.close()}>Schließen</button>
				{/if}
			</div>
		</form>
	{/if}
</dialog>

<style>
	.board { display: grid; grid-template-columns: repeat(3, minmax(220px, 1fr)); gap: 1rem; overflow-x: auto; }
	/* Spalten wie Inventar-Mulden */
	.spalte {
		background: var(--flaeche-2);
		border: 2px solid var(--rand);
		border-radius: var(--radius);
		box-shadow: inset 3px 3px 0 rgba(0, 0, 0, .1), inset -2px -2px 0 rgba(255, 255, 255, .6);
		padding: .8rem;
		min-height: 300px;
		transition: background-color .12s;
	}
	.spalte.ueber { background: var(--gruen-blass); }
	h3 { display: flex; align-items: center; gap: .4rem; }
	.anzahl {
		margin-left: auto; font-family: var(--schrift-titel); font-size: .85rem;
		background: var(--grund-2); color: var(--weiss); border: 2px solid var(--schwarz); border-radius: var(--radius); padding: 0 .5em;
	}
	.aufgabe {
		background: var(--weiss);
		border: 2px solid var(--rand);
		border-radius: var(--radius);
		padding: .55rem .7rem;
		margin-bottom: .6rem;
		box-shadow: var(--schatten-klein);
		cursor: pointer;
		transition: transform .12s, box-shadow .12s;
	}
	.aufgabe:hover { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 rgba(0, 0, 0, .25); }
	.aufgabe.fertig { background: var(--gruen-blass); }
	.aufgabe.fertig .titelknopf { text-decoration: line-through; text-decoration-color: var(--gruen); text-decoration-thickness: 2px; }
	.titelknopf {
		all: unset; cursor: pointer; display: block; width: 100%;
		font-family: var(--schrift); font-weight: 600; color: var(--text);
	}
	.titelknopf:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
	.unten { display: flex; align-items: center; gap: .4rem; margin-top: .4rem; font-size: .85rem; }
	.wer { margin-left: auto; }
	.idee { text-decoration: none; }
	.herkunft { margin: .4rem 0 0; font-size: .9rem; color: var(--text-blass); }
	.marke { font-size: .72rem; }
	.klein { font-size: .8rem; }
	.plus { width: 100%; justify-content: center; border: 2px dashed var(--rand-hell); }
	.plus:hover { border-color: var(--text-blass); }
	.neu { width: 100%; }
	/* fest im Bild, damit die Seite beim Öffnen nicht nach oben springt (.panel setzt sonst position: relative) */
	dialog { position: fixed; width: min(560px, 92vw); }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	.hinweis { margin: 0 0 .8rem; }
	dialog label { display: block; margin-top: .7rem; font-weight: 600; }
	dialog textarea, dialog select { width: 100%; font-weight: normal; margin-top: .2rem; }
	.gross { width: 100%; font-family: var(--schrift-titel); font-weight: 500; font-size: 1.3rem; }
	.felder { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; }
	.aktionen { margin-top: 1.2rem; }
	.loeschhinweis { margin: 1rem 0 -.4rem; }
	.funke {
		position: fixed; pointer-events: none; font-size: 1.4rem; z-index: 100;
		animation: funke .9s ease-out forwards;
	}
	@keyframes funke {
		to { transform: translate(var(--dx), var(--dy)) rotate(180deg); opacity: 0; }
	}
	@media (max-width: 700px) {
		.board { grid-template-columns: 1fr; }
		.spalte { min-height: 0; }
		.felder { grid-template-columns: 1fr; }
		/* Handy: Abbrechen und Speichern nebeneinander, Löschen darunter */
		.aktionen > span:not(.blass) { display: none; }
		.aktionen > button:not(.gefahr) { flex: 1 1 40%; justify-content: center; }
		.aktionen > .gefahr { order: 2; }
		/* Nur lesen: Schließen über die ganze Breite, Löschen darunter */
		.aktionen > .blass ~ .holz { flex-basis: 100%; }
	}
</style>
