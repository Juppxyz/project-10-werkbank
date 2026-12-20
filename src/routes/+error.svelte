<script>
	import { page } from '$app/state';
</script>

<div class="pergament fehlerseite">
	<div class="gross">{page.status === 404 ? '🗺️' : page.status === 403 ? '🛡️' : '🐉'}</div>
	<h1>{page.status === 404 ? 'Hier ist nur Nebel' : page.status === 403 ? 'Kein Zutritt' : 'Ein Drache hat das gefressen'}</h1>
	<p>{page.error?.message}</p>
	<a class="knopf" href="/">Zurück zur Übersicht</a>
</div>

<style>
	.fehlerseite { max-width: 480px; margin: 10vh auto; text-align: center; }
	.gross { font-size: 4rem; animation: schweben 3s ease-in-out infinite; }
</style>
