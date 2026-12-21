<script>
	import { enhance } from '$app/forms';
	import { tick } from 'svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Wann from '#lib/components/Wann.svelte';
	import { MOD_STATUS, statusVon, linkName, repoName } from '#lib/mods.js';
	let { data, form } = $props();

	let filter = $state('alle');
	let abteilung = $state('alle');
	let suche = $state('');
	let offen = $state(null); // Mod im Dialog (neu: { id: 0, … })
	let fehler = $state('');
	let dialog;
	let speichernKnopf = $state(null);

	// Erst nach Abteilung und Suche filtern; die Zahlen an den Status-Knöpfen passen dann dazu
	const vorStatus = $derived.by(() => {
		const s = suche.trim().toLowerCase();
		return data.mods.filter(
			(m) =>
				(abteilung === 'alle' || String(m.department_id ?? '') === abteilung) &&
				(!s || m.name.toLowerCase().includes(s) || m.notiz.toLowerCase().includes(s))
		);
	});
	const anzahl = $derived(Object.fromEntries(MOD_STATUS.map((s) => [s.id, vorStatus.filter((m) => m.status === s.id).length])));
	const sichtbar = $derived(filter === 'alle' ? vorStatus : vorStatus.filter((m) => m.status === filter));
	const darfLoeschen = (m) => data.user.role === 'admin' || m.created_by === data.user.id;

	async function oeffnen(m = null) {
		fehler = '';
		offen = m
			? { ...m, department_id: m.department_id ?? '', owner_id: m.owner_id ?? '' }
			: { id: 0, name: '', version: '', status: 'geplant', url: '', repo_url: '', department_id: '', owner_id: '', notiz: '' };
		await tick(); // erst die Felder zeichnen, dann öffnen (sonst greift autofocus nicht)
		dialog.showModal();
	}

	// Enter in einem Feld speichert, löst aber nie „Löschen“ aus
	function enterSpeichert(e) {
		if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return;
		e.preventDefault();
		if (speichernKnopf && !speichernKnopf.disabled) e.currentTarget.requestSubmit(speichernKnopf);
	}

	// Speichern oder Löschen: danach Dialog schließen, bei Fehlern offen lassen und den Grund zeigen
	const absenden = ({ action, cancel }) => {
		if (action.search.includes('loeschen') && !confirm(`„${offen.name}“ wirklich aus der Liste löschen?`)) return cancel();
		return async ({ result, update }) => {
			if (result.type === 'failure' || result.type === 'error') {
				fehler = result.data?.fehler ?? 'Speichern hat nicht geklappt (Verbindung weg?). Versuch es gleich noch mal.';
				return;
			}
			dialog.close();
			await update();
		};
	};
</script>

<svelte:head><title>Mods · Werkbank</title></svelte:head>

<div class="reihe oben">
	<h1 class="seitentitel">Mods</h1>
	<button onclick={() => oeffnen()}>＋ Mod eintragen</button>
</div>

<div class="reihe filter">
	<div class="umschalter" role="group" aria-label="Nach Status filtern">
		<button aria-pressed={filter === 'alle'} onclick={() => (filter = 'alle')}>Alle {vorStatus.length}</button>
		{#each MOD_STATUS as s (s.id)}
			<button aria-pressed={filter === s.id} onclick={() => (filter = s.id)}>{s.icon} {s.name} {anzahl[s.id]}</button>
		{/each}
	</div>
	<select bind:value={abteilung} aria-label="Nach Abteilung filtern">
		<option value="alle">Alle Abteilungen</option>
		{#each data.departments as d (d.id)}<option value={String(d.id)}>{d.emoji} {d.name}</option>{/each}
	</select>
	<input type="search" bind:value={suche} placeholder="🔍 Suchen …" aria-label="Mods suchen" />
</div>

{#if form?.fehler && !offen}<p class="fehler">⚠️ {form.fehler}</p>{/if}

<div class="panel">
	{#if sichtbar.length}
		<ul class="mods">
			{#each sichtbar as m (m.id)}
				{const st = $derived(statusVon(m.status))}
				<li class={['mod', `s-${m.status}`]}>
					<div class="zeile">
						<button class="name" onclick={() => oeffnen(m)} title="Bearbeiten">{m.name}</button>
						{#if m.version}<span class="marke version">{m.version}</span>{/if}
						<span class="marke status">{st.icon} {st.name}</span>
						{#if m.dep_name}<span class="marke" style="background:{m.dep_color}">{m.dep_emoji} {m.dep_name}</span>{/if}
						<span class="rechts">
							{#if m.url}<a href={m.url} target="_blank" rel="noopener noreferrer nofollow">🔗 {linkName(m.url)}</a>{/if}
							{#if m.repo_url}<a href={m.repo_url} target="_blank" rel="noopener noreferrer nofollow">💻 {repoName(m.repo_url)}</a>{/if}
							{#if m.owner_id}<Avatar user={{ name: m.owner_name, avatar_url: m.owner_avatar, color: m.owner_color }} size={26} />{/if}
						</span>
					</div>
					{#if m.notiz}<p class="notiz">{m.notiz}</p>{/if}
				</li>
			{/each}
		</ul>
	{:else if data.mods.length}
		<p class="blass">Nichts gefunden. Anderer Filter?</p>
	{:else}
		<div class="leer">
			<p><b>Noch keine Mods in der Liste.</b></p>
			<p class="blass">Trag ein, welche Mods ins Modpack sollen: mit Version, Link zu Modrinth oder CurseForge und dem GitHub-Repo.</p>
			<button onclick={() => oeffnen()}>＋ Erste Mod eintragen</button>
		</div>
	{/if}
</div>

<dialog bind:this={dialog} class="panel" onclose={() => (offen = null)}>
	{#if offen}
		<!-- Enter-Taste abfangen, damit sie nie „Löschen“ auslöst (das Formular selbst bleibt normal bedienbar) -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form method="POST" action="?/speichern" use:enhance={absenden} onkeydown={enterSpeichert}>
			<h2>{offen.id ? offen.name : 'Mod eintragen'}</h2>
			<input type="hidden" name="id" value={offen.id} />
			<div class="felder">
				<label class="breit">Name
					<!-- svelte-ignore a11y_autofocus -->
					<input name="name" bind:value={offen.name} maxlength="80" required autofocus={!offen.id} placeholder="z. B. Create" />
				</label>
				<label>Version
					<input name="version" bind:value={offen.version} maxlength="40" placeholder="z. B. 6.0.4" />
				</label>
				<label>Status
					<select name="status" bind:value={offen.status}>
						{#each MOD_STATUS as s (s.id)}<option value={s.id}>{s.icon} {s.name}</option>{/each}
					</select>
				</label>
				<label class="breit">Link (Modrinth, CurseForge oder Website)
					<input name="url" bind:value={offen.url} maxlength="300" inputmode="url" placeholder="https://modrinth.com/mod/…" />
				</label>
				<label class="breit">Quellcode (GitHub)
					<input name="repo_url" bind:value={offen.repo_url} maxlength="300" inputmode="url" placeholder="https://github.com/…" />
				</label>
				<label>Abteilung
					<select name="department_id" bind:value={offen.department_id}>
						<option value="">keine</option>
						{#each data.departments as d (d.id)}<option value={d.id}>{d.emoji} {d.name}</option>{/each}
					</select>
				</label>
				<label>Zuständig
					<select name="owner_id" bind:value={offen.owner_id}>
						<option value="">niemand</option>
						{#each data.users as u (u.id)}<option value={u.id}>{u.name}</option>{/each}
					</select>
				</label>
				<label class="breit">Notiz
					<textarea name="notiz" bind:value={offen.notiz} rows="3" maxlength="1000" placeholder="Warum diese Mod? Was ist zu beachten?"></textarea>
				</label>
			</div>
			{#if fehler}<p class="fehler">⚠️ {fehler}</p>{/if}
			{#if offen.id && offen.updated_by_name}
				<p class="blass klein">Zuletzt geändert von {offen.updated_by_name}, <Wann zeit={offen.updated_at} /></p>
			{/if}
			<div class="reihe aktionen">
				{#if offen.id && darfLoeschen(offen)}
					<button class="gefahr" formaction="?/loeschen" formnovalidate>🗑️ Löschen</button>
				{/if}
				<span class="luecke"></span>
				<button type="button" class="holz" onclick={() => dialog.close()}>Abbrechen</button>
				<button type="submit" bind:this={speichernKnopf}>Speichern</button>
			</div>
		</form>
	{/if}
</dialog>

<style>
	.oben { justify-content: space-between; margin-bottom: .2rem; }
	.oben h1 { margin: 0; }
	.filter { margin: .8rem 0 1rem; gap: .6rem; }
	.filter input { flex: 1 1 12rem; min-width: 0; max-width: 20rem; }
	.mods { list-style: none; margin: 0; padding: 0; }
	.mod { padding: .6rem 0; border-bottom: 2px solid var(--flaeche-2); }
	.mod:last-child { border-bottom: none; }
	.zeile { display: flex; align-items: center; gap: .45rem; flex-wrap: wrap; }
	/* Name als schlichter Text-Knopf (öffnet den Dialog) */
	.name {
		all: unset; cursor: pointer;
		font-family: var(--schrift-titel); font-weight: 600; font-size: 1.1rem; color: var(--text);
	}
	.name:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
	.name:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
	.version { background: var(--weiss); font-family: var(--schrift-titel); font-weight: 500; }
	.status { background: var(--flaeche-2); }
	.s-test .status { background: var(--gold-hell); }
	.s-drin .status { background: var(--gruen-blass); }
	.s-raus .name { color: var(--text-blass); text-decoration: line-through; }
	.rechts { margin-left: auto; display: inline-flex; align-items: center; gap: .8rem; flex-wrap: wrap; }
	.rechts a { font-size: .92rem; white-space: nowrap; }
	.notiz { margin: .3rem 0 0; color: var(--text-blass); font-size: .92rem; white-space: pre-line; overflow-wrap: anywhere; }
	.leer { text-align: center; padding: 1.5rem .5rem; }
	.leer p { margin: 0 0 .5rem; }
	.leer button { margin-top: .5rem; }

	dialog { position: fixed; width: min(620px, 94vw); }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	dialog h2 { margin-bottom: .4rem; overflow-wrap: anywhere; }
	.felder { display: grid; grid-template-columns: 1fr 1fr; gap: .2rem .8rem; }
	.felder label { display: block; margin-top: .5rem; font-weight: 600; }
	.felder .breit { grid-column: 1 / -1; }
	.felder input, .felder select, .felder textarea { width: 100%; margin-top: .2rem; font-weight: normal; }
	.klein { font-size: .85rem; margin: .6rem 0 0; }
	.aktionen { margin-top: 1rem; }
	.luecke { flex: 1; }
	@media (max-width: 600px) {
		.felder { grid-template-columns: 1fr; }
		.rechts { margin-left: 0; width: 100%; gap: .2rem .8rem; }
		.rechts a { white-space: normal; overflow-wrap: anywhere; }
		.rechts :global(.avatar) { order: -1; }
		.aktionen .luecke { display: none; }
		.aktionen > button:not(.gefahr) { flex: 1 1 40%; justify-content: center; }
		.aktionen > .gefahr { order: 2; }
	}
</style>
