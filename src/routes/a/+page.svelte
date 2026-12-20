<script>
	import { enhance } from '$app/forms';
	import Block from '#lib/components/Block.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data, form } = $props();
	const leuteVon = (id) => data.members.filter((m) => m.department_id === id);
	const anfragenVon = (id) => data.requests.filter((r) => r.department_id === id);
	const habeAngefragt = (id) => data.requests.some((r) => r.department_id === id && r.id === data.user.id);
</script>

<svelte:head><title>Abteilungen · Werkbank</title></svelte:head>

<h1 class="seitentitel">Abteilungen</h1>
{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}

<div class="raster">
	{#each data.departments as d (d.id)}
		<div class="panel abt">
			<a href="/a/{d.slug}" class="oben">
				<Block color={d.color} emoji={d.emoji} size={60} />
				<div>
					<h2>{d.name}</h2>
					<p class="blass">{d.description}</p>
				</div>
			</a>
			<div class="reihe leute">
				{#each leuteVon(d.id) as u (u.id)}<Avatar user={u} size={28} />{/each}
			</div>

			{#if d.is_general}
				<p class="blass klein">Hier sind alle dabei.</p>
			{:else if d.member}
				<form method="POST" action="?/verlassen" use:enhance>
					<input type="hidden" name="id" value={d.id} />
					<button class="holz klein">Verlassen</button>
				</form>
			{:else if habeAngefragt(d.id)}
				<form method="POST" action="?/zurueckziehen" use:enhance class="reihe">
					<input type="hidden" name="id" value={d.id} />
					<span class="blass klein">⏳ Angefragt, wartet auf Bestätigung</span>
					<button class="leise">zurückziehen</button>
				</form>
			{:else}
				<form method="POST" action="?/anfragen" use:enhance>
					<input type="hidden" name="id" value={d.id} />
					<button class="gold klein">＋ {data.user.role === 'admin' ? 'Beitreten' : 'Beitritt anfragen'}</button>
				</form>
			{/if}

			{#if data.darfBestaetigen.includes(d.id) && anfragenVon(d.id).length}
				<div class="anfragen">
					<b>🔔 Möchten beitreten:</b>
					{#each anfragenVon(d.id) as r (r.id)}
						<div class="reihe">
							<Avatar user={r} size={24} /> <span>{r.name}</span>
							<span style="flex:1"></span>
							<form method="POST" action="?/bestaetigen" use:enhance>
								<input type="hidden" name="id" value={d.id} />
								<input type="hidden" name="user_id" value={r.id} />
								<button class="gold klein" title="Aufnehmen" aria-label="{r.name} aufnehmen">✓</button>
							</form>
							<form method="POST" action="?/ablehnen" use:enhance>
								<input type="hidden" name="id" value={d.id} />
								<input type="hidden" name="user_id" value={r.id} />
								<button class="leise" title="Ablehnen" aria-label="{r.name} ablehnen">✖</button>
							</form>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/each}
</div>

<style>
	.oben { display: flex; gap: 1rem; text-decoration: none; color: inherit; }
	/* nur der Block hebt sich, weil der Kopf ein Link ist */
	.oben :global(.block) { transition: transform .12s; }
	.oben:hover :global(.block) { transform: translateY(-3px); }
	.oben h2 { margin: .2rem 0; }
	.abt { display: flex; flex-direction: column; }
	.abt > .leute { margin-top: auto; padding-top: .8rem; }
	/* Abteilung ohne Mitglieder: keine leere Zeile */
	.abt > .leute:empty { display: none; }
	.abt > .leute:empty + * { margin-top: auto; }
	.leute { margin: .8rem 0; min-height: 28px; gap: .25rem; }
	.klein { font-size: .9rem; margin: 0; }
	form { margin: 0; }
	.anfragen { margin-top: .8rem; padding: .6rem .7rem; border: 2px solid var(--rand); border-radius: var(--radius); background: var(--gold-hell); }
	.anfragen .reihe { margin-top: .4rem; gap: .4rem; }
</style>
