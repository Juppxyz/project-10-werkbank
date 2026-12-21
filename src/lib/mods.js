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

// ---------- Kategorien (eigene Tags wie „RPG“, „Technik“, „Quality of Life“) ----------

export const MAX_KATEGORIEN_PRO_MOD = 8;
export const MAX_KATEGORIE_LAENGE = 30;

// Unsichtbare „Buchstaben“ (Hangul-Füllzeichen), mit denen man leere Namen bauen kann
const UNSICHTBAR = /[\u115F\u1160\u3164\uFFA0]/gu;

/**
 * Vergleichs-Schlüssel gegen Doppelte: Groß/klein, Leerzeichen, Bindestriche und Satzzeichen zählen nicht,
 * und ß = ss, ä = ae, ö = oe, ü = ue. „Quality of Life“, „quality-of-life“ und „QualityOfLife“ sind also
 * dieselbe Kategorie, ebenso „Bäume“ und „Baeume“.
 * Achtung: Der Schlüssel steht in der Datenbank (mod_tags.schluessel). Wer diese Regel später ändert,
 * braucht eine Migration, die alle Schlüssel neu berechnet und Doppelte zusammenlegt.
 */
export function kategorieSchluessel(name) {
	return String(name ?? '')
		.normalize('NFKC')
		.toLocaleLowerCase('de-DE')
		.replace(/ß/g, 'ss')
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(UNSICHTBAR, '')
		.replace(/[^\p{L}\p{N}]/gu, '');
}

/** Namen säubern (Leerzeichen zusammenziehen, kürzen). Leer, wenn kein Buchstabe und keine Zahl drin ist. */
export function kategorieName(wert) {
	const s = String(wert ?? '')
		.normalize('NFC')
		.replace(/[\p{Cc}\p{Cf}]/gu, '')
		.replace(UNSICHTBAR, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_KATEGORIE_LAENGE)
		.trim();
	return kategorieSchluessel(s) ? s : '';
}

/** Anfangsbuchstaben der Wörter: „Quality of Life“ und „QualityOfLife“ → „qol“. */
function kuerzel(name) {
	return String(name ?? '')
		.normalize('NFKC')
		.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
		.toLocaleLowerCase('de-DE')
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean)
		.map((w) => [...w][0])
		.join('');
}

/** Tippfehler zwischen a und b zählen (fehlt, zu viel, falsch, zwei vertauscht); über max zählt als „zu weit weg“. */
function tippfehler(a, b, max) {
	if (Math.abs(a.length - b.length) > max) return max + 1;
	let vorvorher = [];
	let vorher = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const jetzt = [i];
		let kleinste = i;
		for (let j = 1; j <= b.length; j++) {
			jetzt[j] = Math.min(vorher[j] + 1, jetzt[j - 1] + 1, vorher[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
			// zwei Buchstaben vertauscht („RGP“ statt „RPG“) zählt als ein Fehler
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) jetzt[j] = Math.min(jetzt[j], vorvorher[j - 2] + 1);
			kleinste = Math.min(kleinste, jetzt[j]);
		}
		if (kleinste > max) return max + 1;
		vorvorher = vorher;
		vorher = jetzt;
	}
	return vorher[b.length];
}

/**
 * Vorhandene Kategorien, die zur Eingabe passen, beste zuerst.
 * art: 'gleich' (dieselbe, nur anders geschrieben), 'teil' (fängt so an oder enthält es),
 * 'aehnlich' (Abkürzung wie QoL oder ein kleiner Tippfehler wie „RGP“).
 * @template {{ name: string, anzahl?: number }} K
 * @param {string} eingabe
 * @param {K[]} alle
 * @returns {{ k: K, art: 'gleich'|'teil'|'aehnlich' }[]}
 */
export function passendeKategorien(eingabe, alle) {
	const s = kategorieSchluessel(eingabe);
	if (!s) return [];
	const ek = kuerzel(eingabe);
	const treffer = [];
	for (const k of alle) {
		const ks = kategorieSchluessel(k.name);
		let rang = -1;
		if (ks === s) rang = 0;
		else if (ks.startsWith(s)) rang = 1;
		else if (ks.includes(s) || (ks.length >= 3 && s.includes(ks))) rang = 2;
		else if ((s.length >= 2 && kuerzel(k.name) === s) || (ek.length >= 2 && ek === ks)) rang = 3;
		else if (s.length >= 3 && tippfehler(s, ks, s.length >= 7 ? 2 : 1) <= (s.length >= 7 ? 2 : 1)) rang = 4;
		if (rang >= 0) treffer.push({ k, rang });
	}
	treffer.sort((a, b) => a.rang - b.rang || (b.k.anzahl ?? 0) - (a.k.anzahl ?? 0) || a.k.name.localeCompare(b.k.name, 'de'));
	return treffer.map(({ k, rang }) => ({ k, art: rang === 0 ? 'gleich' : rang <= 2 ? 'teil' : 'aehnlich' }));
}
