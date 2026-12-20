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
</div>

<style>.tafel { border-top-left-radius: 0; }</style>
