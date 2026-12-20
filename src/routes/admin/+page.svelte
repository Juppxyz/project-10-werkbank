<script>
	import { enhance } from '$app/forms';
	import Avatar from '#lib/components/Avatar.svelte';
	import Wappen from '#lib/components/Wappen.svelte';
	let { data, form } = $props();
	let kopiert = $state('');
	let neu = $state({ name: '', emoji: '🐉', color: '#7ec8e3', description: '' });

	async function kopieren(code) {
		await navigator.clipboard.writeText(`${data.origin}/einladung/${code}`);
		kopiert = code;
		setTimeout(() => (kopiert = ''), 2000);
	}
	const frage = (text) => ({ cancel }) => { if (!confirm(text)) cancel(); };
	const datum = (s) => new Date(s * 1000).toLocaleDateString('de-DE');
</script>

<svelte:head><title>Admin · Werkbank</title></svelte:head>

<h1 class="banner">👑 Thronsaal</h1>
{#if form?.fehler}<p class="pergament fehler">⚠️ {form.fehler}</p>{/if}

<div class="spalten">
	<section class="pergament">
		<h2>✉️ Einladungen</h2>
		<p class="blass">Ein Link gilt 7 Tage und für genau eine Person. Schick ihn per Discord-DM.</p>
		<form method="POST" action="?/einladen" use:enhance class="reihe">
			<input name="note" placeholder="Für wen? (optional)" maxlength="80" />
			<button class="gold">Einladung siegeln</button>
		</form>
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
						<button class="holz klein" onclick={() => kopieren(i.code)}>{kopiert === i.code ? '✓ kopiert' : '📋 Link'}</button>
						<form method="POST" action="?/widerrufen" use:enhance>
							<input type="hidden" name="code" value={i.code} />
							<button class="leise">✖</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section class="pergament">
		<h2>👥 Gefährten</h2>
		<ul class="liste">
			{#each data.users as u (u.id)}
				<li>
					<Avatar user={u} size={28} />
					<b>{u.name}</b>
					<span class="blass">{u.role === 'admin' ? '👑 Admin' : 'Mitglied'}</span>
					{#if data.bootstrap.includes(u.discord_id)}
						<span class="blass" title="Steht in ADMIN_DISCORD_IDS">🔒 fest</span>
					{:else if u.id !== data.user.id}
						<span style="flex:1"></span>
						<form method="POST" action="?/rolle" use:enhance>
							<input type="hidden" name="id" value={u.id} />
							<input type="hidden" name="rolle" value={u.role === 'admin' ? 'member' : 'admin'} />
							<button class="holz klein">{u.role === 'admin' ? 'Krone abnehmen' : 'Zum Admin'}</button>
						</form>
						<form method="POST" action="?/entfernen" use:enhance={frage(`${u.name} wirklich verbannen? Die Person kommt auch mit neuer Einladung nicht mehr rein. Ihre persönlichen Karten werden zu gemeinsamen Karten.`)}>
							<input type="hidden" name="id" value={u.id} />
							<button class="leise" title="Entfernen">🚪</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
</div>

{#if data.banned.length}
	<section class="pergament abt">
		<h2>⛓️ Verbannte</h2>
		<ul class="liste">
			{#each data.banned as b (b.discord_id)}
				<li>
					<b>{b.name}</b>
					<span class="blass">seit {datum(b.banned_at)}</span>
					<span style="flex:1"></span>
					<form method="POST" action="?/entbannen" use:enhance={frage(`${b.name} begnadigen? Danach braucht die Person wieder eine Einladung.`)}>
						<input type="hidden" name="discord_id" value={b.discord_id} />
						<button class="holz klein">Begnadigen</button>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<section class="pergament abt">
	<h2>🛡️ Abteilungen</h2>
	<div class="raster">
		{#each data.departments as d (d.id)}
			<form method="POST" action="?/abteilung" use:enhance class="eintrag">
				<input type="hidden" name="id" value={d.id} />
				<Wappen color={d.color} emoji={d.emoji} size={44} />
				<div class="felder">
					<div class="reihe">
						<input name="emoji" value={d.emoji} class="emoji" maxlength="8" />
						<input name="name" value={d.name} maxlength="40" />
						<input type="color" name="color" value={d.color} />
					</div>
					<input name="description" value={d.description} maxlength="200" />
					{#if !d.is_general}
						<div class="mitglieder">
							{#each data.mitglieder.filter((m) => m.department_id === d.id) as m (m.id)}
								<span class="mitglied">
									<Avatar user={m} size={20} /> {m.name}
									<button class="leise" formaction="?/mitgliedEntfernen" name="user_id" value={m.id} title="Aus der Abteilung nehmen"
										onclick={(e) => { if (!confirm(`${m.name} aus „${d.name}" nehmen?`)) e.preventDefault(); }}>✖</button>
								</span>
							{:else}
								<span class="blass">Noch keine Mitglieder.</span>
							{/each}
						</div>
					{/if}
					<div class="reihe">
						<button class="holz klein">Speichern</button>
						{#if !d.is_general}
							<button class="leise" formaction="?/abteilungLoeschen"
								onclick={(e) => { if (!confirm(`Abteilung „${d.name}" mit allen Karten und Aufgaben löschen?`)) e.preventDefault(); }}>🔥 Löschen</button>
						{/if}
					</div>
				</div>
			</form>
		{/each}

		<form method="POST" action="?/abteilung" use:enhance={() => async ({ update }) => { await update(); neu = { name: '', emoji: '🐉', color: '#7ec8e3', description: '' }; }} class="eintrag neu">
			<Wappen color={neu.color} emoji={neu.emoji} size={44} />
			<div class="felder">
				<div class="reihe">
					<input name="emoji" bind:value={neu.emoji} class="emoji" maxlength="8" />
					<input name="name" bind:value={neu.name} placeholder="Neue Abteilung" maxlength="40" required />
					<input type="color" name="color" bind:value={neu.color} />
				</div>
				<input name="description" bind:value={neu.description} placeholder="Worum geht's?" maxlength="200" />
				<button class="gold klein">✨ Gründen</button>
			</div>
		</form>
	</div>
</section>

<style>
	.spalten { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 1.25rem; }
	.liste { list-style: none; padding: 0; }
	.liste li { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; padding: .45rem 0; border-bottom: 1px dashed var(--pergament-rand); }
	.liste form { margin: 0; }
	.abt { margin-top: 1.25rem; }
	.eintrag { display: flex; gap: .8rem; align-items: flex-start; padding: .6rem; border: 2px solid var(--pergament-rand); border-radius: 10px; background: rgba(255,255,255,.3); }
	.eintrag.neu { border-style: dashed; }
	.felder { display: grid; gap: .4rem; flex: 1; }
	.felder input:not([type=color]) { width: 100%; }
	.felder .reihe { flex-wrap: nowrap; gap: .4rem; }
	.emoji { width: 3.2em !important; text-align: center; }
	.mitglieder { display: flex; flex-wrap: wrap; gap: .3rem; font-size: .85rem; }
	.mitglied { display: inline-flex; align-items: center; gap: .25rem; background: rgba(255,255,255,.5); border: 1px solid var(--pergament-rand); border-radius: 999px; padding: .05rem .2rem .05rem .3rem; }
	input[type=color] { width: 42px; height: 36px; padding: 2px; }
	.fehler { color: var(--siegel); padding: .6rem 1rem; }
</style>
