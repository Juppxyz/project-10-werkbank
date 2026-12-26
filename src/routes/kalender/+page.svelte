<!-- Gemeinsamer Kalender: Monatsblatt, Klick auf einen Tag trägt einen Termin ein, Klick auf einen Termin zeigt ihn. -->
<script>
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import Notiz from '#lib/components/Notiz.svelte';
	import {
		WOCHENTAGE, monatsblatt, monatPlus, monatName, vorkommen, endeVon, nachZeit, nummer, tagVon,
		datumLang, datumNah, zeitraum, wiederholungen, wiederholungText, istTag
	} from '#lib/termine.js';
	let { data } = $props();

	const wochen = $derived(monatsblatt(data.monat));
	const vorher = $derived(monatPlus(data.monat, -1));
	const nachher = $derived(monatPlus(data.monat, 1));

	/** Tag → was an dem Tag ist: { t: Termin, ab: Tag, an dem es beginnt, aus: fällt aus, uhr: Text davor } */
	const proTag = $derived.by(() => {
		const von = wochen[0][0], bis = wochen.at(-1)[6];
		const karte = Object.fromEntries(wochen.flat().map((tag) => [tag, []]));
		for (const t of data.termine) {
			for (const ab of vorkommen(t, von, bis)) {
				const ende = endeVon(t, ab);
				for (let nr = nummer(ab); nr <= nummer(ende); nr++) {
					const tag = tagVon(nr);
					const uhr = tag === ab ? t.zeit : tag === ende && t.ende_zeit ? `bis ${t.ende_zeit}` : null;
					karte[tag]?.push({ t, ab, aus: t.ausfall.includes(ab), uhr });
				}
			}
		}
		for (const liste of Object.values(karte)) liste.sort((a, b) => nachZeit({ ...a.t, zeit: a.uhr === a.t.zeit ? a.uhr : '' }, { ...b.t, zeit: b.uhr === b.t.zeit ? b.uhr : '' }));
		return karte;
	});

	// ---------- Handy: Punkte im Blatt, darunter die Liste ----------
	let gewaehlt = $state(null); // angetippter Tag
	const dieserMonat = $derived(data.heute.startsWith(data.monat));
	const listenTage = $derived(
		gewaehlt && proTag[gewaehlt]
			? [gewaehlt]
			: Object.keys(proTag).filter((tag) => tag.startsWith(data.monat) && proTag[tag].length && (!dieserMonat || tag >= data.heute))
	);
	function tagKlick(tag) {
		if (matchMedia('(max-width: 720px)').matches) gewaehlt = gewaehlt === tag ? null : tag;
		else neu(tag);
	}

	// ---------- Dialog ----------
	let dialog;
	let schau = $state(null); // { t, ab }: Termin ansehen
	let f = $state(null); // Felder beim Eintragen oder Bearbeiten
	let fehler = $state('');
	let speichert = $state(false);
	const darfLoeschen = $derived(!!f?.id && (data.user.role === 'admin' || f.created_by === data.user.id));
	const faelltAus = $derived(!!schau && schau.t.ausfall.includes(schau.ab));
	const auswahl = $derived(wiederholungen(istTag(f?.tag) ? f.tag : data.heute));

	async function oeffnen() {
		fehler = '';
		await tick(); // erst zeichnen, dann öffnen (sonst greift autofocus nicht)
		if (!dialog.open) dialog.showModal();
	}
	function zeigen(t, ab) {
		f = null;
		schau = { t, ab };
		oeffnen();
	}
	function zu() {
		schau = f = null;
		// Kam man über einen Link zu einem Termin, soll Neuladen ihn nicht wieder öffnen.
		// Absichtlich nicht goto(…, { shallow }): das würde das Auffrischen nach dem Speichern abbrechen.
		if (location.search.includes('termin=')) history.replaceState(history.state, '', `/kalender?monat=${data.monat}`);
	}
	function neu(tag) {
		schau = null;
		f = { id: 0, titel: '', tag, zeit: '', ende_tag: '', ende_zeit: '', wiederholung: '', wiederholen_bis: '', ort: '', notiz: '', department_id: '' };
		oeffnen();
	}
	function bearbeiten() {
		const leer = Object.fromEntries(['zeit', 'ende_tag', 'ende_zeit', 'wiederholen_bis', 'department_id'].map((k) => [k, schau.t[k] ?? '']));
		f = { ...schau.t, ...leer };
		fehler = '';
	}

	const absenden = ({ action, cancel }) => {
		const loeschen = action.search.includes('loeschen');
		if (speichert) return cancel();
		if (loeschen && !confirm(`„${f.titel}“${f.wiederholung ? ' mit allen Wiederholungen' : ''} wirklich löschen?`)) return cancel();
		speichert = true;
		return async ({ result }) => {
			speichert = false;
			if (result.type !== 'success') {
				if (result.type === 'redirect') return location.reload(); // nicht mehr angemeldet
				fehler = result.data?.fehler ?? (result.status === 429 ? 'Langsam! Zu viele Änderungen auf einmal. Warte kurz.' : 'Hat nicht geklappt (Verbindung weg?). Versuch es gleich noch mal.');
				if (result.data?.konflikt) await invalidateAll();
				return;
			}
			dialog.close();
			// Der Termin liegt in einem anderen Monat: dorthin blättern, damit man ihn sieht
			const tag = result.data?.tag;
			if (tag && !proTag[tag]) await goto(`/kalender?monat=${tag.slice(0, 7)}`, { reset: false, refreshAll: true });
			else await invalidateAll();
		};
	};

	onMount(() => {
		// Von der Startseite: ?termin=5&tag=2026-12-31 öffnet genau diesen
		const t = data.termine.find((x) => x.id === Number(page.url.searchParams.get('termin')));
		const tag = page.url.searchParams.get('tag');
		if (t && istTag(tag) && vorkommen(t, tag, tag).includes(tag)) zeigen(t, tag);
	});
</script>

<svelte:head><title>Kalender · Werkbank</title></svelte:head>

<div class="reihe oben">
	<h1 class="seitentitel">Kalender</h1>
	<button onclick={() => neu(gewaehlt ?? (dieserMonat ? data.heute : `${data.monat}-01`))}>＋ Termin eintragen</button>
</div>

<div class="panel">
	<div class="reihe monat">
		<h2>{monatName(data.monat)}</h2>
		{#if !dieserMonat}<a class="knopf holz klein" href="/kalender" data-sveltekit-reset="false">Heute</a>{/if}
		<span class="blaettern">
			{#if vorher}<a class="knopf holz klein" href="/kalender?monat={vorher}" data-sveltekit-reset="false" aria-label="Voriger Monat" title="Voriger Monat">◀</a>{/if}
			{#if nachher}<a class="knopf holz klein" href="/kalender?monat={nachher}" data-sveltekit-reset="false" aria-label="Nächster Monat" title="Nächster Monat">▶</a>{/if}
		</span>
	</div>

	<table>
		<thead><tr>{#each WOCHENTAGE as w (w)}<th scope="col"><abbr title={w}>{w.slice(0, 2)}</abbr></th>{/each}</tr></thead>
		<tbody>
			{#each wochen as woche (woche[0])}
				<tr>
					{#each woche as tag (tag)}
						{const was = $derived(proTag[tag] ?? [])}
						<td class={{ rand: !tag.startsWith(data.monat), heute: tag === data.heute, vorbei: tag < data.heute, gewaehlt: tag === gewaehlt }}>
							<button class="tag" onclick={() => tagKlick(tag)} aria-label="{datumLang(tag)}{tag === data.heute ? ' (heute)' : ''}{was.length ? `, ${was.length} ${was.length === 1 ? 'Termin' : 'Termine'}` : ''}"><span>{Number(tag.slice(8))}</span></button>
							{#each was as e (e.t.id + e.ab)}
								<button class={['chip', { aus: e.aus }]} style:--farbe={e.t.dep_color} onclick={() => zeigen(e.t, e.ab)} title="{e.t.titel}{e.aus ? ' (fällt aus)' : ''}">
									{#if e.uhr}<span class="uhr">{e.uhr}</span>{/if} <span class="name">{e.t.titel}</span>{#if e.aus}<span class="nur-vorlesen"> fällt aus</span>{/if}
								</button>
							{/each}
							{#if was.length}
								<span class="punkte" aria-hidden="true">{#each was.slice(0, 4) as e (e.t.id + e.ab)}<i class={{ aus: e.aus }} style:--farbe={e.t.dep_color}></i>{/each}</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>

	<div class="schmal">
		{#if gewaehlt}
			<div class="reihe tag-kopf">
				<h3>{datumLang(gewaehlt)}</h3>
				<button class="leise klein" onclick={() => (gewaehlt = null)}>Alle zeigen</button>
			</div>
		{/if}
		{#each listenTage as tag (tag)}
			{#if !gewaehlt}<h3 class="blass">{datumNah(tag, data.heute)}</h3>{/if}
			<ul>
				{#each proTag[tag] as e (e.t.id + e.ab)}
					<li><button class={['chip', { aus: e.aus }]} style:--farbe={e.t.dep_color} onclick={() => zeigen(e.t, e.ab)}>
						{#if e.uhr}<span class="uhr">{e.uhr}</span>{/if} <span class="name">{e.t.titel}</span>{#if e.aus}<span class="hinweis-aus">fällt aus</span>{/if}
					</button></li>
				{/each}
			</ul>
		{/each}
		{#if gewaehlt}
			<button class="holz klein" onclick={() => neu(gewaehlt)}>＋ Termin an diesem Tag</button>
		{:else if !listenTage.length}
			<p class="blass">{dieserMonat ? 'Diesen Monat steht nichts mehr an.' : 'Keine Termine in diesem Monat.'}</p>
		{/if}
	</div>
	<p class="blass fuss">Alle Uhrzeiten in deutscher Zeit. <span class="breit">Klick auf einen Tag, um einen Termin einzutragen.</span></p>
</div>

<dialog bind:this={dialog} class="panel" aria-label={f ? 'Termin bearbeiten' : 'Termin'} onclose={zu}>
	{#if f}
		<form method="POST" action="?/speichern" use:enhance={absenden}>
			<h2>{f.id ? 'Termin bearbeiten' : 'Termin eintragen'}</h2>
			<input type="hidden" name="id" value={f.id} />
			{#if f.id}<input type="hidden" name="version" value={f.version} />{/if}
			<div class="felder">
				<label class="breit-feld">Was?
					<!-- svelte-ignore a11y_autofocus -->
					<input name="titel" bind:value={f.titel} maxlength="100" required autofocus={!f.id} placeholder="z. B. Teamtreffen" />
				</label>
				<label>{f.wiederholung ? 'Erster Termin' : 'Tag'}
					<input type="date" name="tag" bind:value={f.tag} min="2000-01-01" max="2099-12-31" required />
				</label>
				<label>Uhrzeit <small class="blass">leer = ganztägig</small>
					<input type="time" name="zeit" bind:value={f.zeit} />
				</label>
				<label>Bis Tag <small class="blass">optional</small>
					<input type="date" name="ende_tag" bind:value={f.ende_tag} min={f.tag} max="2099-12-31" />
				</label>
				<label>Bis Uhrzeit <small class="blass">optional</small>
					<input type="time" name="ende_zeit" bind:value={f.ende_zeit} />
				</label>
				<label class={{ 'breit-feld': !f.wiederholung }}>Wiederholen
					<select name="wiederholung" bind:value={f.wiederholung}>
						{#each auswahl as w (w.id)}<option value={w.id}>{w.name}</option>{/each}
					</select>
				</label>
				{#if f.wiederholung}
					<label>Wiederholen bis <small class="blass">optional</small>
						<input type="date" name="wiederholen_bis" bind:value={f.wiederholen_bis} min={f.tag} max="2099-12-31" />
					</label>
				{/if}
				<label>Wo? <small class="blass">optional</small>
					<input name="ort" bind:value={f.ort} maxlength="200" placeholder="z. B. Discord" />
				</label>
				<label>Abteilung
					<select name="department_id" bind:value={f.department_id}>
						<option value="">alle</option>
						{#each data.departments as d (d.id)}<option value={d.id}>{d.emoji} {d.name}</option>{/each}
					</select>
				</label>
				<label class="breit-feld">Notiz <small class="blass">optional</small>
					<textarea name="notiz" bind:value={f.notiz} rows="3" maxlength="2000"></textarea>
				</label>
			</div>
			{#if f.id && f.wiederholung}<p class="blass klein">Änderungen gelten für alle Wiederholungen.</p>{/if}
			{#if fehler}<p class="fehler" role="alert">⚠️ {fehler}</p>{/if}
			<div class="reihe aktionen">
				<!-- Speichern steht im Code zuerst, damit Enter in einem Feld speichert und nie löscht -->
				<button type="submit" disabled={speichert}>Speichern</button>
				<button type="button" class="holz" onclick={() => dialog.close()}>Abbrechen</button>
				{#if darfLoeschen}<button class="gefahr" formaction="?/loeschen" formnovalidate disabled={speichert}>🗑️ Löschen</button>{/if}
			</div>
		</form>
	{:else if schau}
		{const t = $derived(schau.t)}
		<h2 class={{ gestrichen: faelltAus }}>{t.titel}</h2>
		{#if faelltAus}<p class="fehler">Fällt aus</p>{/if}
		<p>🕒 {zeitraum(t, schau.ab)}</p>
		{#if t.wiederholung}<p>🔁 {wiederholungText(t)}</p>{/if}
		{#if t.ort}<p>📍 {#if t.ort_link}<a href={t.ort_link} target="_blank" rel="noopener noreferrer nofollow">{t.ort}</a>{:else}{t.ort}{/if}</p>{/if}
		{#if t.dep_name}<p><span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span></p>{/if}
		{#if t.notiz}<div class="notiz-kasten"><Notiz text={t.notiz} /></div>{/if}
		<p class="blass klein">Eingetragen von {t.created_by_name ?? 'jemandem'}{t.version > 1 ? `, zuletzt geändert von ${t.updated_by_name ?? 'jemandem'}` : ''}</p>
		{#if fehler}<p class="fehler" role="alert">⚠️ {fehler}</p>{/if}
		<form class="reihe aktionen" method="POST" action="?/ausfall" use:enhance={absenden}>
			<input type="hidden" name="id" value={t.id} />
			<input type="hidden" name="tag" value={schau.ab} />
			<button type="button" onclick={() => dialog.close()}>Schließen</button>
			<button type="button" class="holz" onclick={bearbeiten}>✏️ Bearbeiten</button>
			<button class="holz" name="faellt_aus" value={faelltAus ? '0' : '1'} disabled={speichert}>{faelltAus ? 'Findet doch statt' : t.wiederholung ? `Fällt am ${Number(schau.ab.slice(8))}.${Number(schau.ab.slice(5, 7))}. aus` : 'Fällt aus'}</button>
		</form>
	{/if}
</dialog>

<style>
	.oben { justify-content: space-between; margin-bottom: 1rem; }
	.oben h1 { margin: 0; }
	.monat { margin-bottom: .8rem; }
	.monat h2 { margin: 0; }
	.blaettern { margin-left: auto; display: inline-flex; gap: .4rem; }

	table { width: 100%; table-layout: fixed; border-collapse: collapse; }
	th { font-family: var(--schrift-titel); font-weight: 500; color: var(--text-blass); padding: .2rem 0 .3rem; }
	abbr { text-decoration: none; }
	td { position: relative; height: 6.2rem; vertical-align: top; padding: 0 .25rem .35rem; background: var(--weiss); border: 2px solid var(--rand-hell); }
	td.rand { background: var(--flaeche-2); }
	td:hover { background: var(--gruen-blass); }
	/* Der Tag ist ein Knopf über das ganze Feld, die Termine liegen darüber */
	.tag { all: unset; cursor: pointer; display: block; }
	.tag::after { content: ''; position: absolute; inset: 0; }
	.tag span { display: inline-block; min-width: 1.7em; padding: .1em .3em; margin: .15rem 0 .1rem -.05rem; text-align: center; font-size: .92rem; font-weight: 600; }
	.tag:focus-visible::after { outline: 3px solid var(--fokus); outline-offset: -2px; z-index: 2; }
	.rand .tag span, .vorbei .tag span { color: var(--text-blass); }
	.heute .tag span { background: var(--gruen); color: var(--weiss); }

	.chip {
		position: relative; z-index: 1; display: block; width: 100%; margin-top: .2rem; padding: .12rem .35rem .15rem;
		font-family: var(--schrift); font-size: .8rem; font-weight: 500; line-height: 1.35; text-align: left; text-shadow: none; white-space: normal; overflow-wrap: anywhere;
		color: var(--text); background: var(--flaeche); border: 1px solid var(--rand); border-left: 6px solid var(--farbe, var(--stein-dunkel)); box-shadow: none;
	}
	.chip:hover { background: var(--weiss); }
	.chip:active { padding: .12rem .35rem .15rem; box-shadow: none; }
	.chip .uhr { font-weight: 700; margin-right: .1em; }
	.vorbei .chip { opacity: .7; }
	.chip.aus .name, .chip.aus .uhr, .gestrichen { text-decoration: line-through; color: var(--text-blass); }
	.punkte, .schmal { display: none; }
	.nur-vorlesen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.fuss { font-size: .88rem; margin: .8rem 0 0; }

	dialog { position: fixed; width: min(560px, 94vw); max-height: 94dvh; }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	dialog h2 { margin-bottom: .6rem; overflow-wrap: anywhere; }
	dialog p { margin: 0 0 .5rem; overflow-wrap: anywhere; }
	.felder { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: .2rem .8rem; align-items: end; }
	.felder label { display: block; margin-top: .5rem; font-weight: 600; }
	.felder small { font-size: .8rem; font-weight: 400; margin-left: .2rem; }
	.breit-feld { grid-column: 1 / -1; }
	.felder input, .felder select, .felder textarea { width: 100%; margin-top: .2rem; font-weight: normal; }
	.klein { font-size: .85rem; }
	dialog p.klein { margin: .7rem 0 0; }
	.notiz-kasten { margin: .8rem 0; padding: .7rem .9rem; background: var(--weiss); border: 2px solid var(--rand-hell); max-height: 40dvh; overflow: auto; }
	.aktionen { margin: 1rem 0 0; flex-direction: row-reverse; justify-content: flex-start; gap: .6rem; }
	.aktionen .gefahr { margin-right: auto; }

	@media (max-width: 720px) {
		.breit { display: none; }
		td { height: 3.2rem; padding: 0; text-align: center; }
		td .chip { display: none; }
		.tag { width: 100%; }
		.tag span { margin: .2rem 0 0; }
		td.gewaehlt { background: var(--gruen-blass); box-shadow: inset 0 0 0 2px var(--gruen); }
		.punkte { display: flex; justify-content: center; gap: 2px; margin-top: .15rem; }
		.punkte i { width: 8px; height: 8px; background: var(--farbe, var(--stein-dunkel)); border: 1px solid var(--rand); }
		.punkte i.aus { background: transparent; border-color: var(--stein-dunkel); }
		.schmal { display: block; margin-top: 1rem; }
		.schmal h3 { font-size: 1rem; margin: .8rem 0 .2rem; }
		.schmal ul { list-style: none; margin: 0 0 .6rem; padding: 0; }
		.schmal .chip { font-size: 1rem; padding: .45rem .6rem; }
		.hinweis-aus { margin-left: .5rem; color: var(--rot-dunkel); font-weight: 600; font-size: .85rem; }
		.tag-kopf { justify-content: space-between; }
		.tag-kopf h3 { margin: 0; }
		.oben .seitentitel { font-size: 1.7rem; }
	}
	@media (max-width: 480px) {
		.aktionen > button { flex: 1 1 40%; justify-content: center; }
	}
</style>
