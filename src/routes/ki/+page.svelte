<script>
	import KiVerbindungen from '#lib/components/KiVerbindungen.svelte';
	let { data, form } = $props();
	let kopiert = $state(false);
	async function kopieren() {
		await navigator.clipboard.writeText(data.adresse);
		kopiert = true;
		setTimeout(() => (kopiert = false), 2000);
	}
</script>

<svelte:head><title>KI verbinden · Werkbank</title></svelte:head>

<h1 class="seitentitel">🤖 Deine KI</h1>

{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}

{#if !data.an}
	<div class="panel">
		<p>Der KI-Zugang ist gerade ausgeschaltet.</p>
		{#if data.verbindungen.length}<KiVerbindungen liste={data.verbindungen} />{/if}
	</div>
{:else}
	<div class="spalten">
		<section class="panel">
			<h2>Verbinden</h2>
			<p>Deine KI kann Mindmaps, Aufgaben, Mods und Notizen lesen{#if data.schreiben}, Aufgaben anlegen und ändern und Ideen in Mindmaps einfügen{/if}. Trag dafür diese Adresse in der KI ein:</p>
			<div class="reihe adresse">
				<code>{data.adresse}</code>
				<button class="holz klein" onclick={kopieren}>{kopiert ? '✓ kopiert' : '📋 Kopieren'}</button>
			</div>
			{#if data.dienste.claude}
				<details open>
					<summary>So geht es in Claude</summary>
					<ol>
						<li>In Claude: Einstellungen → Connectors → eigenen Connector hinzufügen.</li>
						<li>Name „Werkbank“, Adresse von oben einfügen, dann <b>Verbinden</b>.</li>
						<li>Mit Discord anmelden und zustimmen. Fertig, auch am Handy.</li>
					</ol>
				</details>
			{/if}
			{#if data.dienste.chatgpt}
				<details open={!data.dienste.claude}>
					<summary>So geht es in ChatGPT</summary>
					<ol>
						<li>Im Browser auf <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">chatgpt.com/plugins</a>: Plus-Zeichen → eigenen MCP-Server hinzufügen.</li>
						<li>Name „Werkbank“, Adresse von oben, Anmeldung mit OAuth.</li>
						<li>Mit Discord anmelden und zustimmen.</li>
					</ol>
					<p class="blass klein">Ob das geht, hängt vom Abo ab: kostenlos nicht, Pro nur zum Lesen, Business und Enterprise ganz.</p>
				</details>
			{/if}
			{#if data.dienste.lokal}
				<details>
					<summary>Claude Code und andere Programme</summary>
					<p><code class="block">claude mcp add --transport http werkbank {data.adresse}</code></p>
				</details>
			{/if}
		</section>

		<section class="panel">
			<h2>Verbunden</h2>
			<KiVerbindungen liste={data.verbindungen} />
			<h3>Gut zu wissen</h3>
			<ul class="punkte">
				<li>Die KI darf nie mehr als du und kann nichts löschen.</li>
				{#if data.schreiben}<li>Höchstens {data.grenzen.stunde} Änderungen pro Stunde und {data.grenzen.tag} pro Tag.</li>{/if}
				<li>Alles, was sie macht, steht mit 🤖 im <a href="/verlauf">Verlauf</a> und lässt sich dort zurücknehmen.</li>
			</ul>
		</section>
	</div>
{/if}

<style>
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 1.25rem; align-items: start; }
	.adresse { margin: .8rem 0 1rem; }
	code { font-size: .95rem; background: var(--flaeche-2); border: 2px solid var(--rand); border-radius: var(--radius); padding: .35em .6em; overflow-wrap: anywhere; }
	code.block { display: block; }
	details { border-top: 2px solid var(--rand-hell); padding: .6rem 0; }
	summary { cursor: pointer; font-weight: 600; }
	ol, .punkte { margin: .5rem 0; padding-left: 1.3rem; display: grid; gap: .3rem; }
	.klein { font-size: .88rem; }
</style>
