<!-- Ein Block mit Farbe und Emoji (wie ein Item im Inventar), z. B. für Abteilungen -->
<script>
	let { color = 'var(--gruen)', emoji = '🧱', size = 56 } = $props();
</script>

<span class="block" style="--farbe:{color}; --g:{size}px" aria-hidden="true">
	<span class="emoji">{emoji}</span>
</span>

<style>
	.block {
		position: relative;
		display: inline-grid; place-items: center;
		width: var(--g); height: var(--g); flex-shrink: 0;
		background-color: var(--farbe);
		/* leise Pixel-Struktur und Fase: hell oben links, dunkel unten rechts */
		background-image:
			conic-gradient(rgba(0, 0, 0, .07) 25%, transparent 0 50%, rgba(0, 0, 0, .07) 0 75%, transparent 0);
		background-size: calc(var(--g) / 4) calc(var(--g) / 4);
		border: 2px solid var(--rand);
		border-radius: var(--radius);
		box-shadow:
			inset calc(var(--g) / 14) calc(var(--g) / 14) 0 rgba(255, 255, 255, .35),
			inset calc(var(--g) / -14) calc(var(--g) / -14) 0 rgba(0, 0, 0, .25),
			var(--schatten-klein);
	}
	.emoji { font-size: calc(var(--g) * .5); line-height: 1; filter: drop-shadow(1px 1px 0 rgba(0, 0, 0, .35)); }
</style>
