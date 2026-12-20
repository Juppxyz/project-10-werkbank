<script>
	import Wappen from '#lib/components/Wappen.svelte';
	let { data } = $props();
	const fehlerText = {
		'keine-einladung': 'Dich kennt die Werkbank noch nicht. Frag nach einem Einladungslink!',
		sitzung: 'Die Anmeldung ist abgelaufen. Versuch es nochmal.',
		discord: 'Discord hat nicht mitgespielt. Versuch es nochmal.',
		gesperrt: 'Du wurdest aus der Gilde verbannt. Wende dich an den Admin.'
	};
</script>

<svelte:head><title>Eintreten · Werkbank</title></svelte:head>

<div class="tor">
	<div class="rolle pergament">
		<div class="schweben"><Wappen color="#2c5d8f" emoji="⚒️" size={90} /></div>
		<h1>Werkbank</h1>
		<p class="blass">Die Schmiede unserer Modpack-Gilde.<br />Nur für geladene Gäste.</p>

		{#if data.fehler}
			<p class="fehler">⚠️ {fehlerText[data.fehler] ?? 'Da ist etwas schiefgegangen.'}</p>
		{/if}

		<a class="knopf discord" href="/auth/discord" data-sveltekit-reload>
			<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.3 18.3 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9 -.3 13.6.1 18.1A20 20 0 0 0 6.2 21l1.3-2.1c-.7-.3-1.4-.6-2-1l.5-.4a14.2 14.2 0 0 0 12 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.9 19.9 0 0 0 6.1-2.9c.5-5.2-.8-9.7-3.6-13.7ZM8.5 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm7 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z"/></svg>
			Mit Discord eintreten
		</a>

		{#if data.devLogin}
			<form method="POST" action="/auth/dev" class="dev">
				<p class="blass">Entwicklungsmodus: ohne Discord anmelden</p>
				<div class="reihe">
					<input name="name" placeholder="Name" required maxlength="40" />
					<button class="holz klein">Rein</button>
				</div>
			</form>
		{/if}
	</div>
</div>

<style>
	.tor { min-height: 90vh; display: grid; place-items: center; }
	.rolle { max-width: 440px; text-align: center; padding: 2.5rem 2rem; }
	h1 { font-size: 2.8rem; margin-top: .4rem; }
	.schweben { display: inline-block; animation: schweben 3s ease-in-out infinite; }
	.discord {
		margin-top: 1rem; font-size: 1.15rem; padding: .7em 1.5em;
		background: radial-gradient(circle at 35% 30%, #7b86ff, #5865f2 60%, #3a43b8);
		box-shadow: 0 3px 0 #2c348f, 0 6px 10px rgba(0,0,0,.35);
	}
	.fehler { background: rgba(164,38,44,.12); border: 2px dashed var(--siegel); padding: .6rem; border-radius: 8px; }
	.dev { margin-top: 1.8rem; border-top: 2px dashed var(--pergament-rand); padding-top: 1rem; }
	.dev .reihe { justify-content: center; }
</style>
