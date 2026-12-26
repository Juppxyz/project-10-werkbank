// Bilder in den Abteilungen: Grenzen (Browser und Server) und das Vorbereiten im Browser vor dem Hochladen.
// Der Browser macht große Fotos kleiner und baut die Vorschau. Geprüft wird auf dem Server (src/lib/server/bilder.js).

export const BILD_TYPEN = ['png', 'jpeg', 'webp', 'gif'];
export const MAX_BILD = 5 * 1024 * 1024; // Bytes pro Bild (docker-compose.yml: BODY_SIZE_LIMIT muss etwas größer sein)
export const MAX_VORSCHAU = 250 * 1024;
export const MAX_KANTE = 8192; // Pixel, die der Server höchstens annimmt
export const MAX_TITEL = 100;

const UNVERAENDERT = 1024 * 1024; // bis hier bleiben PNG, WebP und GIF genau, wie sie sind (Texturen, Pixel-Art)
const KANTE = 2560; // größere Bilder werden darauf verkleinert
const KANTE_UNVERAENDERT = 4096;
const VORSCHAU = 480;
const OHNE_VORSCHAU = 100 * 1024; // so kleine Dateien zeigt die Übersicht direkt

/** So kleine Bilder (Texturen, Icons) werden beim Vergrößern in harten Pixeln gezeigt statt verwaschen. */
export const istPixelbild = (b) => Math.max(b.breite, b.hoehe) <= 128;

// Wörter, die in automatischen Dateinamen stehen und nichts über das Bild sagen
const NICHTSSAGEND = /\b(img|dsc|dscn|dscf|pxl|mvimg|image|images|bild|photo|foto|picture|screenshot|screen|shot|bildschirmfoto|capture|signal|whatsapp|discord|unbenannt|untitled|unknown|download|edited|kopie|copy|von|of|um|at|am|pm|mp|wa)\b/g;

/** Titel aus dem Dateinamen, außer er sagt nichts aus („IMG_1234“, „Bildschirmfoto 2026-12-26 um 14.03“). */
export function titelAusDatei(name) {
	const t = String(name ?? '').slice(0, 300).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, MAX_TITEL);
	if (/^[0-9a-f-]{16,}$/i.test(t)) return '';
	return /\p{L}{2}/u.test(t.toLowerCase().replace(/\d+/g, ' ').replace(NICHTSSAGEND, ' ')) ? t : '';
}

const mb = (bytes) => (bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';

/** Was ist es wirklich? Nach den ersten Bytes, nicht nach der Dateiendung. */
async function anfang(datei) {
	const b = new Uint8Array(await datei.slice(0, 64).arrayBuffer());
	const text = String.fromCharCode(...b);
	if (text.startsWith('\x89PNG')) return { typ: 'png' };
	if (text.startsWith('GIF8')) return { typ: 'gif', bewegt: true };
	if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return { typ: 'webp', bewegt: text.slice(12, 16) === 'VP8X' && !!(b[20] & 2) };
	return { typ: b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : 'anderes' };
}

/** In Schritten verkleinern (jeweils höchstens auf die Hälfte), das bleibt schärfer als ein großer Sprung. */
function zeichnen(quelle, breite, hoehe, kante) {
	const faktor = Math.min(1, kante / Math.max(breite, hoehe));
	const zielB = Math.max(1, Math.round(breite * faktor));
	const zielH = Math.max(1, Math.round(hoehe * faktor));
	let bild = quelle, b = breite, h = hoehe;
	for (;;) {
		b = Math.max(zielB, Math.ceil(b / 2));
		h = Math.max(zielH, Math.ceil(h / 2));
		// ohne Verkleinern in einem Schritt; sehr große Zwischenbilder überspringen (iPhones zeichnen sie nicht)
		if (faktor === 1) [b, h] = [zielB, zielH];
		else if (b * h > 16_000_000) continue;
		const c = document.createElement('canvas');
		c.width = b;
		c.height = h;
		const x = c.getContext('2d');
		x.imageSmoothingQuality = 'high';
		x.drawImage(bild, 0, 0, b, h);
		bild = c;
		if (b === zielB && h === zielH) return c;
	}
}

const alsDatei = (canvas, typ, guete) => new Promise((fertig) => canvas.toBlob(fertig, 'image/' + typ, guete));

function durchsichtig(canvas) {
	const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
	for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
	return false;
}

function mitGrund(canvas) {
	const c = document.createElement('canvas');
	c.width = canvas.width;
	c.height = canvas.height;
	const x = c.getContext('2d');
	x.fillStyle = '#fff';
	x.fillRect(0, 0, c.width, c.height);
	x.drawImage(canvas, 0, 0);
	return c;
}

/** Fotos als JPEG, alles andere als WebP. Browser ohne WebP (Safari): PNG, wenn etwas durchsichtig ist, sonst JPEG. */
async function packen(canvas, foto, guete, grenze) {
	if (!foto) {
		const webp = await alsDatei(canvas, 'webp', guete);
		if (webp?.type === 'image/webp' && webp.size <= grenze) return webp;
		if (durchsichtig(canvas)) {
			const png = await alsDatei(canvas, 'png');
			if (png && png.size <= grenze) return png;
		}
	}
	const grund = foto ? canvas : mitGrund(canvas);
	for (const g of [guete, 0.75, 0.55]) {
		const jpeg = await alsDatei(grund, 'jpeg', g);
		if (jpeg && jpeg.size <= grenze) return jpeg;
	}
	return null;
}

/**
 * Datei fürs Hochladen vorbereiten: { gross, klein } (klein = null, wenn das Bild selbst klein genug ist).
 * Wirft einen Error mit verständlichem Text, wenn es nicht geht.
 */
export async function vorbereiten(datei) {
	const { typ, bewegt } = await anfang(datei);
	// Über ein <img> statt createImageBitmap: so stehen Handy-Fotos in jedem Browser richtig herum
	const quelle = new Image();
	quelle.src = URL.createObjectURL(datei);
	try {
		const heil = await quelle.decode().then(() => true, () => false);
		const { naturalWidth: b, naturalHeight: h } = quelle;
		if (!heil || !b || !h) throw new Error(typ === 'anderes' ? 'Das ist kein Bild, das der Browser lesen kann. Geht: PNG, JPG, WebP, GIF.' : 'Das Bild ist beschädigt.');
		const kante = Math.max(b, h);
		let gross = null;
		if (['png', 'webp', 'gif'].includes(typ) && kante <= KANTE_UNVERAENDERT && datei.size <= (bewegt ? MAX_BILD : UNVERAENDERT)) gross = datei;
		else if (bewegt && datei.size > MAX_BILD) throw new Error(`${typ === 'gif' ? 'Das GIF' : 'Das bewegte Bild'} ist zu groß (${mb(datei.size)}, höchstens ${mb(MAX_BILD)}).`);
		else gross = await packen(zeichnen(quelle, b, h, KANTE), typ === 'jpeg', 0.9, MAX_BILD);
		if (!gross) throw new Error('Das Bild ließ sich nicht verkleinern.');
		const klein = gross.size <= OHNE_VORSCHAU ? null : await packen(zeichnen(quelle, b, h, VORSCHAU), typ === 'jpeg', 0.8, MAX_VORSCHAU);
		return { gross, klein };
	} finally {
		URL.revokeObjectURL(quelle.src);
	}
}
