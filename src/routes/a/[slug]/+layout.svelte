<script>
	import { page } from '$app/state';
	import Block from '#lib/components/Block.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data, children } = $props();
	const d = $derived(data.department);
	const basis = $derived(`/a/${d.slug}`);
	const aufKarten = $derived(page.url.pathname === basis || page.url.pathname.includes('/karte/'));
	const aufAufgaben = $derived(page.url.pathname.endsWith('/aufgaben'));
	const aufNotizen = $derived(page.url.pathname.startsWith(basis + '/notizen'));
	const aufBildern = $derived(page.url.pathname === basis + '/bilder');
</script>

<svelte:head><title>{d.name} · Werkbank</title></svelte:head>

<section class="kopf">
	<Block color={d.color} emoji={d.emoji} size={72} />
	<div class="text">
		<h1 class="seitentitel">{d.name}</h1>
		<p>{d.description}</p>
		<div class="reihe">
			{#each data.members as u (u.id)}<Avatar user={u} size={28} />{/each}
			{#if !data.canEdit}
				<span class="hinweis">👀 Nur zuschauen. <a href="/a">Frag den Beitritt an</a>, um mitzumachen.</span>
			{/if}
		</div>
	</div>
</section>

<nav class="reiter" aria-label="Bereiche der Abteilung">
	<a href={basis} class={{ 'aktiv': aufKarten }} aria-current={aufKarten ? 'page' : undefined}><span class="icon">🗺️</span> Mindmaps</a>
	<a href="{basis}/aufgaben" class={{ 'aktiv': aufAufgaben }} aria-current={aufAufgaben ? 'page' : undefined}><span class="icon">⛏️</span> Aufgaben</a>
	<a href="{basis}/notizen" class={{ 'aktiv': aufNotizen }} aria-current={aufNotizen ? 'page' : undefined}><span class="icon">📝</span> Notizen</a>
	<a href="{basis}/bilder" class={{ 'aktiv': aufBildern }} aria-current={aufBildern ? 'page' : undefined}><span class="icon">🖼️</span> Bilder</a>
</nav>

<div class="inhalt">
	{@render children()}
</div>

<style>
	.kopf { display: flex; gap: 1.2rem; align-items: center; color: var(--text-hell); margin-bottom: 1.25rem; }
	.kopf h1 { margin: 0; }
	.kopf p { margin: .2rem 0 .5rem; color: var(--text-hell-blass); }
	.hinweis {
		background: var(--grund-2); border: 2px solid var(--schwarz); border-radius: var(--radius);
		padding: .15em .7em; font-size: .9rem;
	}
	.hinweis a { color: var(--gold); }
	/* Reiter wie im Inventar: der aktive geht nahtlos ins Panel über */
	.reiter { display: flex; gap: .3rem; padding-left: .8rem; position: relative; z-index: 1; margin-bottom: -2px; }
	.reiter a {
		font-family: var(--schrift-titel); font-weight: 500; text-decoration: none; color: var(--text-hell-blass);
		padding: .5em 1.1em .45em;
		background: var(--grund-2);
		border: 2px solid var(--schwarz); border-bottom: none; border-radius: var(--radius) var(--radius) 0 0;
	}
	.reiter a:hover { color: var(--weiss); background: var(--grund-3); }
	.reiter a.aktiv { background: var(--flaeche); color: var(--text); border-color: var(--rand); box-shadow: inset 0 2px 0 var(--weiss); }
	/* Schmal: Symbol über dem Wort, damit alle Reiter nebeneinander passen */
	@media (max-width: 600px) {
		.reiter { padding: 0 .3rem; gap: .2rem; }
		.reiter a { padding: .4em .3em .35em; font-size: .85rem; flex: 1 1 0; text-align: center; }
		.reiter .icon { display: block; }
	}
	.inhalt { position: relative; }
</style>
