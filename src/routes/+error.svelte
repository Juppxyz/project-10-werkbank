<script>
	import { page } from '$app/state';
</script>

<div class="panel fehlerseite">
	<div class="gross">{page.status === 404 ? '🧭' : page.status === 403 ? '🔒' : '💥'}</div>
	<h1>{page.status === 404 ? 'Diesen Chunk gibt es nicht' : page.status === 403 ? 'Kein Zutritt' : 'Da hat ein Creeper zugeschlagen'}</h1>
	<p>{page.status === 404 ? 'Diese Seite gibt es nicht (mehr).' : page.error?.message}</p>
	<a class="knopf" href="/">Zurück zur Übersicht</a>
</div>

<style>
	.fehlerseite { max-width: 480px; margin: 10vh auto; text-align: center; }
	.gross { font-size: 4rem; animation: schweben 3s ease-in-out infinite; }
</style>
