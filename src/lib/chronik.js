// Chronik-Einträge als lesbaren Satz darstellen (Browser und Server).

const zitat = (t) => `„${t ?? '…'}“`;

export function chronikSatz(e, { mitKarte = false } = {}) {
	const mal = e.anzahl > 1 ? ` (${e.anzahl}×)` : '';
	const karte = mitKarte && e.aktion !== 'karte_neu' && e.aktion !== 'karte_geloescht' ? ` in ${zitat(e.map_title)}` : '';
	switch (e.aktion) {
		case 'idee_neu': return `hat ${zitat(e.text)} hinzugefügt${karte}`;
		case 'umbenannt': return `hat ${zitat(e.alt)} in ${zitat(e.text)} umbenannt${karte}`;
		case 'verschoben': return `hat ${zitat(e.text)} verschoben${mal}${karte}`;
		case 'farbe': return `hat ${zitat(e.text)} umgefärbt${mal}${karte}`;
		case 'aussehen': return `hat das Aussehen von ${zitat(e.text)} geändert${mal}${karte}`;
		case 'umgehaengt': return `hat ${zitat(e.text)} an ${zitat(e.alt)} gehängt${karte}`;
		case 'eingefuegt':
			return `hat ${zitat(e.text)}${e.anzahl > 0 ? ` und ${e.anzahl} weitere ${e.anzahl === 1 ? 'Idee' : 'Ideen'}` : ''} eingefügt${karte}`;
		case 'wiederhergestellt':
			return `hat ${zitat(e.text)}${e.anzahl > 0 ? ` und ${e.anzahl} weitere ${e.anzahl === 1 ? 'Idee' : 'Ideen'}` : ''} zurückgeholt${karte}`;
		case 'geloescht':
			return `hat ${zitat(e.text)}${e.anzahl > 0 ? ` samt ${e.anzahl} ${e.anzahl === 1 ? 'Unteridee' : 'Unterideen'}` : ''} gelöscht${karte}`;
		case 'aufgabe': return `hat aus ${zitat(e.text)} eine Aufgabe gemacht${karte}`;
		case 'neu_angeordnet': return mitKarte ? `hat die Karte ${zitat(e.map_title)} neu angeordnet${mal}` : `hat die Karte neu angeordnet${mal}`;
		case 'aufgeraeumt': return `hat den Ast ${zitat(e.text)} aufgeräumt${mal}${karte}`;
		case 'karte_neu': return `hat die Karte ${zitat(e.map_title)} angelegt`;
		case 'karte_geloescht': return `hat die Karte ${zitat(e.map_title)} gelöscht`;
		case 'zurueckgenommen': return `hat ${e.anzahl === 1 ? 'eine Änderung' : `${e.anzahl} Änderungen`}${e.text ? ` von ${e.text}` : ''} zurückgenommen${karte}`;
		case 'karte_zurueck': return mitKarte ? `hat die Karte ${zitat(e.map_title)} auf einen früheren Stand zurückgesetzt` : 'hat die Karte auf einen früheren Stand zurückgesetzt';
		default: return `hat etwas getan${karte}`;
	}
}

export const chronikSymbol = {
	idee_neu: '✨', umbenannt: '✏️', verschoben: '🧭', farbe: '🎨', aussehen: '🔷', umgehaengt: '🪢', eingefuegt: '📋', wiederhergestellt: '↩️', geloescht: '🗑️', aufgabe: '⛏️', neu_angeordnet: '🧹', aufgeraeumt: '🧹', karte_neu: '🗺️', karte_geloescht: '🗑️', zurueckgenommen: '⏪', karte_zurueck: '⏪'
};

/** „gerade eben", „vor 5 Min.", „heute 14:05", „gestern 09:12", „3. Dez., 18:40" */
export function wann(sekunden) {
	const t = new Date(sekunden * 1000);
	const diff = (Date.now() - t.getTime()) / 1000;
	if (diff < 60) return 'gerade eben';
	if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`;
	const uhr = t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
	const heute = new Date();
	const gestern = new Date(heute.getTime() - 86400000);
	if (t.toDateString() === heute.toDateString()) return `heute ${uhr}`;
	if (t.toDateString() === gestern.toDateString()) return `gestern ${uhr}`;
	return `${t.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}, ${uhr}`;
}
