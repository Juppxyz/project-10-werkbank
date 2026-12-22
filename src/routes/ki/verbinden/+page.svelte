<script>
	import { enhance } from '$app/forms';
	import Block from '#lib/components/Block.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data, form } = $props();
	let unterwegs = $state(false);

	const weiter = () => {
		unterwegs = true;
		return async ({ result, update }) => {
			if (result.type === 'success' && result.data?.weiter) location.assign(result.data.weiter);
			else {
				unterwegs = false;
				await update();
			}
		};
	};
</script>

<svelte:head><title>KI verbinden · Werkbank</title></svelte:head>

<div class="tor">
	<div class="panel karte">
		{#if form?.weiter}
			<!-- nur zu sehen, wenn abgeschickt wurde, bevor das JavaScript der Seite da war -->
			<h1>Fast fertig</h1>
			<a class="knopf" href={form.weiter} rel="external">Weiter</a>
		{:else if data.problem}
			<Block color="var(--stein-dunkel)" emoji="🔌" size={72} />
			{#if data.problem === 'aus'}
				<h1>KI-Zugang ist aus</h1>
				<p>Gerade können sich keine KIs mit der Werkbank verbinden.</p>
			{:else if data.problem === 'dienst-aus'}
				<h1>Nicht erlaubt</h1>
				<p>„{data.name}“ ist für die Werkbank ausgeschaltet.</p>
			{:else if data.problem === 'unbekannt'}
				<h1>Unbekannte KI</h1>
				<p>Hier wollte sich etwas verbinden, das die Werkbank nicht kennt (<b>{data.ziel}</b>). Es wurde nichts freigegeben.</p>
				<p class="blass">Hast du das nicht selbst angestoßen, schließ die Seite einfach.</p>
			{:else if data.problem === 'doppelt'}
				<h1>Da stimmt etwas nicht</h1>
				<p>Diese Anfrage ist seltsam aufgebaut. Es wurde nichts freigegeben.</p>
				<p class="blass">Wolltest du gerade etwas anderes als die Werkbank verbinden? Dann brich das dort ab.</p>
			{:else}
				<h1>Da fehlt etwas</h1>
				<p>So eine Verbindung beginnt immer in der KI selbst.</p>
			{/if}
			<a class="knopf holz" href="/ki">Zur Anleitung</a>
		{:else}
			<Block color="var(--gruen)" emoji="🤖" size={72} />
			<h1>{data.name} verbinden?</h1>
			<p class="ich"><Avatar user={data.user} size={26} /> Angemeldet als <b>{data.user.name}</b></p>
			{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}

			<form method="POST" action="?{data.frage}&/antworten" use:enhance={weiter}>
				<input type="hidden" name="frage" value={data.frage} />
				<fieldset>
					<legend>Was darf {data.imSatz} in deinem Namen?</legend>
					{#if data.schreibenMoeglich}
						<label><input type="radio" name="recht" value="schreiben" checked /> <span><b>Lesen und schreiben</b><br /><small>Aufgaben anlegen und ändern, Ideen in Mindmaps einfügen. Löschen geht nicht.</small></span></label>
					{/if}
					<label><input type="radio" name="recht" value="lesen" checked={!data.schreibenMoeglich} /> <span><b>Nur lesen</b><br /><small>Mindmaps, Aufgaben, Mods und Notizen</small></span></label>
				</fieldset>
				{#if data.schreibenAus}<p class="blass klein">Schreiben ist gerade für alle KIs ausgeschaltet. Diese Verbindung darf auch später nur lesen, dafür müsstest du neu verbinden.</p>{/if}
				<p class="blass klein">Nie mehr, als du selbst darfst. Im Verlauf steht überall dabei, was über {data.imSatz} kam, und du kannst es zurücknehmen oder die Verbindung jederzeit trennen.</p>
				<div class="reihe knoepfe">
					<button name="antwort" value="ja" disabled={unterwegs}>Verbinden</button>
					<button name="antwort" value="nein" class="holz" disabled={unterwegs}>Abbrechen</button>
				</div>
				<p class="achtung klein">Nur verbinden, wenn du gerade selbst <b>{data.adresse}</b> eingetragen hast. Kam diese Seite beim Verbinden von etwas anderem, dann abbrechen.</p>
				<p class="blass klein">Danach geht es zurück zu <b>{data.ziel}</b>.</p>
			</form>
		{/if}
	</div>
</div>

<style>
	.tor { min-height: 70vh; display: grid; place-items: center; }
	.karte { max-width: 480px; width: 100%; text-align: center; padding: 2rem; }
	h1 { margin: .8rem 0 .4rem; font-size: 1.7rem; }
	.ich { display: flex; justify-content: center; align-items: center; gap: .4rem; }
	fieldset { border: 0; padding: 0; margin: 1rem 0; text-align: left; display: grid; gap: .5rem; }
	legend { font-weight: 600; margin-bottom: .5rem; }
	label { display: flex; gap: .7rem; align-items: flex-start; padding: .6rem .8rem; border: 2px solid var(--rand); border-radius: var(--radius); background: var(--weiss); cursor: pointer; }
	label:has(:checked) { background: var(--gruen-blass); }
	label input { margin-top: .35rem; box-shadow: none; }
	.klein { font-size: .88rem; }
	.achtung { overflow-wrap: anywhere; }
	.knoepfe { justify-content: center; margin: 1rem 0; }
</style>
