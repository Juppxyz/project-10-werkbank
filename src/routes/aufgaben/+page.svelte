<script>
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
	<h1 class="banner">Das Aufgabenbrett</h1>
	<span class="reihe filter">
		<a class={['knopf klein', { 'holz': !data.nurMeine }]} href="?meine=1">Nur meine</a>
		<a class={['knopf klein', { 'holz': data.nurMeine }]} href="?">Alle</a>
		<select bind:value={filter}>
			<option value="alle">Alle Abteilungen</option>
			{#each data.departments as d (d.id)}<option value={d.slug}>{d.emoji} {d.name}</option>{/each}
		</select>
	</span>
</div>

<div class="pergament">
	{#if editierbar.length}
		<p class="blass">
			Neue Aufgaben landen in „{ziel?.name}“{data.nurMeine ? ' und gehören dir' : ''}. Abteilung im Dialog ändern.
		</p>
	{/if}
	<Board
		canEdit={filter === 'alle' || editierbar.some((d) => d.slug === filter)}
		tasks={sichtbar}
		users={data.users}
		departments={editierbar}
		standardDepartment={ziel?.id}
		assignToMe={data.nurMeine ? data.user.id : null}
	/>
</div>

<style>
	.oben { justify-content: space-between; }
	.filter { margin-bottom: .8rem; }
</style>
