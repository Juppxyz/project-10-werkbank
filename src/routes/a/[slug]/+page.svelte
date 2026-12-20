<script>
	import { enhance } from '$app/forms';
	import Avatar from '#lib/components/Avatar.svelte';
	import Chronik from '#lib/components/Chronik.svelte';
	let { data, form } = $props();
	const d = $derived(data.department);
	const gemeinsam = $derived(data.maps.filter((m) => !m.owner_id));
	const persoenlich = $derived(data.maps.filter((m) => m.owner_id));
	const darfLoeschen = (m) =>
		data.user.role === 'admin' || m.owner_id === data.user.id || (!m.owner_id && m.created_by === data.user.id && data.canEdit);
</script>

<div class="pergament tafel">
	<div class="spalten">
		<section>
			<h2>🤝 Gemeinsame Karten</h2>
			<p class="blass">Hier arbeiten alle Mitglieder zusammen.</p>
			{#each gemeinsam as m (m.id)}
				{@render karte(m)}
			{:else}
				<p class="blass">Noch keine.</p>
			{/each}
		</section>
		<section>
			<h2>🪶 Persönliche Karten</h2>
			<p class="blass">Eigene Gedanken. Alle können lesen, nur der Besitzer schreibt.</p>
			{#each persoenlich as m (m.id)}
				{@render karte(m)}
			{:else}
				<p class="blass">Noch keine.</p>
			{/each}
		</section>
	</div>

	<form method="POST" action="?/anlegen" class="neu">
		<h3>✨ Neue Karte entrollen</h3>
		<div class="reihe">
			<input name="title" placeholder="z. B. Boss-Ideen" required maxlength="100" />
			<select name="art">
				<option value="gemeinsam" disabled={!data.canEdit}>gemeinsam</option>
				<option value="persoenlich" selected={!data.canEdit}>persönlich</option>
			</select>
			<button>Anlegen</button>
		</div>
		{#if form?.fehler}<p class="fehler">{form.fehler}</p>{/if}
	</form>

	<section class="chronik">
		<h3>📜 Chronik der Karten</h3>
		<Chronik eintraege={data.chronik} mitKarte slug={d.slug} leerText="Noch nichts passiert. Leg los!" />
	</section>
</div>

{#snippet karte(m)}
	<div class="karte">
		<a href="/a/{d.slug}/karte/{m.id}">
			<span class="rolle">🗺️</span>
			<span>
				<b>{m.title}</b><br />
				<small class="blass">{m.anzahl} Ideen</small>
			</span>
		</a>
		{#if m.owner_id}<Avatar user={{ name: m.owner_name, avatar_url: m.owner_avatar, color: m.owner_color }} size={26} />{/if}
		{#if darfLoeschen(m)}
			<form method="POST" action="?/loeschen" use:enhance={({ cancel }) => { if (!confirm(`„${m.title}" wirklich verbrennen?`)) cancel(); }}>
				<input type="hidden" name="id" value={m.id} />
				<button class="leise" title="Löschen">🔥</button>
			</form>
		{/if}
	</div>
{/snippet}

<style>
	.tafel { border-top-left-radius: 0; }
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 2rem; }
	.karte {
		display: flex; align-items: center; gap: .6rem;
		padding: .5rem .7rem; margin-bottom: .5rem;
		border: 2px solid var(--pergament-rand); border-radius: 10px;
		background: rgba(255,255,255,.35);
		transition: transform .15s, background .15s;
	}
	.karte:hover { transform: translateX(4px); background: rgba(255,255,255,.6); }
	.karte a { flex: 1; display: flex; gap: .6rem; align-items: center; text-decoration: none; color: inherit; }
	.karte form { margin: 0; }
	.rolle { font-size: 1.8rem; }
	.neu { margin-top: 1.5rem; border-top: 2px dashed var(--pergament-rand); padding-top: 1rem; }
	.fehler { color: var(--siegel); }
	.chronik { margin-top: 1.5rem; border-top: 2px dashed var(--pergament-rand); padding-top: 1rem; max-width: 760px; }
</style>
