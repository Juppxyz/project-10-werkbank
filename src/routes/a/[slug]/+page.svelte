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

<div class="panel tafel">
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
			<h2>👤 Persönliche Karten</h2>
			<p class="blass">Eigene Gedanken. Alle können lesen, nur der Besitzer schreibt.</p>
			{#each persoenlich as m (m.id)}
				{@render karte(m)}
			{:else}
				<p class="blass">Noch keine.</p>
			{/each}
		</section>
	</div>

	<form method="POST" action="?/anlegen" class="neu">
		<h3>➕ Neue Karte</h3>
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
		<h3>🕘 Chronik der Karten</h3>
		<Chronik eintraege={data.chronik} mitKarte slug={d.slug} leerText="Noch nichts passiert. Leg los!" />
		<p class="blass"><a href="/verlauf">⏪ Änderungen zurücknehmen</a></p>
	</section>
</div>

{#snippet karte(m)}
	<div class="karte">
		<a href="/a/{d.slug}/karte/{m.id}">
			<span class="symbol">🗺️</span>
			<span>
				<b>{m.title}</b><br />
				<small class="blass">{m.anzahl} Ideen</small>
			</span>
		</a>
		{#if m.owner_id}<Avatar user={{ name: m.owner_name, avatar_url: m.owner_avatar, color: m.owner_color }} size={26} />{/if}
		{#if darfLoeschen(m)}
			<form method="POST" action="?/loeschen" use:enhance={({ cancel }) => { if (!confirm(`„${m.title}" wirklich löschen?`)) cancel(); }}>
				<input type="hidden" name="id" value={m.id} />
				<button class="leise" title="Löschen" aria-label="Karte „{m.title}“ löschen">🗑️</button>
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
		border: 2px solid var(--rand); border-radius: var(--radius);
		background: var(--weiss);
		box-shadow: var(--schatten-klein);
		transition: transform .12s, box-shadow .12s;
	}
	.karte:hover { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 rgba(0, 0, 0, .25); }
	.karte a { flex: 1; display: flex; gap: .6rem; align-items: center; text-decoration: none; color: inherit; }
	.karte form { margin: 0; }
	.symbol { font-size: 1.8rem; }
	.neu { margin-top: 1.5rem; border-top: 2px solid var(--rand-hell); padding-top: 1rem; }
	.neu input { flex: 1 1 14rem; min-width: 0; }
	.chronik { margin-top: 1.5rem; border-top: 2px solid var(--rand-hell); padding-top: 1rem; max-width: 760px; }
</style>
