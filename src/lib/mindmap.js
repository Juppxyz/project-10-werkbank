// Gemeinsame Listen für die Mindmap (Browser und Server).
// Neue Form, Größe oder neues Symbol? Einfach hier ergänzen, Server und Werkzeugleiste übernehmen es.

/** Formen der Knoten: Schlüssel (in der Datenbank) und Name (in der Oberfläche). */
export const FORMEN = [
	{ id: 'rund', name: 'Abgerundet', zeichen: '▢' },
	{ id: 'kasten', name: 'Kasten', zeichen: '■' },
	{ id: 'pille', name: 'Pille', zeichen: '⬭' },
	{ id: 'oval', name: 'Oval', zeichen: '⬮' },
	{ id: 'klecks', name: 'Klecks', zeichen: '☁' },
	{ id: 'raute', name: 'Raute', zeichen: '◆' },
	{ id: 'sechseck', name: 'Sechseck', zeichen: '⬢' },
	{ id: 'wappen', name: 'Schild', zeichen: '🛡' },
	{ id: 'zettel', name: 'Zettel', zeichen: '📌' },
	{ id: 'rolle', name: 'Schriftrolle', zeichen: '📜' },
	{ id: 'text', name: 'Nur Text', zeichen: 'Aa' }
];

/** Größen: Schlüssel und Schriftgröße. */
export const GROESSEN = [
	{ id: 's', name: 'Klein', faktor: 0.8 },
	{ id: 'm', name: 'Normal', faktor: 1 },
	{ id: 'l', name: 'Groß', faktor: 1.3 },
	{ id: 'xl', name: 'Riesig', faktor: 1.7 }
];

/** Symbole (Sticker), die vor dem Text stehen. Leer = kein Symbol. */
export const SYMBOLE = [
	'⭐', '❗', '❓', '✅', '💡', '🔥', '⚔️', '🛡️', '🧪', '🔮', '🐉', '🧙',
	'⚙️', '🔧', '⚡', '🔋', '💎', '💰', '🌲', '🏰', '📜', '🗝️', '🎨', '🎵',
	'⛏️', '🧱', '🧨', '🍖', '🪓'
];

/** Farben zum schnellen Anklicken (eigene Farben gehen über den Farbwähler). */
export const FARBEN = [
	'#ffffff', '#fff4c2', '#ffd34d', '#ff9f5b', '#ff8fb1', '#e86a6a',
	'#b18cff', '#7ec8e3', '#6fd3c4', '#8fd46a', '#c9b38a', '#9a8f86'
];

export const formOk = (v) => (FORMEN.some((f) => f.id === v) ? v : 'rund');
export const groesseOk = (v) => (GROESSEN.some((g) => g.id === v) ? v : 'm');
export const symbolOk = (v) => (SYMBOLE.includes(v) ? v : '');
