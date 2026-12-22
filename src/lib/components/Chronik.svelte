<!-- Chronik: wer hat wann was an den Mindmaps gemacht. -->
<script>
	import Wann from './Wann.svelte';
	import { chronikSatz, chronikSymbol } from '../chronik.js';

	/** eintraege: Liste aus der Datenbank (neueste zuerst). mitKarte: Kartennamen mit anzeigen (Abteilungsseite). slug: für Links zu Karten. */
	let { eintraege, mitKarte = false, slug = null, leerText = 'Noch nichts passiert.' } = $props();
</script>

<ol class="chronik">
	{#each eintraege as e (e.id)}
		<li>
			<span class="symbol" aria-hidden="true">{chronikSymbol[e.aktion] ?? '•'}</span>
			<span class="satz">
				<b>{e.user_name}</b>{#if e.ki}&nbsp;<span class="ki">🤖 {e.ki}</span>{/if}
				{chronikSatz(e, { mitKarte })}
				{#if mitKarte && slug && e.map_id && e.aktion !== 'karte_geloescht'}
					<a href="/a/{slug}/karte/{e.map_id}" aria-label="Karte öffnen">→</a>
				{/if}
				<br /><small class="blass"><Wann zeit={e.updated_at} /></small>
			</span>
		</li>
	{:else}
		<li class="blass">{leerText}</li>
	{/each}
</ol>

<style>
	.chronik { list-style: none; padding: 0; margin: 0; }
	li {
		display: flex; gap: .5rem; align-items: flex-start;
		padding: .45rem 0; border-bottom: 2px solid var(--rand-hell);
		font-size: .95rem; line-height: 1.3;
		animation: einrollen .3s ease-out;
	}
	.symbol { font-size: 1.1rem; width: 1.5rem; text-align: center; flex-shrink: 0; }
	.satz { overflow-wrap: anywhere; }
	small { font-size: .8rem; }
	.ki { font-size: .8rem; font-weight: 600; background: var(--flaeche); border: 2px solid var(--rand-hell); border-radius: var(--radius); padding: 0 .3em; white-space: nowrap; }
	@keyframes einrollen { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
</style>
