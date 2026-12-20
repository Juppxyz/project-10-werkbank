<script>
	import Mindmap from '#lib/components/Mindmap.svelte';
	let { data } = $props();
</script>

<svelte:head><title>{data.map.title} · Werkbank</title></svelte:head>

<div class="pergament rahmen">
	<div class="reihe kopf">
		<a href="/a/{data.department.slug}" class="blass">← alle Karten</a>
		<h2>🗺️ {data.map.title}</h2>
		{#if data.map.owner_name}<span class="blass">· persönliche Karte von {data.map.owner_name}</span>{/if}
		{#if !data.canEditMap}<span class="lesen">👀 nur lesen</span>{/if}
	</div>
	{#key data.map.id}
		<Mindmap mapId={data.map.id} initialNodes={data.nodes} canEdit={data.canEditMap} />
	{/key}
</div>

<style>
	.rahmen { border-top-left-radius: 0; padding: 1rem; }
	.kopf { margin-bottom: .6rem; }
	.kopf h2 { margin: 0; }
	.lesen { background: var(--gold-hell); padding: .1em .6em; border-radius: 999px; font-size: .9rem; }
</style>
