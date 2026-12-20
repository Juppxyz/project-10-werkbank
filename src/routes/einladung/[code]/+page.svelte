<script>
	import Wappen from '#lib/components/Wappen.svelte';
	let { data } = $props();
</script>

<svelte:head><title>Einladung · Werkbank</title></svelte:head>

<div class="tor">
	<div class="pergament brief">
		{#if data.ok}
			<Wappen color="#a4262c" emoji="✉️" size={80} />
			<h1>Du bist geladen!</h1>
			<p>Die Gilde der Werkbank heißt dich willkommen. Melde dich mit Discord an, um deinen Platz einzunehmen.</p>
			<a class="knopf" href="/auth/discord" data-sveltekit-reload>Mit Discord eintreten</a>
		{:else}
			<Wappen color="#6d5640" emoji="🕸️" size={80} />
			<h1>Verstaubt…</h1>
			<p>Diese Einladung ist abgelaufen oder wurde schon benutzt. Frag nach einer neuen.</p>
		{/if}
	</div>
</div>

<style>
	.tor { min-height: 90vh; display: grid; place-items: center; }
	.brief { max-width: 460px; text-align: center; padding: 2.5rem 2rem; }
</style>
