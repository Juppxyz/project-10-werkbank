<script>
	import Avatar from '#lib/components/Avatar.svelte';
	let { data } = $props();
	const titel = (u) => (u.role === 'admin' ? '👑 Gildenmeister' : u.fertig >= 10 ? '⚔️ Veteran' : u.fertig >= 3 ? '🛡️ Knappe' : '🌱 Lehrling');
</script>

<svelte:head><title>Gefährten · Werkbank</title></svelte:head>

<h1 class="banner">Die Gefährten</h1>

<div class="raster">
	{#each data.users as u (u.id)}
		<div class={['pergament person', { 'ich': u.id === data.user.id }]}>
			<Avatar user={u} size={72} />
			<h2>{u.name}</h2>
			<p class="rang">{titel(u)}</p>
			<p class="wappen">{u.wappen ?? ''}</p>
			<p class="blass">🗡️ {u.offen} offen · 🏆 {u.fertig} erledigt</p>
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
	.person { text-align: center; transition: transform .2s; }
	.person:hover { transform: translateY(-4px) rotate(1deg); }
	.person.ich { box-shadow: 0 0 0 3px var(--gold), inset 0 0 30px rgba(140,95,40,.35), 0 8px 18px rgba(0,0,0,.45); }
	h2 { margin: .5rem 0 0; }
	.rang { font-family: var(--schrift-titel); color: var(--siegel); margin: .2rem 0; }
	.wappen { font-size: 1.3rem; margin: .2rem 0; min-height: 1.5em; }
	form { justify-content: center; }
</style>
