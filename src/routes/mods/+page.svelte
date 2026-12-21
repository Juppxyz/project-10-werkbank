<script>
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Wann from '#lib/components/Wann.svelte';
	import { MOD_STATUS, statusVon, linkName, repoName } from '#lib/mods.js';
	import { kategorieName, kategorieSchluessel, passendeKategorien, MAX_KATEGORIEN_PRO_MOD, MAX_KATEGORIE_LAENGE } from '#lib/mods.js';
	let { data, form } = $props();

	let filter = $state('alle');
	let abteilung = $state('alle');
	let kategorie = $state('alle'); // Filter: Nummer der Kategorie als Text
	// verschwindet eine Kategorie (keine Mod hat sie mehr), zeigt der Filter wieder alle
	const katFilter = $derived(data.kategorien.some((k) => String(k.id) === kategorie) ? kategorie : 'alle');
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
				(katFilter === 'alle' || m.kategorien.some((k) => String(k.id) === katFilter)) &&
				(!s || m.name.toLowerCase().includes(s) || m.notiz.toLowerCase().includes(s) || m.kategorien.some((k) => k.name.toLowerCase().includes(s)))
		);
	});
	const anzahl = $derived(Object.fromEntries(MOD_STATUS.map((s) => [s.id, vorStatus.filter((m) => m.status === s.id).length])));
	const sichtbar = $derived(filter === 'alle' ? vorStatus : vorStatus.filter((m) => m.status === filter));
	const darfLoeschen = (m) => data.user.role === 'admin' || m.created_by === data.user.id;

	async function oeffnen(m = null) {
		fehler = '';
		katEingabe = '';
		katNochmal = '';
		offen = m
			? { ...m, department_id: m.department_id ?? '', owner_id: m.owner_id ?? '', kategorien: m.kategorien.map((k) => k.name) }
			: { id: 0, name: '', version: '', status: 'geplant', url: '', repo_url: '', department_id: '', owner_id: '', notiz: '', kategorien: [] };
		vorher = new Set(offen.kategorien.map(kategorieSchluessel));
		await tick(); // erst die Felder zeichnen, dann öffnen (sonst greift autofocus nicht)
		dialog.showModal();
	}

	// ---------- Kategorien im Dialog ----------
	let katEingabe = $state('');
	let katFeld = $state(null);
	let katNochmal = $state(''); // nach dem ersten Enter bei ähnlichen Vorschlägen: Enter noch mal legt neu an
	let vorher = $state.raw(new Set()); // Kategorien der Mod beim Öffnen (Schlüssel)
	const KAT_ZEIGEN = 12; // beim Tippen so viele Vorschläge auf einmal
	const KAT_ZEIGEN_LEER = 6; // ohne Eingabe nur die meistgenutzten, damit der Dialog ruhig bleibt
	const gewaehlt = $derived(new Set((offen?.kategorien ?? []).map(kategorieSchluessel)));
	const verfuegbar = $derived(data.kategorien.filter((k) => !gewaehlt.has(kategorieSchluessel(k.name))));
	const katText = $derived(katEingabe.trim());
	const katTreffer = $derived(katText ? passendeKategorien(katText, verfuegbar) : []);
	const katGleich = $derived(katTreffer.find((t) => t.art === 'gleich')?.k ?? null);
	const katSchonDabei = $derived(!!katText && gewaehlt.has(kategorieSchluessel(katText)));
	const katNeu = $derived(katGleich || katSchonDabei ? '' : kategorieName(katText));
	const katVoll = $derived((offen?.kategorien.length ?? 0) >= MAX_KATEGORIEN_PRO_MOD);
	// Ohne Eingabe: die meistgenutzten. Mit Eingabe: was dazu passt (auch anders geschrieben oder vertippt).
	const katAlle = $derived(
		katText ? katTreffer : [...verfuegbar].sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name, 'de')).map((k) => ({ k, art: 'teil' }))
	);
	const katGrenze = $derived(katText ? KAT_ZEIGEN : KAT_ZEIGEN_LEER);
	const katVorschlaege = $derived(katAlle.slice(0, katGrenze));
	const nurAehnlich = $derived(katVorschlaege.length > 0 && katVorschlaege.every((t) => t.art === 'aehnlich'));
	// Hat nur diese Mod die Kategorie, darf man ihre Schreibweise ändern („rpg“ → „RPG“)
	const katNurHier = $derived(!!katGleich && katGleich.anzahl === 1 && vorher.has(kategorieSchluessel(katGleich.name)));
	// Was Enter (oder Speichern) aus der Eingabe macht: die vorhandene Kategorie oder eine neue
	const katAusEingabe = $derived(katGleich && !katNurHier ? katGleich.name : katText);
	// Ähnliche gibt es, aber keine gleiche: erst nachfragen, dann neu anlegen
	const katErstFragen = $derived(!katGleich && katTreffer.length > 0 && katNochmal !== katText);
	const katOhneBuchstaben = $derived(!!katText && !kategorieSchluessel(katText));
	// Für Screenreader: was gerade unter dem Feld steht
	const katAnsage = $derived(
		!katText
			? ''
			: katSchonDabei
				? `${katText} ist schon dabei`
				: katOhneBuchstaben
					? 'Bitte mit mindestens einem Buchstaben oder einer Zahl'
					: katNochmal === katText && katNeu
						? `Noch mal Enter legt ${katNeu} neu an`
						: katVorschlaege.length
							? `${nurAehnlich ? 'Meintest du' : 'Vorhanden'}: ${katVorschlaege.slice(0, 3).map((t) => t.k.name).join(', ')}`
							: katNeu
								? `Enter legt ${katNeu} neu an`
								: ''
	);

	function katHinzu(name) {
		const n = kategorieName(name);
		if (!n || !offen || katVoll) return;
		if (!gewaehlt.has(kategorieSchluessel(n))) offen.kategorien = [...offen.kategorien, n];
		katEingabe = '';
		katNochmal = '';
		katFeld?.focus();
	}

	async function katWeg(name) {
		offen.kategorien = offen.kategorien.filter((k) => k !== name);
		await tick(); // erst das Feld wieder freigeben, dann den Fokus hinein (der ✕-Knopf ist weg)
		katFeld?.focus();
	}

	function katTaste(e) {
		if (e.key === 'Enter' && !e.isComposing) {
			// Enter übernimmt die Kategorie (die vorhandene, falls es sie schon gibt), speichert aber nicht.
			// Gibt es nur ähnliche, zeigt das erste Enter sie an, erst das zweite legt neu an.
			e.preventDefault();
			e.stopPropagation();
			if (!katText || katVoll) return;
			if (katErstFragen) katNochmal = katText;
			else katHinzu(katAusEingabe);
		} else if (e.key === 'Backspace' && !e.repeat && !katEingabe && offen.kategorien.length) {
			offen.kategorien = offen.kategorien.slice(0, -1);
		} else if (e.key === 'Escape' && katEingabe) {
			e.preventDefault(); // nur die Eingabe leeren, den Dialog offen lassen
			katEingabe = '';
		}
	}

	// Enter in einem Feld speichert, löst aber nie „Löschen“ aus
	function enterSpeichert(e) {
		if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return;
		e.preventDefault();
		if (speichernKnopf && !speichernKnopf.disabled) e.currentTarget.requestSubmit(speichernKnopf);
	}

	// Speichern oder Löschen: danach Dialog schließen, bei Fehlern offen lassen und den Grund zeigen
	const absenden = ({ action, cancel, formData }) => {
		const loeschen = action.search.includes('loeschen');
		if (loeschen && !confirm(`„${offen.name}“ wirklich aus der Liste löschen?`)) return cancel();
		// Kategorie eingetippt, aber nicht mit Enter übernommen? Dann mitspeichern, außer es gibt Ähnliche:
		// dann lieber fragen, sonst entstehen genau die Doppelten, die die Vorschläge verhindern sollen.
		if (!loeschen && katText && !katSchonDabei && !katVoll && !katOhneBuchstaben) {
			if (katErstFragen) {
				fehler = `Kategorie „${katText}“: nimm einen Vorschlag oder drück im Feld Enter, um sie neu anzulegen.`;
				katNochmal = katText;
				katFeld?.focus();
				return cancel();
			}
			formData.append('kategorie', katAusEingabe);
		}
		return async ({ result, update }) => {
			if (result.type === 'failure' || result.type === 'error') {
				fehler = result.data?.fehler ?? 'Speichern hat nicht geklappt (Verbindung weg?). Versuch es gleich noch mal.';
				// Jemand anderes hat die Mod geändert: die Liste im Hintergrund auffrischen
				if (result.type === 'failure' && result.data?.konflikt) await invalidateAll();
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
	{#if data.kategorien.length}
		<select class="kat-filter" value={katFilter} onchange={(e) => (kategorie = e.currentTarget.value)} aria-label="Nach Kategorie filtern">
			<option value="alle">Alle Kategorien</option>
			{#each data.kategorien as k (k.id)}<option value={String(k.id)}>{k.name} ({k.anzahl})</option>{/each}
		</select>
	{/if}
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
						{#each m.kategorien as k (k.id)}
							{const an = $derived(katFilter === String(k.id))}
							<button
								class={['marke', 'kat', { an }]}
								aria-pressed={an}
								title={an ? 'Wieder alle Mods zeigen' : `Nur Mods mit „${k.name}“ zeigen`}
								onclick={() => (kategorie = an ? 'alle' : String(k.id))}>{k.name}</button
							>
						{/each}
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
			{#if offen.id}<input type="hidden" name="stand" value={offen.updated_at} />{/if}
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
				<div class="breit">
					<input type="hidden" name="kategorien_feld" value="1" />
					{#each offen.kategorien as k (k)}<input type="hidden" name="kategorie" value={k} />{/each}
					<label for="kat-eingabe">Kategorien <small class="blass">z. B. RPG, MMO, Quality of Life</small></label>
					<div class="kat-feld">
						{#each offen.kategorien as k (k)}
							<span class="marke kat">{k}<button type="button" class="weg" onclick={() => katWeg(k)} title="Entfernen" aria-label="Kategorie „{k}“ entfernen">✕</button></span>
						{/each}
						<input
							id="kat-eingabe"
							bind:this={katFeld}
							bind:value={katEingabe}
							onkeydown={katTaste}
							maxlength={MAX_KATEGORIE_LAENGE}
							readonly={katVoll}
							autocomplete="off"
							placeholder={katVoll ? `Höchstens ${MAX_KATEGORIEN_PRO_MOD}` : offen.kategorien.length ? 'Noch eine …' : 'Suchen oder neu anlegen …'}
						/>
					</div>
					<span class="nur-vorlesen" role="status">{katAnsage}</span>
					{#if !katVoll}
						<div class="vorschlaege">
							{#if katSchonDabei}
								<small class="blass">„{katText}“ ist schon dabei.</small>
							{:else if katOhneBuchstaben}
								<small class="blass">Bitte mit mindestens einem Buchstaben oder einer Zahl.</small>
							{:else}
								{#if katVorschlaege.length}
									<small class="blass">{nurAehnlich ? 'Meintest du:' : 'Vorhanden:'}</small>
									{#each katVorschlaege as t (t.k.id)}
										<button type="button" class="marke kat wahl" onclick={() => katHinzu(t.k.name)} title="Schon bei {t.k.anzahl} {t.k.anzahl === 1 ? 'Mod' : 'Mods'}">＋ {t.k.name}</button>
									{/each}
									{#if katAlle.length > katGrenze}<small class="blass">… und {katAlle.length - katGrenze} weitere, einfach tippen</small>{/if}
								{/if}
								{#if katNeu}
									<button type="button" class="marke kat wahl neu" onclick={() => katHinzu(katNeu)}>＋ „{katNeu}“ neu anlegen</button>
									{#if katNochmal === katText}<small class="blass">oder noch mal Enter</small>{/if}
								{:else if !katText && !data.kategorien.length}
									<small class="blass">Noch keine Kategorien. Tipp eine ein und drück Enter.</small>
								{/if}
							{/if}
						</div>
					{/if}
				</div>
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
	/* Kategorien: kleine weiße Marken. In der Liste filtern sie beim Klick. */
	button.kat {
		font-family: var(--schrift); font-size: .78rem; font-weight: 600; line-height: 1.4;
		padding: .05em .5em; color: var(--text); background: var(--weiss);
		box-shadow: none; text-shadow: none;
	}
	button.kat:hover { background: var(--flaeche-2); }
	button.kat:active { padding: .05em .5em; box-shadow: none; }
	button.kat.an { background: var(--gruen-blass); border-color: var(--gruen); }
	/* lange Namen umbrechen statt den Dialog oder die Liste zu sprengen */
	.kat { white-space: normal; overflow-wrap: anywhere; text-align: left; max-width: 100%; }
	.filter .kat-filter { max-width: 13rem; }
	span.kat { background: var(--weiss); padding-right: .15em; }
	.weg {
		all: unset; cursor: pointer; padding: 0 .3em; margin-left: .1em;
		font-size: .85em; color: var(--text-blass);
	}
	.weg:hover { color: var(--rot); }
	.weg:focus-visible { outline: 3px solid var(--fokus); outline-offset: 1px; }
	.kat-feld {
		display: flex; flex-wrap: wrap; align-items: center; gap: .3rem;
		margin-top: .2rem; padding: .25rem .3rem;
		background: var(--weiss); border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: inset 0 2px 0 rgba(0, 0, 0, .08);
	}
	.kat-feld:focus-within { outline: 3px solid var(--fokus); outline-offset: 1px; }
	.felder .kat-feld input {
		flex: 1 1 9rem; width: auto; min-width: 0; margin: 0; padding: .2em .3em;
		border: 0; box-shadow: none; background: transparent; outline: none;
	}
	.kat-feld input:read-only { cursor: default; }
	.vorschlaege { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; margin-top: .4rem; }
	.vorschlaege small { font-size: .82rem; }
	button.wahl { color: var(--text-blass); }
	button.wahl:hover { color: var(--text); }
	button.wahl.neu { border-style: dashed; }
	/* nur für Screenreader */
	.nur-vorlesen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	label small { font-weight: normal; margin-left: .3rem; }
	.rechts { margin-left: auto; display: inline-flex; align-items: center; gap: .8rem; flex-wrap: wrap; }
	.rechts a { font-size: .92rem; white-space: nowrap; }
	.notiz { margin: .3rem 0 0; color: var(--text-blass); font-size: .92rem; white-space: pre-line; overflow-wrap: anywhere; }
	.leer { text-align: center; padding: 1.5rem .5rem; }
	.leer p { margin: 0 0 .5rem; }
	.leer button { margin-top: .5rem; }

	dialog { position: fixed; width: min(620px, 94vw); }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	dialog h2 { margin-bottom: .4rem; overflow-wrap: anywhere; }
	.felder { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: .2rem .8rem; }
	.felder label { display: block; margin-top: .5rem; font-weight: 600; }
	.felder .breit { grid-column: 1 / -1; }
	.felder input, .felder select, .felder textarea { width: 100%; margin-top: .2rem; font-weight: normal; }
	.klein { font-size: .85rem; margin: .6rem 0 0; }
	.aktionen { margin-top: 1rem; }
	.luecke { flex: 1; }
	@media (max-width: 600px) {
		.felder { grid-template-columns: minmax(0, 1fr); }
		.rechts { margin-left: 0; width: 100%; gap: .2rem .8rem; }
		.rechts a { white-space: normal; overflow-wrap: anywhere; }
		.rechts :global(.avatar) { order: -1; }
		.aktionen .luecke { display: none; }
		.aktionen > button:not(.gefahr) { flex: 1 1 40%; justify-content: center; }
		.aktionen > .gefahr { order: 2; }
	}
</style>
