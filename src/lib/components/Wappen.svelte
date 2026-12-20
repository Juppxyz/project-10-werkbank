<!-- Ein Wappenschild mit Farbe und Emoji, z. B. für Abteilungen -->
<script>
	let { color = '#d4a437', emoji = '🛡️', size = 56, wackeln = true } = $props();
</script>

<span class={['wappen', { wackeln }]} style="--g:{size}px">
	<svg viewBox="0 0 100 120" width={size} height={size * 1.2} aria-hidden="true">
		<path d="M6 6 H94 V52 C94 86 70 104 50 116 C30 104 6 86 6 52 Z" fill="#d4a437" stroke="#7a5a14" stroke-width="5" />
		<path d="M16 15 H84 V52 C84 79 66 94 50 104 C34 94 16 79 16 52 Z" fill={color} />
		<path d="M16 15 H50 V104 C34 94 16 79 16 52 Z" fill="rgba(255,255,255,.18)" />
	</svg>
	<span class="emoji">{emoji}</span>
</span>

<style>
	.wappen { position: relative; display: inline-block; width: var(--g); height: calc(var(--g) * 1.2); flex-shrink: 0; }
	.wappen svg { position: absolute; inset: 0; filter: drop-shadow(0 3px 3px rgba(0,0,0,.35)); }
	.emoji {
		position: absolute; left: 0; right: 0; top: 18%;
		text-align: center; font-size: calc(var(--g) * .45);
	}
	.wackeln:hover { animation: wackeln .5s; }
	@keyframes wackeln { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-6deg) } 75% { transform: rotate(6deg) } }
</style>
