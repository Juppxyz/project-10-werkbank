<script>
	import { page } from '$app/state';
	import Wappen from '#lib/components/Wappen.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data, children } = $props();
	const d = $derived(data.department);
	const basis = $derived(`/a/${d.slug}`);
</script>

<svelte:head><title>{d.name} · Werkbank</title></svelte:head>

<section class="kopf">
	<Wappen color={d.color} emoji={d.emoji} size={80} />
	<div class="text">
		<h1>{d.name}</h1>
		<p>{d.description}</p>
		<div class="reihe">
			{#each data.members as u (u.id)}<Avatar user={u} size={28} />{/each}
			{#if !data.canEdit}
				<span class="hinweis">👀 Nur zuschauen. <a href="/a">Frag den Beitritt an</a>, um mitzumachen.</span>
			{/if}
		</div>
	</div>
</section>

<nav class="reiter">
	<a href={basis} class={{ 'aktiv': page.url.pathname === basis || page.url.pathname.includes('/karte/') }}>🗺️ Mindmaps</a>
	<a href="{basis}/aufgaben" class={{ 'aktiv': page.url.pathname.endsWith('/aufgaben') }}>🗡️ Aufgaben</a>
</nav>

<div class="inhalt">
	{@render children()}
</div>

<style>
	.kopf { display: flex; gap: 1.2rem; align-items: center; color: var(--pergament); margin-bottom: 1rem; }
	.kopf h1 { color: var(--gold-hell); text-shadow: 0 2px 0 #000; margin: 0; font-size: 2.4rem; }
	.kopf p { margin: .2rem 0 .5rem; }
	.hinweis { background: rgba(0,0,0,.3); padding: .2em .7em; border-radius: 999px; font-size: .9rem; }
	.hinweis a { color: var(--gold-hell); }
	.reiter { display: flex; gap: .4rem; padding-left: 1rem; }
	.reiter a {
		font-family: var(--schrift-titel); text-decoration: none; color: var(--pergament);
		padding: .5em 1.2em; border-radius: 12px 12px 0 0;
		background: rgba(0,0,0,.25);
	}
	.reiter a.aktiv { background: var(--pergament); color: var(--tinte); }
	.inhalt { position: relative; }
</style>
