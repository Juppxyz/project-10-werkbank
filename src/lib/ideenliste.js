// Eingerückte Liste (z. B. von ChatGPT oder Claude) in Ideen verwandeln. Genutzt vom Einfügen in der Mindmap
// und vom KI-Zugang. Eine Zeile = eine Idee, weiter eingerückt = Unteridee.

export const MAX_TEXT = 300; // so lang darf eine Idee sein

/** Text kürzen, ohne ein Emoji in der Mitte zu zerschneiden. */
export const abschneiden = (t, n) => t.slice(0, n).replace(/[\ud800-\udbff]$/, '');

/**
 * zuLang: der Text war länger als erlaubt und wurde gekürzt.
 * @returns {{ key: string, parent: string|null, text: string, zuLang: boolean, x: number, y: number, color: string, shape: string, size: string, icon: string, collapsed: number }[]}
 */
export function listeZuIdeen(text, max = 500) {
	const zeilen = String(text).replace(/\t/g, '    ').split(/\r?\n/).filter((z) => z.trim());
	const liste = [];
	const stapel = []; // { einzug, key }
	for (const z of zeilen.slice(0, max)) {
		const einzug = z.length - z.trimStart().length;
		const inhalt = z.trim().slice(0, 2000).replace(/^([-*•+]|\d+[.)])\s+/, '').replace(/^#+\s*/, '').replace(/\*\*(.{1,300}?)\*\*/g, '$1');
		while (stapel.length && stapel.at(-1).einzug >= einzug) stapel.pop();
		const key = `t${liste.length}`;
		liste.push({ key, parent: stapel.at(-1)?.key ?? null, text: abschneiden(inhalt, MAX_TEXT) || '…', zuLang: inhalt.length > MAX_TEXT, x: 0, y: 0, color: '#ffffff', shape: 'rund', size: 'm', icon: '', collapsed: 0 });
		stapel.push({ einzug, key });
	}
	return liste;
}
