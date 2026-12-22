<!-- Liste verbundener KIs mit Trennen-Knopf. mitPerson: auch anzeigen, wem sie gehört (Plattform-Seite). -->
<script>
	import { enhance } from '$app/forms';
	import Avatar from './Avatar.svelte';
	import Wann from './Wann.svelte';
	let { liste, mitPerson = false, leerText = 'Noch keine KI verbunden.' } = $props();
	const frage = (text) => ({ cancel }) => { if (!confirm(text)) cancel(); };
</script>

<ul class="liste">
	{#each liste as v (v.id)}
		<li>
			{#if mitPerson}<Avatar user={{ name: v.user_name, avatar_url: v.avatar_url, color: v.color }} size={28} />{/if}
			<span class="text">
				<b>{mitPerson ? `${v.user_name} · ` : ''}🤖 {v.name}</b>
				<span class={['marke', { gold: v.jetzt === 'schreiben' }]}>{{ schreiben: 'lesen + schreiben', lesen: 'nur lesen', aus: 'gerade ausgeschaltet' }[v.jetzt]}</span>
				{#if v.schreiben && v.jetzt === 'lesen'}<small class="blass">Schreiben ist gerade für alle KIs aus</small>{/if}<br />
				<small class="blass">
					{#if v.zuletzt}zuletzt <Wann zeit={v.zuletzt} />{:else}noch nicht benutzt{/if}
					· {v.heute} {v.heute === 1 ? 'Änderung' : 'Änderungen'} in 24 Std.
				</small>
			</span>
			<a class="knopf klein holz" href="/verlauf?person={v.user_id}&ki_id={v.id}">Was hat sie gemacht?</a>
			<form method="POST" action="?/trennen" use:enhance={frage(`${v.name}${mitPerson ? ` von ${v.user_name}` : ''} trennen? Was schon in der Werkbank steht, bleibt.`)}>
				<input type="hidden" name="id" value={v.id} />
				<button class="klein gefahr">Trennen</button>
			</form>
		</li>
	{:else}
		<li class="blass">{leerText}</li>
	{/each}
</ul>

<style>
	li { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
	.text { flex: 1 1 14rem; }
	.marke { margin-left: .3rem; }
	.marke:not(.gold) { background: var(--flaeche-2); }
	form { margin: 0; }
</style>
