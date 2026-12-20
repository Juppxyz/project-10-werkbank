<script>
	import Mindmap from '#lib/components/Mindmap.svelte';
	import Chronik from '#lib/components/Chronik.svelte';
	let { data } = $props();

	// Chronik startet mit den Daten vom Server und wird bei jeder Mindmap-Antwort aufgefrischt
	// svelte-ignore state_referenced_locally
	let chronik = $state(data.chronik);
	let chronikOffen = $state(true);
</script>

<svelte:head><title>{data.map.title} · Werkbank</title></svelte:head>

<div class="pergament rahmen">
	<div class="reihe kopf">
		<a href="/a/{data.department.slug}" class="blass">← alle Karten</a>
		<h2>🗺️ {data.map.title}</h2>
		{#if data.map.owner_name}<span class="blass">· persönliche Karte von {data.map.owner_name}</span>{/if}
		{#if !data.canEditMap}<span class="lesen">👀 nur lesen</span>{/if}
		<span style="flex:1"></span>
		<button class="holz klein" onclick={() => (chronikOffen = !chronikOffen)} aria-expanded={chronikOffen}>
			📜 Chronik {chronikOffen ? 'zuklappen' : 'aufklappen'}
		</button>
	</div>
	<div class={['inhalt', { offen: chronikOffen }]}>
		<div class="karte">
			{#key data.map.id}
				<Mindmap
					mapId={data.map.id}
					initialNodes={data.nodes}
					canEdit={data.canEditMap}
					onDaten={(d) => { if (d.chronik) chronik = d.chronik; }}
				/>
			{/key}
		</div>
		{#if chronikOffen}
			<aside class="seite">
				<h3>📜 Chronik</h3>
				<p class="blass klein">Wer hat wann was gemacht (letzte 50 Einträge).</p>
				<Chronik eintraege={chronik} />
			</aside>
		{/if}
	</div>
</div>

<style>
	.rahmen { border-top-left-radius: 0; padding: 1rem; }
	.kopf { margin-bottom: .6rem; }
	.kopf h2 { margin: 0; }
	.lesen { background: var(--gold-hell); padding: .1em .6em; border-radius: 999px; font-size: .9rem; }
	.inhalt { display: grid; grid-template-columns: 1fr; gap: 1rem; }
	.inhalt.offen { grid-template-columns: minmax(0, 1fr) 280px; }
	.karte { min-width: 0; }
	.seite {
		max-height: calc(68vh + 3.2rem); overflow-y: auto;
		background: rgba(255, 250, 235, .55);
		border: 2px solid var(--pergament-rand); border-radius: 10px;
		padding: .6rem .8rem;
	}
	.seite h3 { margin: 0; }
	.klein { font-size: .85rem; margin: .2rem 0 .4rem; }
	@media (max-width: 900px) {
		.inhalt.offen { grid-template-columns: 1fr; }
		.seite { max-height: 40vh; }
	}
</style>
