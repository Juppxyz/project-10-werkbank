<!-- Zeitangabe wie „vor 5 Min.". Wird erst im Browser berechnet (richtige Zeitzone) und jede halbe Minute aufgefrischt. -->
<script>
	import { onMount } from 'svelte';
	import { wann } from '../chronik.js';
	let { zeit } = $props();
	let jetzt = $state(0);
	onMount(() => {
		jetzt = Date.now();
		const t = setInterval(() => (jetzt = Date.now()), 30_000);
		return () => clearInterval(t);
	});
</script>

<time datetime={new Date(zeit * 1000).toISOString()} title={jetzt ? new Date(zeit * 1000).toLocaleString('de-DE') : ''}>
	{jetzt ? (jetzt, wann(zeit)) : ''}
</time>
