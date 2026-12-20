<!-- Zeigt eine Notiz mit einfacher Formatierung (siehe src/lib/notiz.js). Nie {@html}: alles bleibt Text. -->
<script>
	import { bloecke } from '../notiz.js';
	let { text } = $props();
	const inhalt = $derived(bloecke(text));
</script>

{#snippet zeile(teile)}
	{#each teile as t, i (i)}
		{#if t.typ === 'fett'}<strong>{t.text}</strong>
		{:else if t.typ === 'code'}<code>{t.text}</code>
		{:else if t.typ === 'link'}<a href={t.href} target="_blank" rel="noopener noreferrer nofollow">{t.text}</a>
		{:else if t.typ === 'umbruch'}<br />
		{:else}{t.text}{/if}
	{/each}
{/snippet}

<div class="notiz">
	{#each inhalt as b, i (i)}
		{#if b.typ === 'ueberschrift'}
			{#if b.stufe === 1}<h2>{@render zeile(b.teile)}</h2>
			{:else if b.stufe === 2}<h3>{@render zeile(b.teile)}</h3>
			{:else}<h4>{@render zeile(b.teile)}</h4>{/if}
		{:else if b.typ === 'absatz'}
			<p>{#each b.zeilen as z, j (j)}{#if j}<br />{/if}{@render zeile(z)}{/each}</p>
		{:else if b.typ === 'liste'}
			<ul class={['liste-n', { nummern: b.nummer }]}>
				{#each b.punkte as p, j (j)}
					<li class={['t' + p.tiefe, { haken: p.haken != null, erledigt: p.haken }]}>
						{#if p.haken != null}<span class="kasten" role="img" aria-label={p.haken ? 'erledigt' : 'offen'}>{p.haken ? '✓' : ''}</span>
						{:else if p.nummer}<span class="nr">{p.nummer}.</span>
						{:else}<span class="punkt" aria-hidden="true"></span>{/if}
						<span>{@render zeile(p.teile)}</span>
					</li>
				{/each}
			</ul>
		{:else if b.typ === 'hinweis'}
			<div class="hinweis">{#each b.zeilen as z, j (j)}{#if j}<br />{/if}{@render zeile(z)}{/each}</div>
		{:else if b.typ === 'code'}
			<pre><code>{b.text}</code></pre>
		{:else if b.typ === 'trenner'}
			<hr />
		{/if}
	{/each}
</div>

<style>
	.notiz { line-height: 1.6; overflow-wrap: anywhere; }
	.notiz > :first-child { margin-top: 0; }
	.notiz > :last-child { margin-bottom: 0; }
	h2, h3, h4 { margin: 1.2em 0 .4em; }
	h2 { font-size: 1.4rem; }
	h3 { font-size: 1.15rem; }
	h4 { font-family: var(--schrift-titel); font-weight: 600; font-size: 1rem; }
	p { margin: 0 0 .8em; }
	.liste-n { list-style: none; margin: 0 0 .8em; padding: 0; }
	.liste-n li { display: flex; gap: .55rem; align-items: baseline; padding: .1rem 0; }
	.liste-n .t1 { margin-left: 1.4rem; }
	.liste-n .t2 { margin-left: 2.8rem; }
	.liste-n .t3 { margin-left: 4.2rem; }
	.punkt { width: 7px; height: 7px; background: var(--gruen); box-shadow: 1px 1px 0 var(--gruen-dunkel); flex-shrink: 0; transform: translateY(-.15em); }
	.nr { font-family: var(--schrift-titel); font-weight: 600; color: var(--gruen-dunkel); min-width: 1.4em; }
	.kasten {
		width: 1.05em; height: 1.05em; flex-shrink: 0; align-self: center;
		display: inline-grid; place-items: center; font-size: .85em; font-weight: 700; line-height: 1;
		border: 2px solid var(--rand); border-radius: var(--radius); background: var(--weiss); color: var(--weiss);
	}
	.erledigt .kasten { background: var(--gruen); }
	.erledigt > span:last-child { color: var(--text-blass); text-decoration: line-through; }
	.hinweis {
		margin: 0 0 .8em; padding: .6rem .9rem;
		background: var(--gold-hell); border: 2px solid var(--rand); border-left-width: 6px; border-radius: var(--radius);
	}
	code { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: .9em; background: var(--flaeche-2); border: 1px solid var(--rand-hell); border-radius: var(--radius); padding: 0 .3em; }
	pre { margin: 0 0 .8em; padding: .7rem .9rem; overflow-x: auto; background: var(--grund-2); color: var(--text-hell); border: 2px solid var(--rand); border-radius: var(--radius); }
	pre code { background: none; border: none; padding: 0; color: inherit; }
	hr { border: none; height: 4px; margin: 1.2em 0; background: repeating-linear-gradient(90deg, var(--rand-hell) 0 8px, transparent 8px 12px); }
</style>
