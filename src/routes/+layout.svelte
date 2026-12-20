<script>
	import '@fontsource/medievalsharp';
	import '@fontsource/alegreya/400.css';
	import '@fontsource/alegreya/700.css';
	import '@fontsource/alegreya/400-italic.css';
	import '../app.css';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import Wappen from '#lib/components/Wappen.svelte';

	let { data, children } = $props();
	const aktiv = (p) => (p === '/' ? page.url.pathname === '/' : page.url.pathname === p || page.url.pathname.startsWith(p + '/'));
</script>

<svelte:head><title>Werkbank</title></svelte:head>

{#if data.user}
	<header>
		<a class="logo" href="/">
			<Wappen color="#2c5d8f" emoji="⚒️" size={38} />
			<span class="titel">Werkbank</span>
		</a>
		<nav>
			<a href="/" class={{ 'aktiv': aktiv('/') }}>📜 Übersicht</a>
			<a href="/a" class={{ 'aktiv': aktiv('/a') }}>🛡️ Abteilungen</a>
			<a href="/aufgaben" class={{ 'aktiv': aktiv('/aufgaben') }}>🗡️ Aufgaben</a>
			<a href="/leute" class={{ 'aktiv': aktiv('/leute') }}>👥 Gefährten</a>
			{#if data.user.role === 'admin'}
				<a href="/admin" class={{ 'aktiv': aktiv('/admin') }}>👑 Admin</a>
			{/if}
		</nav>
		<div class="ich">
			<Avatar user={data.user} />
			<span>{data.user.name}</span>
			<form method="POST" action="/logout"><button class="holz klein" title="Abmelden">🚪</button></form>
		</div>
	</header>
{/if}

<main>
	{@render children()}
</main>

<style>
	header {
		display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap;
		padding: .6rem 1.5rem;
		background: linear-gradient(#4a2d18, #2f1c0f);
		border-bottom: 4px solid var(--gold);
		box-shadow: 0 4px 14px rgba(0,0,0,.5);
		position: sticky; top: 0; z-index: 20;
	}
	.logo { display: flex; align-items: center; gap: .6rem; text-decoration: none; color: var(--gold-hell); }
	.logo .titel { font-size: 1.6rem; margin: 0; text-shadow: 0 2px 0 #000; }
	nav { display: flex; gap: .3rem; flex-wrap: wrap; flex: 1; }
	nav a {
		color: var(--pergament); text-decoration: none; font-family: var(--schrift-titel);
		padding: .35em .8em; border-radius: 8px; transition: background .2s, transform .2s;
	}
	nav a:hover { background: rgba(255,255,255,.08); transform: translateY(-2px); }
	nav a.aktiv { background: var(--pergament); color: var(--tinte); box-shadow: inset 0 0 10px rgba(140,95,40,.4); }
	.ich { display: flex; align-items: center; gap: .6rem; color: var(--pergament); }
	.ich form { margin: 0; }
	main { max-width: 1200px; margin: 0 auto; padding: 1.5rem; }
</style>
