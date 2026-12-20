<script>
	import { enhance } from '$app/forms';
	import Wappen from '#lib/components/Wappen.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	let { data } = $props();
	const leuteVon = (id) => data.members.filter((m) => m.department_id === id);
</script>

<svelte:head><title>Abteilungen · Werkbank</title></svelte:head>

<h1 class="banner">Die Abteilungen der Gilde</h1>

<div class="raster">
	{#each data.departments as d (d.id)}
		<div class="pergament abt">
			<a href="/a/{d.slug}" class="oben">
				<Wappen color={d.color} emoji={d.emoji} size={70} />
				<div>
					<h2>{d.name}</h2>
					<p class="blass">{d.description}</p>
				</div>
			</a>
			<div class="reihe leute">
				{#each leuteVon(d.id) as u (u.id)}<Avatar user={u} size={28} />{/each}
			</div>
			{#if !d.is_general}
				<form method="POST" action={d.member ? '?/verlassen' : '?/beitreten'} use:enhance>
					<input type="hidden" name="id" value={d.id} />
					{#if d.member}
						<button class="holz klein">Verlassen</button>
					{:else}
						<button class="gold klein">⚔️ Beitreten</button>
					{/if}
				</form>
			{:else}
				<p class="blass klein">Hier sind alle dabei.</p>
			{/if}
		</div>
	{/each}
</div>

<style>
	.oben { display: flex; gap: 1rem; text-decoration: none; color: inherit; }
	.oben h2 { margin: .2rem 0; }
	.abt { transition: transform .2s; }
	.abt:hover { transform: rotate(-.6deg); }
	.leute { margin: .8rem 0; min-height: 28px; gap: .25rem; }
	.klein { font-size: .9rem; margin: 0; }
</style>
