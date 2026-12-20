<script>
	import Avatar from '#lib/components/Avatar.svelte';
	let { data } = $props();
	// Stufe nach erledigten Aufgaben, wie bei Werkzeugen: Holz, Stein, Eisen, Gold, Diamant
	const stufe = (u) => (u.fertig >= 20 ? '💎 Diamant' : u.fertig >= 10 ? '🪙 Gold' : u.fertig >= 5 ? '🔩 Eisen' : u.fertig >= 1 ? '🪨 Stein' : '🪵 Holz');
</script>

<svelte:head><title>Team · Werkbank</title></svelte:head>

<h1 class="seitentitel">Team</h1>

<div class="raster">
	{#each data.users as u (u.id)}
		<div class={['panel person', { 'ich': u.id === data.user.id }]}>
			<Avatar user={u} size={72} />
			<h2>{u.name}</h2>
			<p class="rang">
				<span class="marke">{stufe(u)}</span>
				{#if u.role === 'admin'}<span class="marke gold">⚙️ Admin</span>{/if}
				{#if u.wappen}<span class="marke" title="Abteilungen">{u.wappen}</span>{/if}
			</p>
			<p class="blass">📋 {u.offen} offen · ✅ {u.fertig} erledigt</p>
			{#if u.id === data.user.id && !u.avatar_url}
				<form method="POST" action="?/farbe" class="reihe">
					<input type="color" name="farbe" value={u.color} />
					<button class="klein holz">Farbe</button>
				</form>
			{/if}
		</div>
	{/each}
</div>

<style>
	.person { text-align: center; }
	.person.ich { outline: 4px solid var(--gruen-hell); outline-offset: 2px; }
	h2 { margin: .6rem 0 .2rem; }
	.rang { display: flex; gap: .3rem; justify-content: center; flex-wrap: wrap; margin: .3rem 0; }
	.rang .marke { background: var(--flaeche-2); }
	.rang .marke.gold { background: var(--gold-hell); }
	form { justify-content: center; }
</style>
