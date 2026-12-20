// Mod-Liste: Status und Link-Helfer (Browser und Server).

/** Status einer Mod. Reihenfolge = Reihenfolge der Filter. */
export const MOD_STATUS = [
	{ id: 'geplant', name: 'Geplant', icon: '📋' },
	{ id: 'test', name: 'Im Test', icon: '🧪' },
	{ id: 'drin', name: 'Drin', icon: '✅' },
	{ id: 'raus', name: 'Raus', icon: '❌' }
];
export const statusVon = (id) => MOD_STATUS.find((s) => s.id === id) ?? MOD_STATUS[0];

/**
 * Nur echte Web-Adressen (http/https) zulassen, sonst leer.
 * Wichtig für die Sicherheit: so landet nie ein „javascript:“-Link in der Liste.
 */
export function sichererLink(wert) {
	const s = String(wert ?? '').trim();
	if (!s) return '';
	try {
		const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s);
		if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
		if (u.username || u.password || !u.hostname.includes('.')) return '';
		const href = u.href;
		return href.length <= 300 ? href : '';
	} catch {
		return '';
	}
}

/** Kurzer Name für einen Link: „Modrinth“, „CurseForge“, „GitHub“ oder die Domain. */
export function linkName(href) {
	try {
		const host = new URL(href).hostname.replace(/^www\./, '');
		if (host === 'modrinth.com') return 'Modrinth';
		if (host === 'curseforge.com' || host.endsWith('.curseforge.com')) return 'CurseForge';
		if (host === 'github.com') return 'GitHub';
		if (host === 'gitlab.com') return 'GitLab';
		return host;
	} catch {
		return 'Link';
	}
}

/** Bei GitHub-Repos „besitzer/repo“ anzeigen, sonst den kurzen Link-Namen. */
export function repoName(href) {
	try {
		const u = new URL(href);
		const teile = u.pathname.split('/').filter(Boolean);
		if (/^(www\.)?(github|gitlab)\.com$/.test(u.hostname) && teile.length >= 2) return `${teile[0]}/${teile[1]}`;
	} catch {
		/* kein gültiger Link */
	}
	return linkName(href);
}
