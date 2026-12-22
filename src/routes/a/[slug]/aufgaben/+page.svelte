<script>
	import { page } from '$app/state';
	import Board from '#lib/components/Board.svelte';
	let { data } = $props();
</script>

<div class="panel tafel">
	<Board
		oeffneId={page.url.searchParams.get('aufgabe')}
		tasks={data.tasks}
		users={data.users}
		departments={data.canEdit ? [data.department] : []}
		fixedDepartment={data.department.id}
		canEdit={data.canEdit}
	/>
	<p class="verlauf"><a href="/verlauf?brett={data.department.id}">⏪ Verlauf der Aufgaben</a></p>
</div>

<style>
	.tafel { border-top-left-radius: 0; }
	.verlauf { margin: .8rem 0 0; font-size: .88rem; }
</style>
