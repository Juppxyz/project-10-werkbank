// Eingaben der KI gegen das Schema des Werkzeugs prüfen. Kann genau das, was unsere Schemas benutzen
// (object, array, string, integer, enum, Längen, Pflichtfelder) und nichts weiter.

/** @returns {string|null} Fehlermeldung oder null, wenn alles passt */
export function pruefeEingabe(schema, wert, name = 'Eingabe') {
	switch (schema.type) {
		case 'object': {
			if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return `${name} muss ein Objekt sein.`;
			for (const k of Object.keys(wert)) if (!Object.hasOwn(schema.properties, k)) return `Unbekanntes Feld „${k.slice(0, 60)}“. Erlaubt: ${Object.keys(schema.properties).join(', ') || 'keine'}.`;
			for (const k of schema.required ?? []) if (wert[k] == null) return `Feld „${k}“ fehlt.`;
			for (const [k, s] of Object.entries(schema.properties)) {
				if (wert[k] == null) continue;
				const f = pruefeEingabe(s, wert[k], name === 'Eingabe' ? k : `${name}.${k}`);
				if (f) return f;
			}
			return null;
		}
		case 'array':
			if (!Array.isArray(wert)) return `„${name}“ muss eine Liste sein.`;
			if (schema.minItems && wert.length < schema.minItems) return `„${name}“ ist leer.`;
			if (schema.maxItems && wert.length > schema.maxItems) return `„${name}“ hat zu viele Einträge (höchstens ${schema.maxItems} auf einmal).`;
			for (const [i, w] of wert.entries()) {
				const f = pruefeEingabe(schema.items, w, `${name}[${i}]`);
				if (f) return f;
			}
			return null;
		case 'integer':
			return Number.isSafeInteger(wert) ? null : `„${name}“ muss eine ganze Zahl sein.`;
		case 'string':
			if (typeof wert !== 'string') return `„${name}“ muss ein Text sein.`;
			if (schema.enum && !schema.enum.includes(wert)) return `„${name}“ muss einer dieser Werte sein: ${schema.enum.join(', ')}.`;
			if (schema.maxLength && wert.length > schema.maxLength) return `„${name}“ ist zu lang (höchstens ${schema.maxLength} Zeichen).`;
			return null;
		default:
			throw new Error('Schema-Art nicht unterstützt: ' + schema.type);
	}
}
