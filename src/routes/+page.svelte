<script>
	import Wappen from '#lib/components/Wappen.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data } = $props();

	const gruesse = ['Sei gegrüßt', 'Willkommen zurück', 'Heil dir', 'Ahoi', 'Glück auf'];
	const gruss = gruesse[new Date().getDate() % gruesse.length];
	const statusText = { offen: 'Offen', arbeit: 'In Arbeit', fertig: 'Fertig' };
</script>

<svelte:head><title>Übersicht · Werkbank</title></svelte:head>

<section class="kopf">
	<Avatar user={data.user} size={64} />
	<div>
		<h1>{gruss}, {data.user.name}!</h1>
		<p class="blass hell">Was schmieden wir heute?</p>
	</div>
</section>

{#if data.anfragen}
	<a class="pergament anfrage" href="/a">📯 {data.anfragen} {data.anfragen === 1 ? 'Gefährte möchte' : 'Gefährten möchten'} einer Abteilung beitreten. Jetzt ansehen →</a>
{/if}

<section class="zahlen">
	<div class="pergament zahl"><b>{data.zahlen.offen}</b><span>offene Aufgaben</span></div>
	<div class="pergament zahl"><b>{data.zahlen.fertig}</b><span>erledigt</span></div>
	<div class="pergament zahl"><b>{data.zahlen.ideen}</b><span>Ideen in Mindmaps</span></div>
	<div class="pergament zahl"><b>{data.zahlen.leute}</b><span>Gefährten</span></div>
</section>

<div class="spalten">
	<section class="pergament">
		<h2>🗡️ Deine Aufgaben</h2>
		{#if data.meine.length === 0}
			<p class="blass">Keine offenen Aufgaben. Zeit für ein Abenteuer!</p>
		{:else}
			<ul class="liste">
				{#each data.meine as t (t.id)}
					<li>
						<a href="/a/{t.dep_slug}/aufgaben">{t.title}</a>
						<span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span>
						<span class="blass">· {statusText[t.status]}</span>
					</li>
				{/each}
			</ul>
		{/if}
		<a class="knopf klein holz" href="/aufgaben">Alle Aufgaben</a>
	</section>

	<section class="pergament">
		<h2>🗺️ Zuletzt bearbeitete Karten</h2>
		<ul class="liste">
			{#each data.karten as k (k.id)}
				<li>
					<a href="/a/{k.slug}/karte/{k.id}">{k.title}</a>
					<span class="marke" style="background:{k.color}">{k.emoji} {k.dep_name}</span>
					{#if k.owner_name}<span class="blass">· von {k.owner_name}</span>{/if}
				</li>
			{/each}
		</ul>
	</section>
</div>

<h2 class="hell">🛡️ Abteilungen</h2>
<div class="raster">
	{#each data.departments as d (d.id)}
		<a class="pergament abt" href="/a/{d.slug}">
			<Wappen color={d.color} emoji={d.emoji} size={54} />
			<div>
				<h3>{d.name}</h3>
				<p class="blass">{d.description}</p>
				{#if d.member}<span class="marke gold">Mitglied</span>{/if}
			</div>
		</a>
	{/each}
</div>

<style>
	.anfrage { display: block; margin-bottom: 1.25rem; padding: .8rem 1.2rem; text-decoration: none; color: var(--tinte); font-weight: 700; animation: schweben 3s ease-in-out infinite; }
	.kopf { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.25rem; }
	.kopf h1 { color: var(--gold-hell); text-shadow: 0 2px 0 #000; margin: 0; }
	.hell { color: var(--pergament); }
	h2.hell { margin-top: 2rem; text-shadow: 0 2px 0 #000; }
	.zahlen { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 1.25rem; }
	.zahl { text-align: center; padding: .9rem; transition: transform .2s; }
	.zahl:hover { transform: rotate(-1.5deg) scale(1.03); }
	.zahl b { display: block; font-family: var(--schrift-titel); font-size: 2.2rem; color: var(--siegel); }
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 1.25rem; }
	.liste { list-style: none; padding: 0; margin: 0 0 1rem; }
	.liste li { padding: .4rem 0; border-bottom: 1px dashed var(--pergament-rand); }
	.liste li::before { content: '✦ '; color: var(--gold); }
	.marke { font-size: .8rem; padding: .1em .55em; border-radius: 999px; border: 1px solid rgba(0,0,0,.2); white-space: nowrap; }
	.marke.gold { background: var(--gold-hell); }
	.abt { display: flex; gap: 1rem; text-decoration: none; color: inherit; transition: transform .2s; }
	.abt:hover { transform: translateY(-4px) rotate(.5deg); }
	.abt h3 { margin: 0 0 .2rem; }
	.abt p { margin: 0 0 .4rem; }
</style>
