<script>
	import Block from '#lib/components/Block.svelte';
	let { data } = $props();
</script>

<svelte:head><title>Einladung · Werkbank</title></svelte:head>

<div class="tor">
	<div class="panel brief">
		{#if data.ok}
			<Block color="var(--gruen)" emoji="✉️" size={72} />
			<h1>Du bist eingeladen!</h1>
			<p>Willkommen in der Werkbank. Melde dich mit Discord an, dann bist du dabei.</p>
			<a class="knopf" href="/auth/discord" data-sveltekit-reload>Mit Discord anmelden</a>
		{:else if data.pause}
			<Block color="var(--stein-dunkel)" emoji="⏸️" size={72} />
			<h1>Gerade Pause</h1>
			<p>Im Moment kommt niemand Neues dazu. Heb den Link auf und versuch es später noch einmal.</p>
		{:else}
			<Block color="var(--stein-dunkel)" emoji="🕸️" size={72} />
			<h1>Abgelaufen</h1>
			<p>Diese Einladung ist abgelaufen oder wurde schon benutzt. Frag nach einer neuen.</p>
		{/if}
	</div>
</div>

<style>
	.tor { min-height: 90vh; display: grid; place-items: center; }
	.brief { max-width: 460px; text-align: center; padding: 2.5rem 2rem; }
</style>
