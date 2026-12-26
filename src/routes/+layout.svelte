<script>
	import '@fontsource/pixelify-sans/400.css';
	import '@fontsource/pixelify-sans/500.css';
	import '@fontsource/pixelify-sans/600.css';
	import '@fontsource-variable/inter';
	import '../app.css';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import Logo from '#lib/components/Logo.svelte';

	let { data, children } = $props();
	const aktiv = (p) => (p === '/' ? page.url.pathname === '/' : page.url.pathname === p || page.url.pathname.startsWith(p + '/'));
</script>

<svelte:head><title>Werkbank</title></svelte:head>

{#if data.user}
	<header>
		<div class="leiste">
			<a class="logo" href="/">
				<Logo size={34} />
				<span class="titel">Werkbank</span>
			</a>
			<nav aria-label="Hauptmenü">
				<a href="/" class={{ 'aktiv': aktiv('/') }} aria-current={aktiv('/') ? 'page' : undefined}>🏠 Übersicht</a>
				<a href="/a" class={{ 'aktiv': aktiv('/a') }} aria-current={aktiv('/a') ? 'page' : undefined}>🧱 Abteilungen</a>
				<a href="/aufgaben" class={{ 'aktiv': aktiv('/aufgaben') }} aria-current={aktiv('/aufgaben') ? 'page' : undefined}>⛏️ Aufgaben</a>
				<a href="/kalender" class={{ 'aktiv': aktiv('/kalender') }} aria-current={aktiv('/kalender') ? 'page' : undefined}>📅 Kalender</a>
				<a href="/mods" class={{ 'aktiv': aktiv('/mods') }} aria-current={aktiv('/mods') ? 'page' : undefined}>🧩 Mods</a>
				<a href="/leute" class={{ 'aktiv': aktiv('/leute') }} aria-current={aktiv('/leute') ? 'page' : undefined}>👥 Team</a>
				{#if data.user.role === 'admin'}
					<a href="/admin" class={{ 'aktiv': aktiv('/admin') }} aria-current={aktiv('/admin') ? 'page' : undefined}>⚙️ Admin</a>
				{/if}
			</nav>
			<div class="ich">
				<Avatar user={data.user} size={30} />
				<span class="name">{data.user.name}</span>
				{#if data.plattform}<a class="knopf holz klein" href="/plattform" title="Plattform-Einstellungen" aria-label="Plattform-Einstellungen">🔧</a>{/if}
				{#if data.kiAn}<a class="knopf holz klein" href="/ki" title="Deine KI verbinden" aria-label="Deine KI verbinden">🤖</a>{/if}
				<form method="POST" action="/logout"><button class="holz klein" title="Abmelden" aria-label="Abmelden">🚪</button></form>
			</div>
		</div>
		<!-- Gras und Erde unter der Leiste -->
		<div class="erdreich" aria-hidden="true"></div>
	</header>
{/if}

<main>
	{@render children()}
</main>

<style>
	header { position: sticky; top: 0; z-index: 20; }
	.leiste {
		display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap;
		padding: .5rem 1.5rem;
		background: var(--grund-2);
		border-bottom: 2px solid var(--schwarz);
	}
	.erdreich {
		height: 14px;
		/* oben Gras (zwei Grüntöne im Pixelraster), darunter Erde */
		background:
			linear-gradient(var(--gruen-hell), var(--gruen-hell)) top / 100% 2px no-repeat,
			repeating-linear-gradient(90deg, #5b9a33 0 8px, #4c8a2b 8px 12px, #5b9a33 12px 20px, #437d25 20px 24px) 0 2px / 100% 5px no-repeat,
			repeating-linear-gradient(90deg, var(--erde) 0 6px, var(--erde-dunkel) 6px 10px, #8a6446 10px 16px, var(--erde-dunkel) 16px 18px) bottom / 100% 7px no-repeat;
		box-shadow: 0 4px 0 rgba(0, 0, 0, .45);
	}
	.logo { display: flex; align-items: center; gap: .6rem; text-decoration: none; color: var(--weiss); }
	.logo .titel { font-size: 1.5rem; margin: 0; text-shadow: 2px 2px 0 var(--schwarz); }
	nav { display: flex; gap: .2rem; flex-wrap: wrap; flex: 1; }
	nav a {
		position: relative;
		color: var(--text-hell-blass); text-decoration: none;
		font-family: var(--schrift-titel); font-weight: 500;
		padding: .45em .8em;
		border-radius: var(--radius);
		transition: background-color .12s, color .12s;
	}
	nav a:hover { background: var(--grund-3); color: var(--weiss); }
	nav a.aktiv { color: var(--weiss); background: var(--grund-3); }
	nav a.aktiv::after {
		content: ''; position: absolute; left: .5em; right: .5em; bottom: -2px; height: 4px;
		background: var(--gruen-hell); box-shadow: 0 2px 0 var(--gruen-dunkel);
	}
	.ich { display: flex; align-items: center; gap: .6rem; color: var(--text-hell); }
	.ich form { margin: 0; }
	.ich .name { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	main { max-width: 1200px; margin: 0 auto; padding: 1.75rem 1.5rem 3rem; }
	/* Etwas schmalere Fenster: Menü enger, Name weg, damit alles in eine Zeile passt */
	@media (min-width: 1041px) and (max-width: 1240px) {
		.leiste { gap: 1rem; }
		.ich { gap: .35rem; }
		.ich .name { display: none; }
		nav { gap: .1rem; }
		nav a { padding: .45em; }
	}
	/* Schmale Fenster: Menü bekommt eine eigene Zeile unter Logo und Avatar */
	@media (max-width: 1040px) {
		.leiste { gap: .6rem 1rem; padding: .5rem .8rem; }
		.ich { margin-left: auto; }
		.ich .name { display: none; }
		nav { order: 3; flex-basis: 100%; }
	}
	/* Handy: Kopfleiste scrollt mit weg, damit mehr Platz bleibt */
	@media (max-width: 720px) {
		header { position: static; }
		main { padding: 1.25rem .8rem 2rem; }
	}
	@media (max-width: 480px) {
		.ich { gap: .35rem; }
		nav { gap: 0; }
		nav a { padding: .4em .45em; font-size: .88rem; }
	}
</style>
