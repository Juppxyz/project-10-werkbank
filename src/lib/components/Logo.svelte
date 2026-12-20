<!-- Werkbank-Logo: ein Pixel-Werktisch mit Hammer (16×16 Pixel, scharf skaliert) -->
<script>
	let { size = 36 } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
	<rect x="0" y="0" width="16" height="16" fill="#1e1e1f" />
	<!-- Arbeitsplatte mit Raster -->
	<rect x="1" y="1" width="14" height="4" fill="#c69a63" />
	<rect x="1" y="1" width="14" height="1" fill="#dcb47e" />
	<rect x="5" y="1" width="1" height="4" fill="#7a5434" />
	<rect x="10" y="1" width="1" height="4" fill="#7a5434" />
	<rect x="1" y="3" width="14" height="1" fill="#a87b4c" />
	<!-- Bretter -->
	<rect x="1" y="5" width="14" height="10" fill="#9c6b3d" />
	<rect x="1" y="5" width="14" height="1" fill="#5a3d22" />
	<rect x="1" y="9" width="14" height="1" fill="#7a5434" />
	<rect x="1" y="12" width="14" height="1" fill="#7a5434" />
	<rect x="14" y="5" width="1" height="10" fill="#7a5434" />
	<!-- Hammer -->
	<rect x="4" y="6" width="7" height="2" fill="#d0d2d6" />
	<rect x="4" y="7" width="7" height="1" fill="#8c8e93" />
	<rect x="7" y="8" width="2" height="6" fill="#5a3d22" />
	<rect x="7" y="8" width="1" height="6" fill="#7a5434" />
	<!-- Grasrand -->
	<rect x="1" y="14" width="14" height="1" fill="#3c8527" />
</svg>
