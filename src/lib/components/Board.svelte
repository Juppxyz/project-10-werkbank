<!-- Kanban-Board: Offen / In Arbeit / Fertig. Karten per Ziehen verschieben, Klick zum Bearbeiten. -->
<script>
	import { invalidateAll } from '$app/navigation';
	import Avatar from './Avatar.svelte';

	/**
	 * departments: Abteilungen, in denen man Aufgaben anlegen darf.
	 * fixedDepartment: Board einer einzelnen Abteilung.
	 * standardDepartment: wohin neue Aufgaben auf dem Gesamt-Brett kommen.
	 * assignToMe: neue Aufgaben gleich dieser Person zuweisen (Ansicht „Nur meine").
	 */
	let { tasks, users, departments, fixedDepartment = null, standardDepartment = null, assignToMe = null, canEdit = true } = $props();

	const SPALTEN = [
		{ id: 'offen', name: 'Offen', icon: '📜' },
		{ id: 'arbeit', name: 'In Arbeit', icon: '⚒️' },
		{ id: 'fertig', name: 'Fertig', icon: '🏆' }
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
			e: ['✨', '⭐', '🪙', '🎉'][i % 4]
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

	function oeffnen(t) {
		offen = { ...t, assignee_id: t.assignee_id ?? '' };
		dialog.showModal();
	}

	async function speichern() {
		const t = offen;
		dialog.close();
		await api('PATCH', {
			id: t.id, title: t.title, description: t.description, status: t.status,
			assignee_id: t.assignee_id === '' ? null : Number(t.assignee_id),
			department_id: Number(t.department_id)
		});
	}

	async function entfernen() {
		if (!confirm(`„${offen.title}" wirklich löschen?`)) return;
		const id = offen.id;
		dialog.close();
		await api('DELETE', { id });
	}
</script>

{#if fehler}<p class="fehler">⚠️ {fehler}</p>{/if}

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
				<div
				 class={['aufgabe', { 'fertig': t.status === 'fertig' }]}
					role="listitem"
					draggable={darf(t)}
					ondragstart={(e) => {
						gezogen = t.id;
						e.dataTransfer?.setData('text/plain', String(t.id));
						if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
					}}
					ondragend={() => (gezogen = null)}
				>
					<button class="titelknopf" onclick={() => oeffnen(t)}>{t.title}</button>
					<div class="unten">
						{#if !fixedDepartment}
							<span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span>
						{/if}
						{#if t.description}<span title="Hat Beschreibung">📝</span>{/if}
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

<dialog bind:this={dialog} class="pergament">
	{#if offen}
		{const editierbar = $derived(darf(offen))}
		<form method="dialog" onsubmit={(e) => { e.preventDefault(); speichern(); }}>
			<input class="gross" bind:value={offen.title} maxlength="200" required disabled={!editierbar} />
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
			<div class="reihe aktionen">
				{#if editierbar}
					<button type="button" class="leise" onclick={entfernen}>🔥 Löschen</button>
					<span style="flex:1"></span>
					<button type="button" class="holz" onclick={() => dialog.close()}>Abbrechen</button>
					<button type="submit" class="gold">Speichern</button>
				{:else}
					<span class="blass">Du bist nicht in dieser Abteilung und kannst nur lesen.</span>
					<span style="flex:1"></span>
					<button type="button" class="holz" onclick={() => dialog.close()}>Schließen</button>
				{/if}
			</div>
		</form>
	{/if}
</dialog>

<style>
	.board { display: grid; grid-template-columns: repeat(3, minmax(220px, 1fr)); gap: 1rem; overflow-x: auto; }
	.spalte {
		background: rgba(90, 61, 34, .12);
		border: 2px dashed var(--pergament-rand);
		border-radius: 12px;
		padding: .8rem;
		min-height: 300px;
		transition: background .15s, transform .15s;
	}
	.spalte.ueber { background: rgba(212, 164, 55, .3); transform: scale(1.01); }
	h3 { display: flex; align-items: center; gap: .4rem; }
	.anzahl {
		margin-left: auto; font-family: var(--schrift); font-size: .85rem;
		background: var(--holz); color: var(--pergament); border-radius: 999px; padding: .05em .6em;
	}
	.aufgabe {
		background: var(--pergament-hell);
		border: 2px solid #5a3d22;
		border-radius: 8px;
		padding: .55rem .7rem;
		margin-bottom: .6rem;
		box-shadow: 2px 3px 0 rgba(90, 61, 34, .5);
		cursor: grab;
		transition: transform .15s;
	}
	.aufgabe:hover { transform: rotate(-1deg) translateY(-2px); }
	.aufgabe.fertig .titelknopf { text-decoration: line-through; text-decoration-color: var(--siegel); }
	.titelknopf {
		all: unset; cursor: pointer; display: block; width: 100%;
		font-family: var(--schrift); font-weight: 700; color: var(--tinte);
	}
	.unten { display: flex; align-items: center; gap: .4rem; margin-top: .4rem; font-size: .85rem; }
	.wer { margin-left: auto; }
	.marke { font-size: .75rem; padding: .05em .5em; border-radius: 999px; border: 1px solid rgba(0,0,0,.2); }
	.klein { font-size: .8rem; }
	.plus { width: 100%; }
	.neu { width: 100%; }
	.fehler { background: var(--siegel); color: white; padding: .3em 1em; border-radius: 8px; }
	dialog { border: none; width: min(560px, 92vw); }
	dialog::backdrop { background: rgba(30, 15, 5, .6); backdrop-filter: blur(2px); }
	dialog label { display: block; margin-top: .7rem; font-weight: 700; }
	dialog textarea, dialog select { width: 100%; font-weight: normal; margin-top: .2rem; }
	.gross { width: 100%; font-family: var(--schrift-titel); font-size: 1.3rem; }
	.felder { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; }
	.aktionen { margin-top: 1.2rem; }
	.funke {
		position: fixed; pointer-events: none; font-size: 1.4rem; z-index: 100;
		animation: funke .9s ease-out forwards;
	}
	@keyframes funke {
		to { transform: translate(var(--dx), var(--dy)) rotate(180deg); opacity: 0; }
	}
	@media (max-width: 700px) {
		.board { grid-template-columns: 1fr; }
		.felder { grid-template-columns: 1fr; }
	}
</style>
