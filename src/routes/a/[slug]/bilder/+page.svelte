<!-- Bilder einer Abteilung: hochladen (Knopf, hineinziehen, einfügen), groß ansehen, Titel ändern, löschen. -->
<script>
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Wann from '#lib/components/Wann.svelte';
	import { vorbereiten, titelAusDatei, istPixelbild, MAX_TITEL } from '#lib/bilder.js';
	let { data } = $props();
	const d = $derived(data.department);

	/** Aktion dieser Seite aufrufen. Gibt { ok, fehler } zurück, wirft nie. */
	async function aktion(name, felder, slug = d.slug) {
		const body = new FormData();
		for (const [k, v] of Object.entries(felder)) if (v != null) body.append(k, v);
		try {
			const res = await fetch(`/a/${slug}/bilder?/${name}`, { method: 'POST', headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }, body });
			// Schreib-Bremse und Größen-Grenze greifen vor der Aktion und schicken keinen eigenen Text
			const sonst = { fehler: { 413: 'Dem Server ist das Bild zu groß.', 429: 'Langsam! Zu viele Änderungen auf einmal. Warte kurz.' }[res.status] ?? 'Hat nicht geklappt.' };
			if (!res.headers.get('content-type')?.includes('json')) return sonst;
			const r = deserialize(await res.text());
			if (r.type === 'success') return { ok: true };
			if (r.type === 'redirect') return { fehler: 'Du bist nicht mehr angemeldet. Lade die Seite neu.' };
			return r.data?.fehler ? { fehler: r.data.fehler } : sonst;
		} catch {
			return { fehler: 'Hat nicht geklappt (Verbindung weg?).' };
		}
	}

	// ---------- Hochladen ----------
	let warteschlange = []; // { datei, slug }: die Abteilung steht fest, auch wenn man inzwischen weiterklickt
	let laeuft = $state(null); // { nr, von } solange hochgeladen wird
	let probleme = $state([]); // [{ namen: [Dateinamen], text }], gleiche Gründe zusammengefasst
	let auswahl = $state(null);
	let ziehtTiefe = $state(0); // größer 0: gerade wird etwas über die Seite gezogen

	async function hochladen(dateien) {
		const neu = [...dateien];
		if (!neu.length || !data.canEdit) return;
		if (!laeuft) probleme = [];
		warteschlange.push(...neu.map((datei) => ({ datei, slug: d.slug })));
		if (laeuft) {
			laeuft.von += neu.length;
			return;
		}
		laeuft = { nr: 0, von: neu.length };
		while (warteschlange.length) {
			const { datei, slug } = warteschlange.shift();
			laeuft.nr++;
			try {
				const { gross, klein } = await vorbereiten(datei);
				const r = await aktion('hochladen', { bild: gross, vorschau: klein, titel: titelAusDatei(datei.name) }, slug);
				if (r.fehler) throw new Error(r.fehler);
				await invalidateAll();
			} catch (e) {
				const name = datei.name || 'Bild';
				const gleich = probleme.find((p) => p.text === e.message);
				if (gleich) gleich.namen.push(name);
				else probleme.push({ namen: [name], text: e.message });
			}
		}
		laeuft = null;
	}

	const mitDateien = (e) => data.canEdit && !dialog?.open && e.dataTransfer?.types.includes('Files');
	function einfuegen(e) {
		if (!data.canEdit || dialog?.open || !e.clipboardData?.files.length) return;
		e.preventDefault();
		hochladen(e.clipboardData.files);
	}

	// ---------- Groß ansehen ----------
	let dialog;
	let offenId = $state(null);
	const stelle = $derived(data.bilder.findIndex((b) => b.id === offenId));
	const bild = $derived(data.bilder[stelle] ?? null);
	let titelNeu = $state(null); // Text, solange der Titel bearbeitet wird
	let titelVorher = '';
	let fehler = $state('');
	const darfLoeschen = $derived(!!bild && (data.user.role === 'admin' || bild.created_by === data.user.id));

	/**
	 * Die Adresse zeigt das offene Bild, so kann man es verlinken. Absichtlich nicht goto(…, { shallow }):
	 * das bricht ein laufendes Auffrischen ab, und dann fehlen Bilder, die gerade hochgeladen werden.
	 */
	const adresse = (id) => history.replaceState(history.state, '', location.pathname + (id ? `?bild=${id}` : ''));

	async function zeigen(id) {
		offenId = id;
		titelNeu = null;
		fehler = '';
		await tick();
		if (!dialog.open) dialog.showModal();
		adresse(id);
	}
	function blaettern(schritt) {
		const ziel = data.bilder[stelle + schritt];
		if (ziel) zeigen(ziel.id);
	}
	function tasten(e) {
		if (!offenId || titelNeu != null || e.altKey || e.ctrlKey || e.metaKey) return;
		if (e.key === 'ArrowLeft') blaettern(-1);
		else if (e.key === 'ArrowRight') blaettern(1);
		else return;
		e.preventDefault();
	}
	/** Klick neben das Fenster schließt es (nicht aber ein Klick auf seinen Rand) */
	function danebenKlick(e) {
		const r = dialog.getBoundingClientRect();
		if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
	}
	function titelBearbeiten() {
		titelVorher = bild.titel;
		titelNeu = bild.titel;
	}
	async function titelSpeichern(e) {
		e.preventDefault();
		const r = titelNeu.trim() === titelVorher ? { ok: true } : await aktion('titel', { id: bild.id, titel: titelNeu, vorher: titelVorher });
		fehler = r.fehler ?? '';
		if (r.ok) titelNeu = null;
		await invalidateAll();
	}
	async function loeschen() {
		if (!confirm(`${bild.titel ? `„${bild.titel}“` : 'Dieses Bild'} wirklich löschen? Das lässt sich nicht zurücknehmen.`)) return;
		const r = await aktion('loeschen', { id: bild.id });
		fehler = r.fehler ?? '';
		if (r.ok) dialog.close();
		await invalidateAll();
	}

	onMount(() => {
		const id = Number(page.url.searchParams.get('bild'));
		if (id && data.bilder.some((b) => b.id === id)) zeigen(id);
	});
	// Das offene Bild wurde gelöscht oder man ist in einer anderen Abteilung gelandet: zumachen
	$effect(() => { if (offenId && !bild) dialog.close(); });
</script>

<svelte:head><title>Bilder · {d.name} · Werkbank</title></svelte:head>
<svelte:window
	onkeydown={tasten}
	onpaste={einfuegen}
	ondragenter={(e) => { if (mitDateien(e)) ziehtTiefe++; }}
	ondragleave={(e) => { if (mitDateien(e)) ziehtTiefe = Math.max(0, ziehtTiefe - 1); }}
	ondragover={(e) => { if (mitDateien(e)) e.preventDefault(); }}
	ondrop={(e) => { if (mitDateien(e)) { e.preventDefault(); ziehtTiefe = 0; hochladen(e.dataTransfer.files); } }}
	onbeforeunload={(e) => { if (laeuft) e.preventDefault(); }}
/>

<div class={['panel', 'tafel', { ablegen: ziehtTiefe }]}>
	<div class="reihe oben">
		<h2>🖼️ Bilder</h2>
		{#if data.canEdit}
			<input
				type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif"
				bind:this={auswahl}
				onchange={(e) => { hochladen(e.currentTarget.files); e.currentTarget.value = ''; }}
			/>
			<button onclick={() => auswahl.click()}>＋ Bilder hochladen</button>
		{/if}
	</div>
	<p class="blass">
		Skizzen, Texturen, Screenshots.
		{#if data.canEdit}<span class="maus">Du kannst Bilder auch hierher ziehen oder einfügen (Strg+V, am Mac ⌘V).</span>{/if}
	</p>

	<div role="status">
		{#if laeuft}<p class="laeuft">⛏️ Lade Bild {laeuft.nr} von {laeuft.von} hoch …</p>{/if}
	</div>
	{#if probleme.length}
		<div class="probleme" role="alert">
			{#each probleme as p, i (i)}<p class="fehler">⚠️ {p.namen.slice(0, 3).join(', ')}{p.namen.length > 3 ? ` und ${p.namen.length - 3} weitere` : ''}: {p.text}</p>{/each}
		</div>
	{/if}

	{#if data.bilder.length}
		<ul class="galerie">
			{#each data.bilder as b (b.id)}
				<li>
					<button class="kachel" onclick={() => zeigen(b.id)} title={b.titel || 'Groß ansehen'}>
						<img
							src="/bild/{b.id}?klein" alt={b.titel || `Bild von ${b.von ?? 'jemandem'}`} loading="lazy" decoding="async"
							width={b.breite} height={b.hoehe} class={{ pixel: istPixelbild(b) }}
						/>
						<span class="unter"><b>{b.titel}</b><small class="blass">{b.von ?? 'Jemand'}, <Wann zeit={b.created_at} /></small></span>
					</button>
				</li>
			{/each}
		</ul>
	{:else if !laeuft}
		<p class="blass leer">Noch keine Bilder.</p>
	{/if}
</div>

<!-- autofocus auf dem Dialog selbst: sonst ist gleich „Ändern“ markiert -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events, a11y_autofocus -->
<dialog
	bind:this={dialog} class="panel" aria-label="Bild ansehen" autofocus
	onclick={danebenKlick}
	onclose={() => { offenId = null; adresse(null); }}
>
	{#if bild}
		<div class="buehne">
			<img src="/bild/{bild.id}" alt={bild.titel || 'Bild'} width={bild.breite} height={bild.hoehe} class={{ pixel: istPixelbild(bild) }} />
		</div>
		<div class="reihe fuss">
			<div class="text">
				{#if titelNeu != null}
					<form class="reihe" onsubmit={titelSpeichern}>
						<!-- svelte-ignore a11y_autofocus -->
						<input bind:value={titelNeu} maxlength={MAX_TITEL} placeholder="Was sieht man?" aria-label="Titel" autofocus onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); titelNeu = null; } }} />
						<button class="klein">Speichern</button>
						<button type="button" class="klein holz" onclick={() => (titelNeu = null)}>Abbrechen</button>
					</form>
				{:else}
					{#if bild.titel}<b class="titel-text">{bild.titel}</b>{/if}
					{#if data.canEdit}<button class="leise klein" onclick={titelBearbeiten}>✏️ {bild.titel ? 'Ändern' : 'Titel geben'}</button>{/if}
				{/if}
				<small class="blass">{bild.von ?? 'Jemand'}, <Wann zeit={bild.created_at} /> · {bild.breite} × {bild.hoehe} · <a href="/bild/{bild.id}" target="_blank">Volle Größe</a></small>
			</div>
			<div class="reihe knoepfe">
				{#if darfLoeschen}<button class="leise" onclick={loeschen} title="Löschen" aria-label="Bild löschen">🗑️</button>{/if}
				<button class="holz klein" onclick={() => blaettern(-1)} disabled={stelle <= 0} aria-label="Voriges Bild">◀</button>
				<button class="holz klein" onclick={() => blaettern(1)} disabled={stelle >= data.bilder.length - 1} aria-label="Nächstes Bild">▶</button>
				<button class="klein" onclick={() => dialog.close()}>Schließen</button>
			</div>
		</div>
		{#if fehler}<p class="fehler" role="alert">⚠️ {fehler}</p>{/if}
	{/if}
</dialog>

<style>
	.tafel { border-top-left-radius: 0; }
	.tafel.ablegen { background: var(--gruen-blass); outline: 4px dashed var(--gruen); outline-offset: -10px; }
	.oben { justify-content: space-between; }
	.oben h2 { margin: 0; }
	.laeuft { font-weight: 600; }
	.galerie { list-style: none; margin: 0; padding: 0; display: grid; gap: .8rem; grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr)); }
	.kachel {
		all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; width: 100%; height: 100%;
		background: var(--weiss); border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: var(--schatten-klein); transition: transform .12s, box-shadow .12s;
	}
	.kachel:hover { transform: translate(-1px, -1px); box-shadow: var(--schatten); }
	.kachel:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
	.kachel img { display: block; width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: cover; background: var(--flaeche-2); border-bottom: 2px solid var(--rand); }
	.kachel img.pixel { object-fit: contain; padding: .8rem; }
	.pixel { image-rendering: pixelated; }
	.unter { display: flex; flex-direction: column; padding: .35rem .6rem .45rem; min-width: 0; }
	.unter b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.leer { margin: 1rem 0; }

	dialog { position: fixed; width: fit-content; min-width: min(420px, 96vw); max-width: 96vw; max-height: 96dvh; padding: .9rem; }
	dialog:focus { outline: none; }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	.buehne { display: grid; place-items: center; }
	.buehne img { display: block; max-width: 100%; height: auto; max-height: calc(96dvh - 9rem); width: auto; object-fit: contain; background: var(--flaeche-2); }
	/* Texturen groß zeigen, damit man die Pixel sieht */
	.buehne img.pixel { width: min(384px, 80vw); height: min(384px, 60dvh); }
	.fuss { justify-content: space-between; margin-top: .7rem; gap: .5rem 1.2rem; }
	.text { flex: 1 1 14rem; min-width: 0; overflow-wrap: anywhere; }
	.text small { display: block; }
	.text input { flex: 1 1 10rem; min-width: 0; }
	.knoepfe { gap: .4rem; }
	@media (hover: none) { .maus { display: none; } }
	@media (max-width: 480px) {
		.galerie { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
		.knoepfe { flex: 1 1 100%; justify-content: flex-end; }
	}
</style>
