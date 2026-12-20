<script>
	import { page } from '$app/state';
	import Board from '#lib/components/Board.svelte';
	let { data } = $props();
	let filter = $state('alle');
	// Anlegen/Bearbeiten nur in Abteilungen, in denen man Mitglied ist (Allgemein: alle; Admin: alle)
	const editierbar = $derived(data.departments.filter((d) => d.member || d.is_general || data.user.role === 'admin'));
	// Neue Aufgaben in die gefilterte Abteilung, falls man dort darf, sonst in die erste erlaubte
	const ziel = $derived(editierbar.find((d) => d.slug === filter) ?? editierbar[0]);
	const sichtbar = $derived(filter === 'alle' ? data.tasks : data.tasks.filter((t) => t.dep_slug === filter));
</script>

<svelte:head><title>Aufgaben · Werkbank</title></svelte:head>

<div class="reihe oben">
	<h1 class="seitentitel">Aufgaben</h1>
	<span class="reihe filter">
		<nav class="umschalter" aria-label="Welche Aufgaben">
			<a href="?meine=1" aria-current={data.nurMeine ? 'page' : undefined}>Nur meine</a>
			<a href="?" aria-current={data.nurMeine ? undefined : 'page'}>Alle</a>
		</nav>
		<select bind:value={filter}>
			<option value="alle">Alle Abteilungen</option>
			{#each data.departments as d (d.id)}<option value={d.slug}>{d.emoji} {d.name}</option>{/each}
		</select>
	</span>
</div>

<div class="panel">
	{#if editierbar.length}
		<p class="blass">
			Neue Aufgaben landen in „{ziel?.name}“{data.nurMeine ? ' und gehören dir' : ''}. Abteilung im Dialog ändern.
		</p>
	{/if}
	<Board
		oeffneId={page.url.searchParams.get('aufgabe')}
		canEdit={filter === 'alle' || editierbar.some((d) => d.slug === filter)}
		tasks={sichtbar}
		users={data.users}
		departments={editierbar}
		standardDepartment={ziel?.id}
		assignToMe={data.nurMeine ? data.user.id : null}
	/>
</div>

<style>
	.oben { justify-content: space-between; align-items: flex-start; }
	.filter { margin-bottom: 1rem; }
	.filter select { padding: .45em .6em; }
</style>
