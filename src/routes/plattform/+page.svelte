<script>
	import { enhance, applyAction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import KiVerbindungen from '#lib/components/KiVerbindungen.svelte';
	let { data, form } = $props();

	const sofort = (e) => e.currentTarget.form.requestSubmit();
	// Nur die Daten neu laden: so bleibt der Cursor, wo er ist, und was gerade woanders eingetippt wird, geht nicht verloren
	const merken = () => async ({ result }) => {
		if (result.type === 'success') await invalidateAll();
		else await applyAction(result);
	};
	/** Die geltende Zahl ins Feld schreiben (auch wenn sie woanders geändert wurde), aber nie, während dort jemand tippt. */
	const zeigen = (wert) => (feld) => { if (feld !== document.activeElement) feld.value = wert; };
	/** Zahlenfeld verlassen: speichern, wenn sich etwas geändert hat. Unbrauchbares wird wieder die alte Zahl. */
	function zahlFertig(e, alt) {
		const feld = e.currentTarget;
		if (feld.validity.rangeOverflow) feld.value = feld.max;
		if (!feld.checkValidity()) feld.value = alt;
		else if (Number(feld.value) !== alt) feld.form.requestSubmit();
	}
	const frage = (text) => ({ cancel }) => { if (!confirm(text)) cancel(); };
</script>

<svelte:head><title>Plattform · Werkbank</title></svelte:head>

{#snippet schalter(name, titel, hinweis = '', aus = false)}
	<form method="POST" action="?/setzen" use:enhance={merken}>
		<input type="hidden" name="name" value={name} />
		<label class={['schalter', { aus }]}>
			<input type="checkbox" name="wert" value="1" checked={data.e[name]} onchange={sofort} disabled={aus} />
			<span>{titel}{#if hinweis}<br /><small class="blass">{hinweis}</small>{/if}</span>
		</label>
	</form>
{/snippet}

{#snippet zahlfeld(name, vorher, nachher, max)}
	<form method="POST" action="?/setzen" use:enhance={merken}>
		<input type="hidden" name="name" value={name} />
		<label class="zahl">{vorher} <input type="number" name="wert" defaultValue={data.e[name]} {@attach zeigen(data.e[name])} min="1" {max} required onblur={(ev) => zahlFertig(ev, data.e[name])} /> {nachher}</label>
	</form>
{/snippet}

<h1 class="seitentitel">🔧 Plattform</h1>
<p class="auf-dunkel-blass">Nur für {data.betreuung.join(', ')}. Änderungen gelten sofort.</p>
{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}

<div class="spalten">
	<section class="panel">
		<h2>🤖 KI-Zugang</h2>
		{@render schalter('ki_an', 'KIs dürfen sich verbinden', 'Aus heißt: Alle KIs sind sofort draußen. Beim Einschalten geht es weiter wie vorher.')}
		<div class="gruppe">
			{@render schalter('ki_schreiben', 'KIs dürfen anlegen und ändern', 'Aus heißt: alle KIs nur noch lesen. Löschen können sie nie.', !data.e.ki_an)}
			{@render schalter('ki_claude', 'Claude', '', !data.e.ki_an)}
			{@render schalter('ki_chatgpt', 'ChatGPT', '', !data.e.ki_an)}
			{@render schalter('ki_lokal', 'Programme auf dem eigenen Rechner', 'zum Beispiel Claude Code', !data.e.ki_an)}
		</div>
		<h3>Bremse pro Person</h3>
		{@render zahlfeld('ki_pro_stunde', 'höchstens', 'Änderungen pro Stunde', 2000)}
		{@render zahlfeld('ki_pro_tag', 'höchstens', 'Änderungen in 24 Stunden', 10000)}
		<p class="blass klein">Adresse für die KIs: <code>{data.adresse}</code><br />Die Anleitung fürs Team steht unter <a href="/ki">Deine KI</a>.</p>
	</section>

	<section class="panel">
		<h2>🔑 Anmeldung</h2>
		{@render schalter('einladungen_an', 'Neue Leute dürfen dazukommen', 'Aus heißt: Einladungen lassen sich weder erstellen noch einlösen.')}
		{@render zahlfeld('sitzung_tage', 'Angemeldet bleiben für', 'Tage', 90)}
		<p class="blass klein">Gilt ab der nächsten Anmeldung.</p>
		<form method="POST" action="?/abmelden" use:enhance={frage('Alle anderen Geräte und Leute abmelden? Sie müssen sich neu mit Discord anmelden. Verbundene KIs bleiben verbunden.')}>
			<button class="holz klein">Alle anderen abmelden</button>
			<small class="blass">{form?.abgemeldet ? '✓ erledigt' : `gerade angemeldet: ${data.andereSitzungen} andere`}</small>
		</form>
		<h3>Discord</h3>
		<p class="klein">{data.discord.eingerichtet ? '✓ eingerichtet' : '⚠️ DISCORD_CLIENT_ID oder DISCORD_CLIENT_SECRET fehlt in der .env'}<br />
			<span class="blass">Rückkehr-Adresse im Discord Developer Portal: <code>{data.discord.rueckkehr}</code></span></p>
		<h3>Bilder</h3>
		{@render zahlfeld('bilder_mb', 'höchstens', 'MB für alle zusammen', 20000)}
		<p class="blass klein">Gerade belegt: {data.bilderMb} MB. Sie liegen in der Datenbank und damit auch in jeder Sicherung.</p>
		<h3>Wer hat welche Rechte?</h3>
		<p class="klein"><b>Plattform:</b> {data.betreuung.join(', ')}<br /><b>Admin:</b> {data.admins.join(', ') || 'niemand'}</p>
		<p class="blass klein">Wer auf diese Seite darf, steht nur in der .env auf dem Server (<code>PLATTFORM_DISCORD_IDS</code>). Ein Admin kann das nicht ändern.</p>
	</section>
</div>

<section class="panel unten">
	<div class="reihe">
		<h2>🔌 Verbundene KIs</h2>
		<span style="flex:1"></span>
		<a class="knopf klein holz" href="/verlauf?ki=nur">⏪ Was haben KIs geändert?</a>
		{#if data.verbindungen.length}
			<form method="POST" action="?/alleTrennen" use:enhance={frage('Alle KIs trennen? Jeder muss seine KI danach neu verbinden. Was schon in der Werkbank steht, bleibt.')}>
				<button class="gefahr klein">Alle trennen</button>
			</form>
		{/if}
	</div>
	<KiVerbindungen liste={data.verbindungen} mitPerson />
</section>

<style>
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 1.25rem; align-items: start; }
	.unten { margin-top: 1.25rem; }
	.unten h2 { margin: 0; }
	form { margin: 0 0 .7rem; }
	.unten form { margin: 0; }
	.schalter { display: flex; gap: .7rem; align-items: flex-start; font-weight: 600; cursor: pointer; }
	.schalter small { font-weight: 400; }
	.schalter.aus { opacity: .55; cursor: not-allowed; }
	.schalter input { width: 1.2rem; height: 1.2rem; margin: .15rem 0 0; flex-shrink: 0; accent-color: var(--gruen); box-shadow: none; }
	.gruppe { margin-left: 1.9rem; }
	.zahl input { width: 6rem; margin: 0 .3rem; }
	h3 { margin-top: 1.2rem; }
	.klein { font-size: .88rem; }
	code { overflow-wrap: anywhere; }
</style>
