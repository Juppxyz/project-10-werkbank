<script>
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { beforeNavigate } from '$app/navigation';
	import { flushSync } from 'svelte';
	import Notiz from '#lib/components/Notiz.svelte';
	import Wann from '#lib/components/Wann.svelte';
	import { NOTIZ_HILFE } from '#lib/notiz.js';
	let { data } = $props();
	const d = $derived(data.department);
	const s = $derived(data.seite);

	// Direkt nach dem Anlegen (…?bearbeiten) gleich im Schreib-Modus starten
	// svelte-ignore state_referenced_locally
	let bearbeiten = $state(data.canEdit && page.url.searchParams.has('bearbeiten'));
	// svelte-ignore state_referenced_locally
	let entwurf = $state({ title: data.seite.title, body: data.seite.body, version: data.seite.version });
	let fehler = $state('');
	let konflikt = $state(null); // { version } wenn jemand anderes schneller war
	let speichert = $state(false);
	let speichernKnopf = $state(null);

	const geaendert = $derived(bearbeiten && (entwurf.title !== s.title || entwurf.body !== s.body));

	function starten() {
		entwurf = { title: s.title, body: s.body, version: s.version };
		fehler = '';
		konflikt = null;
		bearbeiten = true;
	}
	function abbrechen() {
		if (geaendert && !confirm('Deine Änderungen verwerfen?')) return;
		bearbeiten = false;
		fehler = '';
		konflikt = null;
	}

	const absenden = ({ action, cancel }) => {
		if (action.search.includes('loeschen') && !confirm(`Seite „${s.title}“ wirklich löschen?`)) return cancel();
		speichert = true;
		return async ({ result, update }) => {
			// Nach erfolgreichem Löschen nicht mehr nach ungespeicherten Änderungen fragen
			speichert = action.search.includes('loeschen') && result.type === 'redirect';
			if (result.type === 'failure' || result.type === 'error') {
				// Der Text bleibt im Feld stehen, egal was schiefging
				fehler =
					result.type === 'failure'
						? (result.data?.fehler ?? 'Hat nicht geklappt.')
						: result.status === 404
							? 'Die Seite wurde inzwischen gelöscht. Kopier dir deinen Text, bevor du weggehst.'
							: 'Speichern hat nicht geklappt (Verbindung weg?). Dein Text ist noch da. Versuch es gleich noch mal.';
				konflikt = result.type === 'failure' && result.data?.konflikt ? { version: result.data.version } : null;
				return;
			}
			if (result.type === 'success') {
				bearbeiten = false;
				fehler = '';
				konflikt = null;
				history.replaceState(history.state, '', page.url.pathname); // ?bearbeiten aus der Adresse nehmen
			}
			await update({ reset: false });
		};
	};

	// Enter im Namensfeld speichert, löst aber nie „Löschen“ oder „Meine Fassung speichern“ aus
	function enterSpeichert(e) {
		if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return;
		e.preventDefault();
		if (speichernKnopf && !speichernKnopf.disabled) e.currentTarget.requestSubmit(speichernKnopf);
	}

	// Ungespeicherte Änderungen nicht aus Versehen wegklicken
	beforeNavigate(({ cancel, type }) => {
		if (!geaendert || speichert) return;
		if (type === 'leave') return cancel(); // Browser fragt selbst nach
		if (!confirm('Du hast ungespeicherte Änderungen. Trotzdem weg?')) cancel();
	});
</script>

<svelte:head><title>{s.title} · Notizen · Werkbank</title></svelte:head>

<div class="panel tafel">
	<div class="reihe kopf">
		<a href="/a/{d.slug}/notizen" class="blass">← alle Notizen</a>
		<span class="luecke"></span>
		{#if !bearbeiten && data.canEdit}
			<button class="holz klein" onclick={starten}>✏️ Bearbeiten</button>
		{/if}
	</div>

	{#if bearbeiten}
		<!-- Enter-Taste abfangen, damit sie nie „Löschen“ auslöst (das Formular selbst bleibt normal bedienbar) -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form method="POST" action="?/speichern" use:enhance={absenden} class="schreiben" onkeydown={enterSpeichert}>
			<input type="hidden" name="version" value={entwurf.version} />
			<input class="titel-feld" name="title" bind:value={entwurf.title} maxlength="100" required aria-label="Name der Seite" />
			<div class="zwei">
				<label class="feld">
					<span class="beschriftung">Schreiben</span>
					<textarea name="body" bind:value={entwurf.body} rows="18" maxlength="50000" placeholder="Einfach losschreiben …"></textarea>
					<small class="blass">{NOTIZ_HILFE}</small>
				</label>
				<div class="feld">
					<span class="beschriftung">Vorschau</span>
					<div class="vorschau">
						{#if entwurf.body.trim()}<Notiz text={entwurf.body} />{:else}<p class="blass">Hier erscheint, wie die Seite aussieht.</p>{/if}
					</div>
				</div>
			</div>
			{#if fehler}<p class="fehler">⚠️ {fehler}</p>{/if}
			<div class="reihe aktionen">
				{#if data.darfLoeschen && !konflikt}
					<button class="gefahr" formaction="?/loeschen" formnovalidate>🗑️ Löschen</button>
				{/if}
				<span class="luecke"></span>
				{#if konflikt}
					<a class="knopf holz" href={page.url.pathname} data-sveltekit-reload>Neu laden (deine Änderungen gehen verloren)</a>
					<button type="submit" class="gefahr" onclick={() => flushSync(() => (entwurf.version = konflikt.version))}>Meine Fassung speichern</button>
				{:else}
					<button type="button" class="holz" onclick={abbrechen}>Abbrechen</button>
					<button type="submit" bind:this={speichernKnopf} disabled={speichert}>Speichern</button>
				{/if}
			</div>
		</form>
	{:else}
		<h2 class="titel">{s.title}</h2>
		<p class="blass meta">
			Zuletzt geändert von {s.updated_by_name ?? 'jemandem'}, <Wann zeit={s.updated_at} />
		</p>
		{#if s.body.trim()}
			<Notiz text={s.body} />
		{:else}
			<p class="blass">Diese Seite ist noch leer.{#if data.canEdit} <button class="leise" onclick={starten}>Jetzt schreiben</button>{/if}</p>
		{/if}
		{#if fehler}<p class="fehler">⚠️ {fehler}</p>{/if}
	{/if}
</div>

<svelte:window onbeforeunload={(e) => { if (geaendert && !speichert) e.preventDefault(); }} />

<style>
	.tafel { border-top-left-radius: 0; }
	.kopf { margin-bottom: .8rem; }
	.luecke { flex: 1; }
	.titel { font-size: 1.7rem; margin: 0 0 .2rem; overflow-wrap: anywhere; }
	.meta { margin: 0 0 1.2rem; font-size: .88rem; }
	.titel-feld { width: 100%; font-family: var(--schrift-titel); font-weight: 600; font-size: 1.4rem; }
	.zwei { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: .8rem; }
	.feld { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
	.beschriftung { font-family: var(--schrift-titel); font-weight: 500; color: var(--text-blass); }
	textarea { width: 100%; min-height: 22rem; resize: vertical; line-height: 1.5; }
	.feld small { font-size: .78rem; }
	.vorschau {
		flex: 1; min-height: 22rem; max-height: 60vh; overflow-y: auto;
		padding: .7rem .9rem; background: var(--weiss);
		border: 2px dashed var(--rand-hell); border-radius: var(--radius);
	}
	.aktionen { margin-top: 1rem; }
	@media (max-width: 900px) {
		.zwei { grid-template-columns: 1fr; }
		textarea { min-height: 14rem; }
		.vorschau { min-height: 6rem; }
	}
	@media (max-width: 600px) {
		.aktionen .luecke { display: none; }
		.aktionen > :is(button, a):not([formaction]) { flex: 1 1 40%; justify-content: center; }
		.aktionen > .gefahr[formaction] { order: 2; }
	}
</style>
