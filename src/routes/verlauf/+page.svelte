<script>
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import Wann from '#lib/components/Wann.svelte';
	let { data } = $props();

	// ---------- Filter (stehen in der Adresse, damit man sie weitergeben kann) ----------
	let unterwegs; // das letzte Neuladen, siehe allesZuruecknehmen()
	function filtern(neu) {
		const u = new URL(page.url);
		u.searchParams.delete('vor');
		for (const [k, v] of Object.entries(neu)) {
			if (v == null || v === '') u.searchParams.delete(k);
			else u.searchParams.set(k, v);
		}
		unterwegs = goto(u, { keepFocus: true, noScroll: true });
	}
	const zeitraeume = [['', 'egal wann'], [3600, 'letzte Stunde'], [24 * 3600, 'letzte 24 Stunden'], [7 * 24 * 3600, 'letzte 7 Tage'], ['genau', 'Zeitraum wählen …']];
	function zeitWaehlen(e) {
		const wert = e.currentTarget.value;
		if (wert === 'genau') filtern({ zeit: null, seit: data.a.seit ?? Math.floor(Date.now() / 1000) - 24 * 3600 });
		else filtern({ zeit: wert, seit: null, bis: null });
	}
	// Datumsfelder rechnen in der Zeit des Browsers
	const alsFeld = (s) => (s == null ? '' : new Date(s * 1000 - new Date(s * 1000).getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
	/** Den Wert aus der Adresse ins Feld schreiben, aber nie, während dort jemand tippt. */
	const zeigen = (s) => (feld) => { if (feld !== document.activeElement) feld.value = alsFeld(s); };
	/** Erst anwenden, wenn man das Feld verlässt oder Enter drückt: beim Tippen entstehen lauter halbe Daten. */
	function zeitAnwenden(feld, name) {
		if (feld.value === alsFeld(data.a[name]) || feld.validity.badInput) return;
		const s = Math.floor(new Date(feld.value).getTime() / 1000);
		if (feld.value && !(s > 946_684_800)) feld.value = alsFeld(data.a[name]); // vor 2000: vertippt
		else filtern({ zeit: null, seit: data.a.seit, bis: data.a.bis, [name]: feld.value ? s + (name === 'bis' ? 59 : 0) : null });
	}

	// ---------- Texte ----------
	const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
	function was(e) {
		const teile = [];
		if (e.karteNeu) teile.push(e.zurueck ? 'Karte wieder da' : 'Karte angelegt');
		if (e.karteWeg) teile.push(e.zurueck ? 'Karte wieder weg' : 'Karte gelöscht');
		if (e.neu) teile.push(`${e.neu} ${e.zurueck ? 'wieder da' : 'neu'}`);
		if (e.geaendert) teile.push(`${e.geaendert} ${e.zurueck ? 'wieder wie vorher' : 'geändert'}`);
		if (e.geloescht) teile.push(`${e.geloescht} ${e.zurueck ? 'wieder weg' : 'gelöscht'}`);
		if (e.verschoben) teile.push(`${e.verschoben} verschoben`);
		return teile.join(', ') || 'Kleinigkeiten geändert';
	}
	const art = (e) => (e.map_id != null ? '' : 'Aufgaben: ');

	// ---------- Zurücknehmen ----------
	let dialog = $state();
	let probe = $state(null); // { titel, wieder, auswahl, ergebnis }
	let fehler = $state('');
	let rueckweg = $state(null); // { wieder, auswahl }: was gerade geschehen ist und wie man es wieder aufhebt. wieder = es war ein Wiederherstellen
	const doch = $derived(rueckweg?.wieder ? 'Doch wieder zurücknehmen' : 'Doch wieder herstellen');
	let laeuft = $state(false);

	async function anfragen(auswahl, probe) {
		const r = await fetch('/api/verlauf', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ auswahl, probe }) }).catch(() => null);
		if (!r) throw new Error('Keine Verbindung zum Server.');
		if (r.status === 401) throw new Error('Du bist abgemeldet. Lade die Seite neu und melde dich wieder an.');
		if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? 'Das hat nicht geklappt.');
		return r.json();
	}
	async function vorschau(titel, auswahl, wieder = false) {
		if (laeuft) return;
		fehler = '';
		laeuft = true;
		try {
			const ergebnis = await anfragen(auswahl, true);
			probe = { titel, wieder, auswahl: { ...auswahl, von_id: ergebnis.von_id, bis_id: ergebnis.bis_id }, ergebnis };
			await tick();
			dialog.showModal();
		} catch (e) {
			fehler = e.message;
		}
		laeuft = false;
	}
	/** Wer ein Datum ändert und direkt auf den Knopf tippt, meint das neue Datum: erst fertig laden, dann fragen. */
	async function allesZuruecknehmen() {
		await unterwegs;
		vorschau('Alles aus diesem Filter zurücknehmen?', data.a);
	}
	async function ausfuehren() {
		laeuft = true;
		fehler = '';
		try {
			const { neu } = await anfragen(probe.auswahl, false);
			dialog.close();
			rueckweg = { wieder: probe.wieder, auswahl: { person: data.user.id, von_id: neu.von_id, bis_id: neu.bis_id, zurueck: 1 } };
			const u = new URL(page.url);
			u.searchParams.delete('vor');
			if (u.href !== page.url.href) await goto(u);
			else await invalidateAll();
		} catch (e) {
			fehler = e.message;
		}
		laeuft = false;
	}
	/** Aus den Zahlen der Vorschau Sätze machen. */
	const folgen = $derived.by(() => {
		if (!probe) return { tut: [], bleibt: [], weg: 0 };
		const { ideen, aufgaben, karten, bleibt } = probe.ergebnis;
		const tut = [];
		const satz = (z, eins, viele) => {
			if (z.weg) tut.push(`${zahl(z.weg, eins, viele)} ${z.weg === 1 ? 'verschwindet' : 'verschwinden'} wieder`);
			if (z.geaendert) tut.push(`${zahl(z.geaendert, eins, viele)} ${z.geaendert === 1 ? 'bekommt' : 'bekommen'} den alten Stand zurück`);
			if (z.zurueck) tut.push(`${zahl(z.zurueck, eins, viele)} ${z.zurueck === 1 ? 'kommt' : 'kommen'} zurück`);
		};
		satz(karten, 'Karte', 'Karten');
		satz(ideen, 'Idee', 'Ideen');
		satz(aufgaben, 'Aufgabe', 'Aufgaben');
		const b = [];
		if (bleibt.andere) b.push(`${bleibt.andere}×, weil danach noch daran gearbeitet wurde`);
		if (bleibt.rechte) b.push(`${bleibt.rechte}×, weil du es dort nicht darfst`);
		if (bleibt.passtNicht) b.push(`${bleibt.passtNicht}×, weil es an der alten Stelle nicht mehr passt`);
		if (bleibt.platz) b.push(`${bleibt.platz}×, weil die Karte voll ist`);
		return { tut, bleibt: b, weg: ideen.weg + aufgaben.weg + karten.weg };
	});
	const gefiltert = $derived(Object.entries(data.a).some(([k, v]) => v != null && k !== 'zurueck'));
</script>

<svelte:head><title>Verlauf · Werkbank</title></svelte:head>

<h1 class="seitentitel">⏪ Verlauf</h1>

<div class="panel">
	<p class="blass">Mindmaps und Aufgaben der letzten {data.tage} Tage. Du kannst einzelne Änderungen zurücknehmen, die Arbeit der anderen bleibt dabei stehen.</p>

	<div class="reihe filter">
		<select aria-label="Person" value={data.a.person ?? ''} onchange={(e) => filtern({ person: e.currentTarget.value, ki_id: null })}>
			<option value="">alle Leute</option>
			{#each data.personen as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
		</select>
		<select aria-label="Womit" value={data.a.ki ?? ''} onchange={(e) => filtern({ ki: e.currentTarget.value, ki_id: null })}>
			<option value="">egal womit</option>
			<option value="nur">🤖 nur über KI</option>
			<option value="ohne">nur von Hand</option>
			{#if data.a.ki === 'eine'}<option value="eine">🤖 eine bestimmte KI</option>{/if}
		</select>
		<select aria-label="Zeitraum" value={String(data.zeit)} onchange={zeitWaehlen}>
			{#each zeitraeume as [wert, name] (wert)}<option value={String(wert)}>{name}</option>{/each}
		</select>
		{#if data.karte || data.a.karte}
			<button class="holz klein nur" onclick={() => filtern({ karte: null })} title="Alle Karten zeigen">🗺️ <span>{data.karte?.title ?? 'gelöschte Karte'}</span> ✖</button>
		{/if}
		{#if data.brett || data.a.brett}
			<button class="holz klein nur" onclick={() => filtern({ brett: null })} title="Alles zeigen">⛏️ <span>Aufgaben {data.brett?.name ?? ''}</span> ✖</button>
		{/if}
	</div>
	{#if data.zeit === 'genau'}
		<div class="reihe filter">
			{#each [['von', 'seit'], ['bis', 'bis']] as [titel, name] (name)}
				<label>{titel} <input type="datetime-local" {@attach zeigen(data.a[name])} onblur={(e) => zeitAnwenden(e.currentTarget, name)} onkeydown={(e) => e.key === 'Enter' && zeitAnwenden(e.currentTarget, name)} /></label>
			{/each}
		</div>
	{/if}

	{#if fehler && !dialog?.open}<p class="fehler" role="alert">⚠️ {fehler}</p>{/if}
	{#if rueckweg}
		<p class="gut" role="status">✓ {rueckweg.wieder ? 'Wiederhergestellt' : 'Zurückgenommen'}. {#if rueckweg.auswahl.von_id}<button class="leise klein" onclick={() => vorschau(doch + '?', rueckweg.auswahl, !rueckweg.wieder)}>{doch} …</button>{/if}</p>
	{/if}

	{#if data.darfAlles && data.eintraege.length > 1 && !data.vor}
		<p><button class="holz klein" onclick={allesZuruecknehmen}>⏪ Alles aus diesem Filter zurücknehmen …</button></p>
	{/if}

	<ol class="liste">
		{#each data.eintraege as e (e.bis + '-' + e.von)}
			<li>
				<div class="text">
					<b>{e.user_name ?? 'Unbekannt'}</b>{#if e.ki}&nbsp;<span class="marke ki">🤖 {e.ki}</span>{/if}
					{#if e.zurueck}<span class="blass">hat zurückgenommen</span>{/if}
					<br />
					{#if e.map_id != null}
						🗺️ {#if e.ort.weg}<span class="blass">{e.ort.title}</span>{:else}<a href="/a/{e.ort.slug}/karte/{e.map_id}">{e.ort.title}</a>{/if}
					{:else}
						⛏️ {#if e.ort.weg}<span class="blass">{e.ort.dep_name}</span>{:else}<a href="/a/{e.ort.slug}/aufgaben">{e.ort.dep_name}</a>{/if}
					{/if}
					· {art(e)}{was(e)}
					{#if e.namen.length}<br /><small class="blass">{e.namen.map((n) => `„${n.length > 40 ? n.slice(0, 40) + '…' : n}“`).join(', ')}{e.neu + e.geaendert + e.geloescht > e.namen.length ? ' …' : ''}</small>{/if}
					<br /><small class="blass"><Wann zeit={e.zeitBis} /></small>
				</div>
				<div class="knoepfe">
					{#if e.darf}
						<button class="holz klein" onclick={() => vorschau('Diese Änderungen zurücknehmen?', e.auswahl)}>⏪ Zurücknehmen</button>
					{/if}
					{#if e.davor && data.a.karte}
						<button class="leise klein" title="Setzt die ganze Karte zurück, auch was andere danach gemacht haben" onclick={() => vorschau('Karte auf den Stand davor setzen?', e.davor)}>Karte wie davor</button>
					{/if}
				</div>
			</li>
		{:else}
			<li class="blass">{gefiltert ? 'Dazu gibt es nichts.' : 'Noch nichts passiert.'}</li>
		{/each}
	</ol>
	{#if data.weiter || data.vor}
		<div class="reihe">
			{#if data.vor}<button class="holz klein" onclick={() => filtern({})}>« Neueste</button>{/if}
			{#if data.weiter}<button class="holz klein" onclick={() => { const u = new URL(page.url); u.searchParams.set('vor', data.weiter); goto(u); }}>Ältere »</button>{/if}
		</div>
	{/if}
</div>

<dialog bind:this={dialog} class="panel" onclose={() => { probe = null; fehler = ''; }}>
	{#if probe}
		<h2>⏪ {probe.titel}</h2>
		{#if probe.ergebnis.leute.length}<p>Änderungen von <b>{probe.ergebnis.leute.slice(0, 6).join(', ')}{probe.ergebnis.leute.length > 6 ? ' und anderen' : ''}</b>.</p>{/if}
		{#if folgen.tut.length}
			<ul class="liste punkte">{#each folgen.tut as t (t)}<li>{t}</li>{/each}</ul>
		{:else}
			<p>Hier gibt es nichts mehr zu tun.</p>
		{/if}
		{#if probe.ergebnis.namen.weg.length}<p class="blass klein">Weg: {probe.ergebnis.namen.weg.map((n) => `„${n.slice(0, 40)}“`).join(', ')}{folgen.weg > probe.ergebnis.namen.weg.length ? ' …' : ''}</p>{/if}
		{#if folgen.bleibt.length}<p class="blass klein">Bleibt stehen: {folgen.bleibt.join('; ')}.</p>{/if}
		{#if fehler}<p class="fehler" role="alert">⚠️ {fehler}</p>{/if}
		<div class="reihe unten">
			<button type="button" class="holz" onclick={() => dialog.close()}>Abbrechen</button>
			{#if folgen.tut.length}<button type="button" disabled={laeuft} onclick={ausfuehren}>{probe.wieder ? 'Wiederherstellen' : 'Zurücknehmen'}</button>{/if}
		</div>
	{/if}
</dialog>

<style>
	.filter { margin-bottom: .8rem; gap: .5rem; }
	.filter select { max-width: 100%; }
	.filter label { font-weight: 600; font-size: .9rem; }
	.nur { display: inline-flex; gap: .4em; max-width: 100%; }
	.nur span { overflow: hidden; text-overflow: ellipsis; }
	.liste { margin-top: .5rem; }
	ol.liste > li { display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; }
	.text { flex: 1 1 18rem; min-width: 0; overflow-wrap: anywhere; }
	.ki { background: var(--flaeche-2); border-color: var(--rand-hell); }
	.knoepfe { display: flex; flex-direction: column; align-items: flex-end; gap: .2rem; }
	.gut { background: var(--gruen-blass); border: 2px solid var(--gruen); border-radius: var(--radius); padding: .5rem .8rem; font-weight: 600; }
	.klein { font-size: .88rem; }
	dialog { position: fixed; width: min(520px, 94vw); }
	dialog::backdrop { background: var(--abdunkeln); backdrop-filter: blur(2px); }
	.unten { justify-content: flex-end; margin-top: 1rem; }
</style>
