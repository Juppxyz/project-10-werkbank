// Wer macht gerade etwas, und kommt es über eine KI?
// hooks.server.js (Browser) und der KI-Zugang (/mcp) sagen das hier einmal pro Anfrage an. Verlauf und Chronik
// lesen es von hier. So kann keine Stelle vergessen, die KI dazuzuschreiben.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

const speicher = new AsyncLocalStorage();

/**
 * fn ausführen und alles, was dabei geändert wird, dieser Person zuschreiben.
 * ki: { id, name } der Verbindung, wenn die Änderung über eine KI kommt.
 * zurueck: 1, wenn dabei alte Änderungen zurückgenommen werden, 2, wenn das mit dem Recht der Plattform-Betreuung geschieht.
 * Alles in einem Aufruf bekommt dieselbe Vorgangs-Nummer.
 */
export function mitAkteur({ user = null, ki = null, zurueck = 0 }, fn) {
	return speicher.run({ user, ki, zurueck, vorgang: randomBytes(9).toString('base64url') }, fn);
}

/**
 * fn ausführen, ohne Änderungen mitzuschreiben. Nur für Nebenwirkungen, die niemand zurücknehmen soll
 * (jemand wird aus dem Team entfernt und steht dann auch nicht mehr bei seinen Aufgaben).
 */
export const ohneMitschrift = (fn) => speicher.run({ ...speicher.getStore(), still: true }, fn);

export const akteur = () => speicher.getStore() ?? null;
