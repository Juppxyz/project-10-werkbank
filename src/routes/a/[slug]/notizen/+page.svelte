<script>
	import Wann from '#lib/components/Wann.svelte';
	import { kurztext } from '#lib/notiz.js';
	let { data, form } = $props();
	const d = $derived(data.department);
</script>

<svelte:head><title>Notizen · {d.name} · Werkbank</title></svelte:head>

<div class="panel tafel">
	<h2>📝 Notizen</h2>
	<p class="blass">Was festgehalten werden soll: Regeln, Entscheidungen, Listen. Die Mindmaps sind zum Sammeln da, die Notizen zum Merken.</p>

	{#if data.seiten.length}
		<ul class="seiten">
			{#each data.seiten as s (s.id)}
				<li>
					<a href="/a/{d.slug}/notizen/{s.id}">
						<span class="symbol" aria-hidden="true">📄</span>
						<span class="text">
							<b>{s.title}</b>
							{#if s.anfang}<small class="blass vorschau">{kurztext(s.anfang)}</small>{/if}
							<small class="blass">{s.updated_by_name ?? 'Jemand'}, <Wann zeit={s.updated_at} /></small>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="blass leer">Noch keine Notizen.</p>
	{/if}

	{#if data.canEdit}
		<form method="POST" action="?/anlegen" class="neu">
			<h3>＋ Neue Seite</h3>
			<div class="reihe">
				<input name="title" placeholder="z. B. Regeln für Energie" required maxlength="100" aria-label="Name der Seite" />
				<button>Anlegen</button>
			</div>
			{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}
		</form>
	{/if}
</div>

<style>
	.tafel { border-top-left-radius: 0; }
	.seiten { list-style: none; margin: 0; padding: 0; display: grid; gap: .5rem; grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); }
	.seiten a {
		display: flex; gap: .7rem; align-items: flex-start; height: 100%;
		padding: .6rem .8rem; text-decoration: none; color: inherit;
		background: var(--weiss); border: 2px solid var(--rand); border-radius: var(--radius);
		box-shadow: var(--schatten-klein);
		transition: transform .12s, box-shadow .12s;
	}
	.seiten a:hover { transform: translate(-1px, -1px); box-shadow: var(--schatten); }
	.symbol { font-size: 1.6rem; line-height: 1.2; }
	.text { display: flex; flex-direction: column; gap: .1rem; min-width: 0; }
	.text b { overflow-wrap: anywhere; }
	.vorschau { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
	.leer { margin: 1rem 0; }
	.neu { margin-top: 1.5rem; border-top: 2px solid var(--rand-hell); padding-top: 1rem; }
	.neu input { flex: 1 1 14rem; min-width: 0; }
</style>
