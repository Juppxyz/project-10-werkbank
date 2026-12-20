<script>
	import Logo from '#lib/components/Logo.svelte';
	let { data } = $props();
	const fehlerText = {
		'keine-einladung': 'Dich kennt die Werkbank noch nicht. Frag nach einem Einladungslink!',
		sitzung: 'Die Anmeldung ist abgelaufen. Versuch es nochmal.',
		discord: 'Discord hat nicht mitgespielt. Versuch es nochmal.',
		gesperrt: 'Dein Zugang ist gesperrt. Wende dich an den Admin.'
	};
</script>

<svelte:head><title>Anmelden · Werkbank</title></svelte:head>

<div class="tor">
	<div class="karte panel">
		<div class="schweben"><Logo size={96} /></div>
		<h1>Werkbank</h1>
		<p class="blass">Unsere Werkbank fürs Modpack.<br />Zutritt nur mit Einladung.</p>

		{#if data.fehler}
			<p class="fehler">⚠️ {fehlerText[data.fehler] ?? 'Da ist etwas schiefgegangen.'}</p>
		{/if}

		<a class="knopf discord" href="/auth/discord" data-sveltekit-reload>
			<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 -.3 13.6.1 18.1A20 20 0 0 0 6.2 21l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14.2 14.2 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.9 19.9 0 0 0 6.1-2.9c.5-5.2-.8-9.7-3.6-13.7ZM8.5 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>
			Mit Discord anmelden
		</a>

		{#if data.devLogin}
			<form method="POST" action="/auth/dev" class="dev">
				<p class="blass">Entwicklungsmodus: ohne Discord anmelden</p>
				<div class="reihe">
					<input name="name" placeholder="Name" required maxlength="40" />
					<button class="holz">Rein</button>
				</div>
			</form>
		{/if}
	</div>
</div>

<style>
	.tor { min-height: 90vh; display: grid; place-items: center; }
	.karte { max-width: 440px; width: 100%; text-align: center; padding: 2.5rem 2rem; }
	h1 { font-size: 2.6rem; margin: .6rem 0 .3rem; }
	.schweben { display: inline-block; animation: schweben 3s ease-in-out infinite; }
	/* Discord-Knopf in Discords eigener Farbe */
	.discord {
		margin-top: 1rem; font-size: 1.15rem; padding: .7em 1.5em;
		white-space: normal;
		background: #5865f2;
		box-shadow: inset 0 -4px 0 #3a43b8, inset 0 2px 0 rgba(255, 255, 255, .25);
	}
	.discord:hover { background-color: #4752e0; }
	.dev { margin-top: 1.8rem; border-top: 2px solid var(--rand-hell); padding-top: 1rem; }
	.dev .reihe { justify-content: center; flex-wrap: nowrap; }
	.dev input { flex: 1; min-width: 0; width: 0; }
	@media (max-width: 400px) {
		.karte { padding: 2rem 1.25rem; }
	}
</style>
