<script>
	import Block from '#lib/components/Block.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { datumNah } from '#lib/termine.js';
	let { data } = $props();

	const gruesse = ['Willkommen zurück', 'Hallo', 'Moin', 'Servus', 'Glück auf'];
	const gruss = gruesse[new Date().getDate() % gruesse.length];
	const statusText = { offen: 'Offen', arbeit: 'In Arbeit', fertig: 'Fertig' };
</script>

<svelte:head><title>Übersicht · Werkbank</title></svelte:head>

<section class="kopf">
	<Avatar user={data.user} size={56} />
	<div>
		<h1 class="seitentitel">{gruss}, {data.user.name}!</h1>
		<p class="auf-dunkel-blass">Was bauen wir heute?</p>
	</div>
</section>

{#if data.anfragen}
	<a class="panel anfrage" href="/a">🔔 {data.anfragen} {data.anfragen === 1 ? 'Person möchte' : 'Personen möchten'} einer Abteilung beitreten. <span>Jetzt ansehen →</span></a>
{/if}

<section class="zahlen">
	<div class="panel zahl"><b>{data.zahlen.offen}</b><span>offene Aufgaben</span></div>
	<div class="panel zahl"><b>{data.zahlen.fertig}</b><span>erledigt</span></div>
	<div class="panel zahl"><b>{data.zahlen.ideen}</b><span>Ideen in Mindmaps</span></div>
	<div class="panel zahl"><b>{data.zahlen.leute}</b><span>im Team</span></div>
</section>

<div class="spalten">
	<section class="panel">
		<h2>⛏️ Deine Aufgaben</h2>
		{#if data.meine.length === 0}
			<p class="blass">Keine offenen Aufgaben. Alles erledigt!</p>
		{:else}
			<ul class="liste punkte">
				{#each data.meine as t (t.id)}
					<li>
						<a href="/a/{t.dep_slug}/aufgaben?aufgabe={t.id}">{t.title}</a>
						<span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span>
						<span class="blass">· {statusText[t.status]}</span>
					</li>
				{/each}
			</ul>
		{/if}
		<a class="knopf klein holz" href="/aufgaben">Alle Aufgaben</a>
	</section>

	<section class="panel">
		<h2>📅 Nächste Termine</h2>
		{#if data.kalender.termine.length === 0}
			<p class="blass">Gerade steht nichts an.</p>
		{:else}
			<ul class="liste punkte">
				{#each data.kalender.termine as t (t.id + t.tag)}
					<li>
						<b>{t.tag < data.kalender.heute ? 'Läuft' : datumNah(t.tag, data.kalender.heute)}{#if t.zeit && t.tag >= data.kalender.heute}, {t.zeit}{/if}</b>
						<a href="/kalender?monat={t.tag.slice(0, 7)}&termin={t.id}&tag={t.tag}">{t.titel}</a>
						{#if t.dep_name}<span class="marke" style="background:{t.dep_color}">{t.dep_emoji} {t.dep_name}</span>{/if}
					</li>
				{/each}
			</ul>
		{/if}
		<a class="knopf klein holz" href="/kalender">Kalender</a>
	</section>

	<section class="panel">
		<h2>🗺️ Zuletzt bearbeitete Karten</h2>
		<ul class="liste punkte">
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

<h2 class="abschnitt">🧱 Abteilungen</h2>
<div class="raster">
	{#each data.departments as d (d.id)}
		<a class="panel abt" href="/a/{d.slug}">
			<Block color={d.color} emoji={d.emoji} size={52} />
			<div>
				<h3>{d.name}</h3>
				<p class="blass">{d.description}</p>
				{#if d.member}<span class="marke gold">Mitglied</span>{/if}
			</div>
		</a>
	{/each}
</div>

<style>
	.kopf { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
	.kopf h1 { margin: 0; }
	.kopf p { margin: .2rem 0 0; }
	.anfrage {
		display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
		margin-bottom: 1.25rem; padding: .8rem 1.2rem;
		text-decoration: none; color: var(--text); font-weight: 600;
		background: var(--gold-hell);
	}
	.anfrage span { color: var(--blau); }
	.zahlen { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 1rem; margin-bottom: 1.25rem; }
	.zahl { padding: .9rem 1.1rem; display: flex; flex-direction: column; gap: .1rem; }
	.zahl b { font-family: var(--schrift-titel); font-weight: 600; font-size: 2.2rem; line-height: 1.1; color: var(--gruen); }
	.zahl span { color: var(--text-blass); font-size: .92rem; }
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 1.25rem; }
	.abschnitt { margin-top: 2.25rem; color: var(--weiss); text-shadow: 2px 2px 0 var(--schwarz); }
	.abt { display: flex; gap: 1rem; text-decoration: none; color: inherit; transition: transform .12s; }
	.abt:hover { transform: translateY(-3px); }
	.abt h3 { margin: 0 0 .2rem; }
	.abt p { margin: 0 0 .4rem; }
	@media (max-width: 720px) {
		.spalten { grid-template-columns: 1fr; }
	}
</style>
