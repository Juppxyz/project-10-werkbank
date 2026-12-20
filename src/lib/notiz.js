// Notizen: einfache Textformatierung, ähnlich wie in Discord.
// Wird in Teile zerlegt und von Notiz.svelte als normale Elemente gezeigt (nie als rohes HTML).
//
//   # Überschrift   ## kleinere Überschrift   ### noch kleiner
//   - Punkt   (eingerückt = Unterpunkt)   1. Nummer   - [ ] offen   - [x] erledigt
//   > Hinweis-Kasten   --- Trennlinie   ``` Code-Block ```
//   **fett**   `Code`   [Text](https://…)   Links werden automatisch erkannt
import { sichererLink } from './mods.js';

export const NOTIZ_HILFE = '# Überschrift · - Punkt · 1. Nummer · - [ ] Häkchen · > Hinweis · **fett** · `Code` · [Text](https://…)';

/** Text einer Zeile in Teile zerlegen: Text, fett, Code, Link. */
export function inline(text) {
	const teile = [];
	// Links dürfen eine Klammer-Ebene enthalten (z. B. …/wiki/Create_(Mod)). Alle Teile sind begrenzt,
	// damit sehr lange Zeilen den Server nicht ausbremsen.
	const muster = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]{1,300})\]\(((?:[^()\s]|\([^()\s]{0,300}\)){1,300})\)|(https?:\/\/[^\s<>]+)/g;
	let pos = 0;
	for (const m of text.matchAll(muster)) {
		let ende = m.index + m[0].length;
		let teil = null;
		if (m[1] != null) teil = { typ: 'fett', text: m[1] };
		else if (m[2] != null) teil = { typ: 'code', text: m[2] };
		else if (m[3] != null) {
			const href = sichererLink(m[4]);
			teil = href ? { typ: 'link', text: m[3], href } : null;
		} else if (m[5] != null) {
			// Sehr lange Adressen bleiben Text (sichererLink nimmt eh höchstens 300 Zeichen)
			if (m[5].length > 400) continue;
			// Satzzeichen und überzählige Klammern am Ende gehören nicht zum Link
			let url = m[5].replace(/[.,;:!?'"„“”]+$/, '');
			const auf = (url.match(/\(/g) ?? []).length;
			let zu = (url.match(/\)/g) ?? []).length;
			while (url.endsWith(')') && auf < zu) {
				url = url.slice(0, -1);
				zu--;
			}
			ende = m.index + url.length;
			const href = sichererLink(url);
			teil = href ? { typ: 'link', text: url, href } : null;
		}
		if (!teil) continue;
		if (m.index > pos) teile.push({ typ: 'text', text: text.slice(pos, m.index) });
		teile.push(teil);
		pos = ende;
	}
	if (pos < text.length) teile.push({ typ: 'text', text: text.slice(pos) });
	return teile;
}

/** Ganze Notiz in Blöcke zerlegen. */
export function bloecke(quelle) {
	const zeilen = String(quelle ?? '').replace(/\r\n?/g, '\n').split('\n');
	const out = [];
	let absatz = null;
	let liste = null;
	let hinweis = null;
	const schliessen = () => {
		absatz = null;
		liste = null;
		hinweis = null;
	};

	for (let i = 0; i < zeilen.length; i++) {
		const zeile = zeilen[i];
		const t = zeile.trim();

		// Code-Block bis zum nächsten ```
		if (t.startsWith('```')) {
			schliessen();
			const code = [];
			for (i++; i < zeilen.length && !zeilen[i].trim().startsWith('```'); i++) code.push(zeilen[i]);
			out.push({ typ: 'code', text: code.join('\n') });
			continue;
		}
		if (!t) {
			schliessen();
			continue;
		}
		const ueberschrift = /^(#{1,3})\s+(.*)$/.exec(t);
		if (ueberschrift) {
			schliessen();
			out.push({ typ: 'ueberschrift', stufe: ueberschrift[1].length, teile: inline(ueberschrift[2]) });
			continue;
		}
		if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
			schliessen();
			out.push({ typ: 'trenner' });
			continue;
		}
		if (t.startsWith('>')) {
			if (!hinweis) {
				schliessen();
				hinweis = { typ: 'hinweis', zeilen: [] };
				out.push(hinweis);
			}
			hinweis.zeilen.push(inline(t.replace(/^>\s?/, '')));
			continue;
		}
		const punkt = /^(\s*)([-*•]|\d{1,3}[.)])\s+(.*)$/.exec(zeile);
		if (punkt) {
			const nummer = /\d/.test(punkt[2]);
			if (!liste || liste.nummer !== nummer) {
				schliessen();
				liste = { typ: 'liste', nummer, punkte: [] };
				out.push(liste);
			}
			const einzug = Math.min(3, Math.floor(punkt[1].replace(/\t/g, '  ').length / 2));
			const haken = /^\[( |x|X)\]\s+(.*)$/.exec(punkt[3]);
			liste.punkte.push({
				tiefe: einzug,
				nummer: nummer ? punkt[2].replace(/[.)]$/, '') : null,
				haken: haken ? haken[1] !== ' ' : null,
				teile: inline(haken ? haken[2] : punkt[3])
			});
			continue;
		}
		// Fortsetzung eines Punktes (eingerückte Zeile direkt darunter)
		if (liste && /^\s{2,}/.test(zeile)) {
			liste.punkte.at(-1).teile.push({ typ: 'umbruch' }, ...inline(t));
			continue;
		}
		if (!absatz) {
			schliessen();
			absatz = { typ: 'absatz', zeilen: [] };
			out.push(absatz);
		}
		absatz.zeilen.push(inline(t));
	}
	return out;
}

/** Kurzer Vorschau-Text für Listen (ohne Formatierungszeichen). */
export function kurztext(quelle, max = 140) {
	const s = String(quelle ?? '')
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/\[([^\]\n]{1,300})\]\((?:[^()\n]|\([^()\n]{0,300}\)){0,300}\)/g, '$1')
		.replace(/^\s*(#{1,3}|[-*•]|\d+[.)]|>)\s+/gm, '')
		.replace(/\[( |x|X)\]\s+/g, '')
		.replace(/\*\*|`/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return s.length > max ? s.slice(0, max - 1) + '…' : s;
}
