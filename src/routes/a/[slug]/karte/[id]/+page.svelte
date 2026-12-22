<script>
	import Mindmap from '#lib/components/Mindmap.svelte';
	import Chronik from '#lib/components/Chronik.svelte';
	import { page } from '$app/state';
	let { data } = $props();

	// Chronik startet mit den Daten vom Server und wird bei jeder Mindmap-Antwort aufgefrischt
	// svelte-ignore state_referenced_locally
	let chronik = $state(data.chronik);
	let chronikOffen = $state(true);
</script>

<svelte:head><title>{data.map.title} · Werkbank</title></svelte:head>

<div class="panel rahmen">
	<div class="reihe kopf">
		<a href="/a/{data.department.slug}" class="blass">← alle Karten</a>
		<h2>🗺️ {data.map.title}</h2>
		{#if data.map.owner_name}<span class="blass">· persönliche Karte von {data.map.owner_name}</span>{/if}
		{#if !data.canEditMap}<span class="lesen">👀 nur lesen</span>{/if}
		<span style="flex:1"></span>
		<button class="holz klein" onclick={() => (chronikOffen = !chronikOffen)} aria-expanded={chronikOffen}>
			🕘 Chronik {chronikOffen ? 'ausblenden' : 'einblenden'}
		</button>
	</div>
	<div class="inhalt">
		<div class="karte">
			{#key data.map.id}
				<Mindmap
					mapId={data.map.id}
					initialNodes={data.nodes}
					canEdit={data.canEditMap}
					darfAufgaben={data.darfAufgaben}
					startIdee={page.url.searchParams.get('idee')}
					eigeneFarbe={data.eigeneFarbe}
					onDaten={(d) => { if (d.chronik) chronik = d.chronik; }}
				/>
			{/key}
		</div>
		{#if chronikOffen}
			<aside class="seite">
				<h3>🕘 Chronik</h3>
				<p class="blass klein">Wer hat wann was gemacht (letzte 50 Einträge). <a href="/verlauf?karte={data.map.id}">Etwas zurücknehmen</a></p>
				<Chronik eintraege={chronik} />
			</aside>
		{/if}
	</div>
</div>

<style>
	.rahmen { border-top-left-radius: 0; padding: 1rem; }
	.kopf { margin-bottom: .6rem; }
	.kopf h2 { margin: 0; }
	.lesen { background: var(--gold-hell); border: 2px solid var(--rand); border-radius: var(--radius); padding: .05em .6em; font-size: .85rem; font-weight: 600; }
	/* Chronik unter der Karte, damit die Werkzeugleiste der Mindmap die volle Breite hat */
	.inhalt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
	.karte { min-width: 0; }
	.seite {
		max-height: 22rem; overflow-y: auto;
		background: var(--flaeche-2);
		border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: inset 2px 2px 0 rgba(0, 0, 0, .08);
		padding: .6rem .8rem;
	}
	.seite h3 { margin: 0; }
	.klein { font-size: .85rem; margin: .2rem 0 .4rem; }
	@media (max-width: 900px) {
		.seite { max-height: 40vh; }
	}
</style>
