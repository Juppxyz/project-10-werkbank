<script>
	import { enhance } from '$app/forms';
	import Avatar from '#lib/components/Avatar.svelte';
	import Block from '#lib/components/Block.svelte';
	let { data, form } = $props();
	let kopiert = $state('');
	// Vorgabe für eine neue Abteilung (Farbe als Hex, weil das Farbfeld nur Hex kennt)
	const LEER = { name: '', emoji: '📦', color: '#3c8527', description: '' };
	let neu = $state({ ...LEER });

	async function kopieren(code) {
		await navigator.clipboard.writeText(`${data.origin}/einladung/${code}`);
		kopiert = code;
		setTimeout(() => (kopiert = ''), 2000);
	}
	const frage = (text) => ({ cancel }) => { if (!confirm(text)) cancel(); };

	// Abteilungs-Formulare nach dem Speichern nicht zurücksetzen: die Felder behalten, was drin steht,
	// und neue Werte vom Server kommen trotzdem an. (Zurücksetzen hat früher Felder geleert.)
	const ohneZuruecksetzen = () => ({ update }) => update({ reset: false });
	// Enter in einem Feld heißt Speichern (sonst nimmt der Browser den ersten Knopf im Formular, das ✖ bei einem Mitglied)
	function enterSpeichert(e) {
		if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.isComposing) return;
		e.preventDefault();
		e.currentTarget.requestSubmit(e.currentTarget.querySelector('.speichern'));
	}
	const datum = (s) => new Date(s * 1000).toLocaleDateString('de-DE');
</script>

<svelte:head><title>Admin · Werkbank</title></svelte:head>

<h1 class="seitentitel">⚙️ Admin</h1>
{#if form?.fehler}<p class="fehler">⚠️ {form.fehler}</p>{/if}

<div class="spalten">
	<section class="panel">
		<h2>✉️ Einladungen</h2>
		<p class="blass">Ein Link gilt 7 Tage und für genau eine Person. Schick ihn per Discord-DM.</p>
		<form method="POST" action="?/einladen" use:enhance class="reihe">
			<input name="note" placeholder="Für wen? (optional)" maxlength="80" />
			<button class="gold" disabled={!data.einladungenAn}>Einladung erstellen</button>
		</form>
		{#if !data.einladungenAn}<p class="blass">Einladungen sind gerade ausgeschaltet. Offene Links gelten wieder, sobald sie eingeschaltet sind.</p>{/if}
		<ul class="liste">
			{#each data.invites as i (i.code)}
				<li>
					<b>{i.note || 'ohne Notiz'}</b>
					{#if i.used_at}
						<span class="blass">✅ eingelöst von {i.used_by_name ?? 'jemandem, der nicht mehr da ist'}</span>
					{:else if i.expires_at < data.now}
						<span class="blass">⌛ abgelaufen</span>
					{:else}
						<span class="blass">gültig bis {datum(i.expires_at)}</span>
						<span class="reihe aktionen">
							<button class="holz klein" onclick={() => kopieren(i.code)}>{kopiert === i.code ? '✓ kopiert' : '📋 Link'}</button>
							<form method="POST" action="?/widerrufen" use:enhance>
								<input type="hidden" name="code" value={i.code} />
								<button class="leise" title="Einladung widerrufen" aria-label="Einladung widerrufen">✖</button>
							</form>
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section class="panel">
		<h2>👥 Team</h2>
		<ul class="liste">
			{#each data.users as u (u.id)}
				<li>
					<Avatar user={u} size={28} />
					<b>{u.name}</b>
					<span class="blass">{u.role === 'admin' ? '⚙️ Admin' : 'Mitglied'}</span>
					{#if data.bootstrap.includes(u.discord_id)}
						<span class="blass" title="Steht in ADMIN_DISCORD_IDS">🔒 fest</span>
					{:else if u.id !== data.user.id}
						<span style="flex:1"></span>
						<form method="POST" action="?/rolle" use:enhance>
							<input type="hidden" name="id" value={u.id} />
							<input type="hidden" name="rolle" value={u.role === 'admin' ? 'member' : 'admin'} />
							<button class="holz klein">{u.role === 'admin' ? 'Admin entziehen' : 'Zum Admin'}</button>
						</form>
						{#if data.plattform.includes(u.discord_id)}
							<span class="blass" title="Betreut die Plattform, lässt sich nicht sperren">🔧</span>
						{:else}
						<form method="POST" action="?/entfernen" use:enhance={frage(`${u.name} wirklich sperren? Die Person kommt auch mit neuer Einladung nicht mehr rein. Ihre persönlichen Karten werden zu gemeinsamen Karten.`)}>
							<input type="hidden" name="id" value={u.id} />
							<button class="leise" title="Sperren und entfernen" aria-label="{u.name} sperren und entfernen">🚫</button>
						</form>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	</section>
</div>

{#if data.banned.length}
	<section class="panel abt">
		<h2>🚫 Gesperrt</h2>
		<ul class="liste">
			{#each data.banned as b (b.discord_id)}
				<li>
					<b>{b.name}</b>
					<span class="blass">seit {datum(b.banned_at)}</span>
					<span style="flex:1"></span>
					<form method="POST" action="?/entbannen" use:enhance={frage(`${b.name} entsperren? Danach braucht die Person wieder eine Einladung.`)}>
						<input type="hidden" name="discord_id" value={b.discord_id} />
						<button class="holz klein">Entsperren</button>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<section class="panel abt">
	<h2>🧱 Abteilungen</h2>
	<div class="raster">
		{#each data.departments as d (d.id)}
			<!-- defaultValue: falls das Formular doch einmal zurückgesetzt wird, dann auf den gespeicherten Stand (nicht leer) -->
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<form method="POST" action="?/abteilung" use:enhance={ohneZuruecksetzen} onkeydown={enterSpeichert} class="eintrag">
				<input type="hidden" name="id" value={d.id} />
				<!-- Stand beim Laden: der Server ändert nur Felder, die davon abweichen. So überschreibt ein
				     älteres Fenster nicht, was ein anderer Admin (oder ein anderer Tab) inzwischen geändert hat. -->
				<input type="hidden" name="vorher_emoji" value={d.emoji} />
				<input type="hidden" name="vorher_name" value={d.name} />
				<input type="hidden" name="vorher_color" value={d.color} />
				<input type="hidden" name="vorher_description" value={d.description} />
				<Block color={d.color} emoji={d.emoji} size={44} />
				<div class="felder">
					<div class="reihe">
						<input name="emoji" value={d.emoji} defaultValue={d.emoji} class="emoji" maxlength="8" />
						<input name="name" value={d.name} defaultValue={d.name} maxlength="40" />
						<input type="color" name="color" value={d.color} defaultValue={d.color} />
					</div>
					<input name="description" value={d.description} defaultValue={d.description} maxlength="200" />
					{#if !d.is_general}
						<div class="mitglieder">
							{#each data.mitglieder.filter((m) => m.department_id === d.id) as m (m.id)}
								<span class="mitglied">
									<Avatar user={m} size={20} /> {m.name}
									<button class="leise" formaction="?/mitgliedEntfernen" name="user_id" value={m.id} title="Aus der Abteilung nehmen" aria-label="{m.name} aus der Abteilung nehmen"
										onclick={(e) => { if (!confirm(`${m.name} aus „${d.name}" nehmen?`)) e.preventDefault(); }}>✖</button>
								</span>
							{:else}
								<span class="blass">Noch keine Mitglieder.</span>
							{/each}
						</div>
					{/if}
					<div class="reihe">
						<button class="holz klein speichern">Speichern</button>
						{#if !d.is_general}
							<button class="gefahr klein" formaction="?/abteilungLoeschen"
								onclick={(e) => { if (!confirm(`Abteilung „${d.name}" mit allen Karten, Aufgaben, Notizen und Bildern löschen?`)) e.preventDefault(); }}>🗑️ Löschen</button>
						{/if}
					</div>
				</div>
			</form>
		{/each}

		<form method="POST" action="?/abteilung" use:enhance={() => async ({ update, result }) => { await update(); if (result.type === 'success') neu = { ...LEER }; }} class="eintrag neu">
			<Block color={neu.color} emoji={neu.emoji} size={44} />
			<div class="felder">
				<div class="reihe">
					<input name="emoji" bind:value={neu.emoji} class="emoji" maxlength="8" />
					<input name="name" bind:value={neu.name} placeholder="Neue Abteilung" maxlength="40" required />
					<input type="color" name="color" bind:value={neu.color} />
				</div>
				<input name="description" bind:value={neu.description} placeholder="Worum geht's?" maxlength="200" />
				<button class="gold klein">＋ Anlegen</button>
			</div>
		</form>
	</div>
</section>

<style>
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr)); gap: 1.25rem; }
	.liste li { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
	.liste form { margin: 0; }
	.abt { margin-top: 1.25rem; }
	.abt .raster { grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); }
	.eintrag { display: flex; gap: .8rem; align-items: flex-start; padding: .7rem; border: 2px solid var(--rand); border-radius: var(--radius); background: var(--weiss); box-shadow: var(--schatten-klein); }
	.eintrag.neu { border-style: dashed; }
	.felder { display: grid; gap: .4rem; flex: 1; }
	.felder > button { justify-self: start; }
	.liste .aktionen { margin-left: auto; flex-wrap: nowrap; gap: .3rem; }
	.felder input:not([type=color]) { width: 100%; }
	.felder .reihe { flex-wrap: nowrap; gap: .4rem; }
	.emoji { width: 3.2em !important; text-align: center; }
	.mitglieder { display: flex; flex-wrap: wrap; gap: .3rem; font-size: .85rem; }
	.mitglied { display: inline-flex; align-items: center; gap: .25rem; background: var(--flaeche-2); border: 2px solid var(--rand); border-radius: var(--radius); padding: .05rem .2rem .05rem .3rem; }
</style>
