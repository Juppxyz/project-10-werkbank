// Bilder auf dem Server: prüfen, säubern, ablegen, ausgeben.
//
// Sicherheit:
//   - Nur echte PNG, JPEG, WebP und GIF, erkannt am Inhalt (nie am Dateinamen oder an dem, was der Browser behauptet).
//     Kein SVG: das kann Skripte enthalten.
//   - Aus der Datei wird nur übernommen, was zum Bild gehört. Zusatzangaben wie Ort, Kamera und Kommentare und alles, was
//     hinter dem Bild hängt, landet nie in der Datenbank.
//   - Ausgeliefert wird mit festem Typ (siehe routes/bild/[id]), nur an angemeldete Leute.
import { error } from '@sveltejs/kit';
import { db } from './db.js';
import { einstellungen } from './einstellungen.js';
import { MAX_BILD, MAX_VORSCHAU, MAX_KANTE, MAX_TITEL } from '../bilder.js';

const MAX_PRO_ABTEILUNG = 500;
const MAX_PRO_TAG = 100; // pro Person

/** Bereiche der Datei sammeln, die übernommen werden. Direkt aneinander liegende werden zusammengefasst. */
function sammler(buf) {
	const bereiche = [];
	return {
		nimm(ab, bis) {
			const letzter = bereiche.at(-1);
			if (letzter && letzter[1] === ab) letzter[1] = bis;
			else bereiche.push([ab, bis]);
		},
		fertig: () => Buffer.concat(bereiche.map(([ab, bis]) => buf.subarray(ab, bis)))
	};
}

const PNG_TEILE = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);
function png(buf) {
	const s = sammler(buf);
	s.nimm(0, 8);
	let mass = null, daten = false;
	for (let p = 8; p + 12 <= buf.length; ) {
		const ende = p + 12 + buf.readUInt32BE(p);
		const name = buf.latin1Slice(p + 4, p + 8);
		if (ende > buf.length || (!mass && name !== 'IHDR')) return null;
		if (name === 'IHDR') {
			if (mass || ende - p !== 25) return null;
			mass = { breite: buf.readUInt32BE(p + 8), hoehe: buf.readUInt32BE(p + 12) };
		}
		if (name === 'IDAT') daten = true;
		if (PNG_TEILE.has(name)) s.nimm(p, ende);
		if (name === 'IEND') return daten ? { ...mass, daten: s.fertig() } : null;
		p = ende;
	}
	return null;
}

function jpeg(buf) {
	const s = sammler(buf);
	s.nimm(0, 2);
	let mass = null, bilddaten = false;
	for (let p = 2; ; ) {
		// Bis zur nächsten Marke: FF 00 und FF D0–D7 gehören zu den Bilddaten
		let q = p;
		for (;;) {
			q = buf.indexOf(0xff, q);
			if (q < 0 || q + 1 >= buf.length) return null;
			const m = buf[q + 1];
			if (bilddaten && (m === 0 || (m >= 0xd0 && m <= 0xd7))) q += 2;
			else if (m === 0xff) q += 1;
			else break;
		}
		if (q > p) {
			if (!bilddaten && buf.subarray(p, q).some((x) => x !== 0xff)) return null;
			s.nimm(p, q);
		}
		const marke = buf[q + 1];
		if (marke === 0xd9) {
			if (!mass || !bilddaten) return null;
			s.nimm(q, q + 2);
			return { ...mass, daten: s.fertig() };
		}
		if (marke < 0xc0 || (marke >= 0xd0 && marke <= 0xd8) || q + 4 > buf.length) return null;
		const laenge = buf.readUInt16BE(q + 2);
		const ende = q + 2 + laenge;
		if (laenge < 2 || ende > buf.length) return null;
		if (marke <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marke)) {
			if (mass || laenge < 8) return null;
			mass = { breite: buf.readUInt16BE(q + 7), hoehe: buf.readUInt16BE(q + 5) };
		}
		// APP0 (JFIF), APP2 (nur das Farbprofil) und APP14 (Farbmodell) gehören zum Bild, die anderen APP-Teile und Kommentare nicht
		const app = marke >= 0xe0 && marke <= 0xef;
		const farbprofil = marke === 0xe2 && buf.latin1Slice(q + 4, q + 15) === 'ICC_PROFILE';
		if (marke !== 0xfe && (!app || marke === 0xe0 || marke === 0xee || farbprofil)) s.nimm(q, ende);
		if (marke === 0xda) {
			if (!mass) return null;
			bilddaten = true;
		}
		p = ende;
	}
}

function gif(buf) {
	if (buf.length < 13) return null;
	const s = sammler(buf);
	const mass = { breite: buf.readUInt16LE(6), hoehe: buf.readUInt16LE(8) };
	const farben = (b) => (b & 0x80 ? 3 * 2 ** ((b & 7) + 1) : 0);
	/** Ende einer Kette von Datenblöcken (jeder beginnt mit seiner Länge, 0 = Schluss) */
	const kette = (p) => {
		while (p < buf.length && buf[p]) p += buf[p] + 1;
		return p + 1;
	};
	let p = 13 + farben(buf[10]);
	s.nimm(0, p);
	let bilder = 0;
	while (p < buf.length) {
		const art = buf[p];
		if (art === 0x3b) {
			s.nimm(p, p + 1);
			return bilder ? { ...mass, daten: s.fertig() } : null;
		}
		let ende;
		if (art === 0x2c && p + 10 < buf.length) {
			ende = kette(p + 11 + farben(buf[p + 9]));
			bilder++;
		} else if (art === 0x21 && p + 2 < buf.length) ende = kette(p + 2);
		else return null;
		if (ende > buf.length) return null;
		const wiederholen = buf[p + 1] === 0xff && ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(buf.latin1Slice(p + 3, p + 14));
		if (art === 0x2c || buf[p + 1] === 0xf9 || wiederholen) s.nimm(p, ende);
		p = ende;
	}
	return null;
}

const WEBP_TEILE = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
function webp(buf) {
	const s = sammler(buf);
	s.nimm(0, 12);
	const schluss = Math.min(buf.length, 8 + buf.readUInt32LE(4));
	let mass = null, vp8x = -1, bild = false, laenge = 12;
	for (let p = 12; p + 8 <= schluss; ) {
		const name = buf.latin1Slice(p, p + 4);
		const gross = buf.readUInt32LE(p + 4);
		const ende = p + 8 + gross + (gross & 1);
		if (p + 8 + gross > schluss || ende > buf.length) return null;
		const d = p + 8;
		if (name === 'VP8X' && gross >= 10) {
			if (mass) return null;
			vp8x = laenge + 8;
			mass = { breite: 1 + buf.readUIntLE(d + 4, 3), hoehe: 1 + buf.readUIntLE(d + 7, 3) };
		} else if (name === 'VP8 ' && gross >= 10) {
			if (buf.readUIntBE(d + 3, 3) !== 0x9d012a) return null;
			mass ??= { breite: buf.readUInt16LE(d + 6) & 0x3fff, hoehe: buf.readUInt16LE(d + 8) & 0x3fff };
			bild = true;
		} else if (name === 'VP8L' && gross >= 5) {
			if (buf[d] !== 0x2f) return null;
			const w = buf.readUInt32LE(d + 1);
			mass ??= { breite: 1 + (w & 0x3fff), hoehe: 1 + ((w >>> 14) & 0x3fff) };
			bild = true;
		} else if (name === 'ANMF') bild = true;
		if (WEBP_TEILE.has(name)) {
			s.nimm(p, ende);
			laenge += ende - p;
		}
		p = ende;
	}
	if (!mass || !bild) return null;
	const daten = s.fertig();
	daten.writeUInt32LE(daten.length - 8, 4);
	if (vp8x > 0) daten[vp8x] &= ~0x0c; // „hat EXIF“ und „hat XMP“ aus, die Teile sind ja weg
	return { ...mass, daten };
}

/** Datei prüfen und säubern: { typ, breite, hoehe, daten } oder null, wenn es kein (heiles) Bild ist. */
export function bildLesen(buf) {
	if (buf.length < 16) return null;
	const kopf = buf.latin1Slice(0, 12);
	const typ = kopf.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : kopf.startsWith('\xff\xd8\xff') ? 'jpeg' : /^GIF8[79]a/.test(kopf) ? 'gif' : /^RIFF[^]{4}WEBP$/.test(kopf) ? 'webp' : null;
	const bild = typ && { png, jpeg, gif, webp }[typ](buf);
	if (!bild || !bild.breite || !bild.hoehe) return null;
	return { typ, ...bild };
}

const passt = (b) => b.breite <= MAX_KANTE && b.hoehe <= MAX_KANTE && b.breite * b.hoehe <= 40_000_000;

export const bilderBelegt = () => db.prepare('SELECT COALESCE(SUM(bytes), 0) AS b FROM bilder').get().b;

/** Bild ablegen. Die Rechte hat der Aufrufer geprüft. gross und klein: Buffer (klein darf fehlen). */
export function bildAnlegen(user, departmentId, { gross, klein, titel }) {
	if (gross.length > MAX_BILD) error(413, 'Das Bild ist zu groß.');
	const bild = bildLesen(gross);
	if (!bild) error(400, 'Das ist kein Bild oder es ist beschädigt. Geht: PNG, JPG, WebP, GIF.');
	if (!passt(bild)) error(400, `Das Bild hat zu viele Pixel (höchstens ${MAX_KANTE} pro Seite).`);
	// Eine Vorschau, die nicht passt, lassen wir weg: dann zeigt die Übersicht das große Bild
	const vorschau = klein?.length && klein.length <= MAX_VORSCHAU ? bildLesen(klein) : null;
	const k = vorschau && passt(vorschau) ? vorschau : null;
	const bytes = bild.daten.length + (k?.daten.length ?? 0);

	return db.transaction(() => {
		if (db.prepare('SELECT COUNT(*) AS c FROM bilder WHERE department_id = ?').get(departmentId).c >= MAX_PRO_ABTEILUNG)
			error(400, `Mehr als ${MAX_PRO_ABTEILUNG} Bilder in einer Abteilung? Räumt erst ein paar weg.`);
		if (db.prepare('SELECT COUNT(*) AS c FROM bilder WHERE created_by = ? AND created_at > unixepoch() - 86400').get(user.id).c >= MAX_PRO_TAG)
			error(429, `Heute schon ${MAX_PRO_TAG} Bilder hochgeladen. Morgen geht es weiter.`);
		if (bilderBelegt() + bytes > einstellungen().bilder_mb * 1024 * 1024) error(400, 'Der Platz für Bilder ist voll. Löscht erst ein paar alte.');
		const id = Number(
			db.prepare('INSERT INTO bilder (department_id, titel, typ, breite, hoehe, bytes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
				.run(departmentId, titelSaeubern(titel), bild.typ, bild.breite, bild.hoehe, bytes, user.id).lastInsertRowid
		);
		db.prepare('INSERT INTO bild_daten (bild_id, klein_typ, klein, gross) VALUES (?, ?, ?, ?)').run(id, k?.typ ?? null, k?.daten ?? null, bild.daten);
		return id;
	})();
}

export const titelSaeubern = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITEL);
