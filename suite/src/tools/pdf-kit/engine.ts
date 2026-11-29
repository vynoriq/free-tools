/**
 * Vynoriq PDF kit: the PDF operations behind the one-job PDF tools (merge-pdf, split-pdf, compress-pdf, ...).
 * Pure pdf-lib work lives here so it can be unit-tested in Node; anything that needs a canvas (render pages,
 * compress, grayscale, PDF to image) gets the rendering step passed in.
 */
import { degrees, PDFDocument, rgb, StandardFonts, type PDFPage } from 'pdf-lib';

export type Bytes = Uint8Array;

/** Parse "1-3, 5, 8-" into 0-based page indexes (order kept, duplicates removed). */
export function parsePages(text: string, count: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const add = (i: number) => { if (i >= 0 && i < count && !seen.has(i)) { seen.add(i); out.push(i); } };
  for (const raw of text.split(/[,;\s]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)?\s*-\s*(\d+)?$/);
    if (m) {
      const a = m[1] ? Number(m[1]) : 1, b = m[2] ? Number(m[2]) : count;
      const step = a <= b ? 1 : -1;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) add(i - 1);
    } else if (/^\d+$/.test(part)) add(Number(part) - 1);
    else throw new Error(`"${part}" is not a page number or a range like 2-5.`);
  }
  return out;
}

/** Split "1-3, 4-6, 7" into groups; each group becomes one file. */
export function parseGroups(text: string, count: number): number[][] {
  return text.split(/[,;]+/).map((g) => g.trim()).filter(Boolean).map((g) => parsePages(g, count)).filter((g) => g.length);
}

async function load(bytes: Bytes): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new Error('This file could not be read as a PDF. It may be damaged or protected with a password.');
  }
}

async function finish(doc: PDFDocument, tool: string): Promise<Bytes> {
  doc.setProducer(`Vynoriq ${tool}`);
  doc.setCreator('Vynoriq PDF tools (vynoriq.com/tools)');
  return doc.save({ useObjectStreams: true });
}

export async function pageCount(bytes: Bytes): Promise<number> {
  return (await load(bytes)).getPageCount();
}

/** Join PDFs in order. */
export async function merge(files: Bytes[]): Promise<Bytes> {
  if (files.length < 2) throw new Error('Add at least two PDF files to merge.');
  const out = await PDFDocument.create();
  for (const f of files) {
    const doc = await load(f);
    const pages = await out.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return finish(out, 'Merge PDF');
}

/** A new PDF with only the given pages, in the given order. */
export async function pick(bytes: Bytes, indexes: number[], tool = 'PDF tools'): Promise<Bytes> {
  if (!indexes.length) throw new Error('No pages were chosen.');
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indexes);
  pages.forEach((p) => out.addPage(p));
  return finish(out, tool);
}

/** Split into several files: one per page, every N pages, or custom groups. */
export async function split(bytes: Bytes, how: { mode: 'each' } | { mode: 'every'; n: number } | { mode: 'groups'; text: string }): Promise<Bytes[]> {
  const n = await pageCount(bytes);
  let groups: number[][];
  if (how.mode === 'each') groups = Array.from({ length: n }, (_, i) => [i]);
  else if (how.mode === 'every') {
    const size = Math.max(1, Math.floor(how.n));
    groups = [];
    for (let i = 0; i < n; i += size) groups.push(Array.from({ length: Math.min(size, n - i) }, (_, k) => i + k));
  } else groups = parseGroups(how.text, n);
  if (!groups.length) throw new Error('Write the page ranges, for example 1-3, 4-6.');
  const out: Bytes[] = [];
  for (const g of groups) out.push(await pick(bytes, g, 'Split PDF'));
  return out;
}

/** Remove pages. */
export async function removePages(bytes: Bytes, remove: number[]): Promise<Bytes> {
  const n = await pageCount(bytes);
  const drop = new Set(remove);
  const keep = Array.from({ length: n }, (_, i) => i).filter((i) => !drop.has(i));
  if (!keep.length) throw new Error('That would remove every page. Keep at least one.');
  return pick(bytes, keep, 'Delete PDF pages');
}

/** Rotate all pages, or only the listed ones, by 90/180/270 degrees. */
export async function rotate(bytes: Bytes, by: 90 | 180 | 270, only?: number[]): Promise<Bytes> {
  const doc = await load(bytes);
  const set = only?.length ? new Set(only) : null;
  doc.getPages().forEach((p, i) => { if (!set || set.has(i)) p.setRotation(degrees((p.getRotation().angle + by) % 360)); });
  return finish(doc, 'Rotate PDF');
}

/* ---------- drawing in the page's visible (rotated) frame ---------- */
function frame(page: PDFPage) {
  const { width, height } = page.getSize();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  return { r, vw: r === 90 || r === 270 ? height : width, vh: r === 90 || r === 270 ? width : height, width, height };
}
function toPage(f: ReturnType<typeof frame>, x: number, y: number): [number, number] {
  switch (f.r) {
    case 90: return [f.width - y, x];
    case 180: return [f.width - x, f.height - y];
    case 270: return [y, f.height - x];
    default: return [x, y];
  }
}
/** Standard PDF fonts only cover Latin-1. */
export function latin(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

export type Corner = 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';

/** "Page 1 of 9" or "1" on every page. */
export async function pageNumbers(bytes: Bytes, o: { style: 'n' | 'n-of-N' | 'page-n'; start: number; pos: Corner; size: number; skipFirst?: boolean }): Promise<Bytes> {
  const doc = await load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const first = o.skipFirst ? 1 : 0;
  const total = o.start + (pages.length - first) - 1;
  pages.forEach((page, i) => {
    if (i < first) return;
    const n = o.start + i - first;
    const text = o.style === 'n' ? String(n) : o.style === 'page-n' ? `Page ${n}` : `Page ${n} of ${total}`;
    const f = frame(page), w = font.widthOfTextAtSize(text, o.size), m = 26;
    const vx = o.pos.endsWith('center') ? (f.vw - w) / 2 : o.pos.endsWith('right') ? f.vw - w - m : m;
    const vy = o.pos.startsWith('bottom') ? m - 6 : f.vh - m;
    const [x, y] = toPage(f, vx, vy);
    page.drawText(text, { x, y, size: o.size, font, color: rgb(0.2, 0.22, 0.28), rotate: degrees(f.r) });
  });
  return finish(doc, 'Add page numbers');
}

export function hexColor(hex: string): [number, number, number] {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? [parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255] : [0.85, 0.15, 0.2];
}

/** Text watermark: diagonal across the page, or a line at the top or bottom. */
export async function watermark(bytes: Bytes, o: { text: string; opacity: number; color: string; layout: 'diagonal' | 'center' | 'top' | 'bottom'; size?: number }): Promise<Bytes> {
  const text = latin(o.text.trim());
  if (!text) throw new Error('Write the watermark text first.');
  const doc = await load(bytes);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = hexColor(o.color);
  const opacity = Math.max(0.05, Math.min(1, o.opacity));
  for (const page of doc.getPages()) {
    const f = frame(page);
    if (o.layout === 'diagonal') {
      const diag = Math.hypot(f.vw, f.vh);
      const size = o.size ?? Math.max(18, Math.min(110, (diag * 0.7) / Math.max(1, font.widthOfTextAtSize(text, 1))));
      const w = font.widthOfTextAtSize(text, size), ang = Math.atan2(f.vh, f.vw);
      const vx = f.vw / 2 - (Math.cos(ang) * w) / 2 + (Math.sin(ang) * size) / 3;
      const vy = f.vh / 2 - (Math.sin(ang) * w) / 2 - (Math.cos(ang) * size) / 3;
      const [x, y] = toPage(f, vx, vy);
      page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity, rotate: degrees(f.r + (ang * 180) / Math.PI) });
    } else {
      const size = o.size ?? (o.layout === 'center' ? 48 : 14);
      const w = font.widthOfTextAtSize(text, size);
      const vy = o.layout === 'center' ? f.vh / 2 - size / 3 : o.layout === 'top' ? f.vh - 30 - size / 2 : 22;
      const [x, y] = toPage(f, (f.vw - w) / 2, vy);
      page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity, rotate: degrees(f.r) });
    }
  }
  return finish(doc, 'Watermark PDF');
}

/** Trim the same margins (in mm) from every page by setting the crop box. */
export async function crop(bytes: Bytes, mm: { top: number; right: number; bottom: number; left: number }): Promise<Bytes> {
  const k = 72 / 25.4;
  const doc = await load(bytes);
  for (const p of doc.getPages()) {
    const { width, height } = p.getSize();
    const l = mm.left * k, r = mm.right * k, t = mm.top * k, b = mm.bottom * k;
    if (l + r >= width - 10 || t + b >= height - 10) throw new Error('The margins are bigger than the page.');
    p.setCropBox(l, b, width - l - r, height - t - b);
    p.setMediaBox(l, b, width - l - r, height - t - b);
  }
  return finish(doc, 'Crop PDF');
}

/** Pictures (JPEG/PNG bytes) to one PDF. */
export async function imagesToPdf(images: { bytes: Bytes; kind: 'jpg' | 'png' }[], o: { paper: 'a4' | 'letter' | 'fit'; margin: number; orientation: 'auto' | 'portrait' | 'landscape' }): Promise<Bytes> {
  if (!images.length) throw new Error('Add at least one picture.');
  const out = await PDFDocument.create();
  const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;
  for (const im of images) {
    const img = im.kind === 'png' ? await out.embedPng(im.bytes) : await out.embedJpg(im.bytes);
    let size: [number, number];
    if (o.paper === 'fit') size = [img.width * 0.75, img.height * 0.75];
    else {
      const [pw, ph] = PAPER[o.paper];
      const land = o.orientation === 'landscape' || (o.orientation === 'auto' && img.width > img.height);
      size = land ? [ph, pw] : [pw, ph];
    }
    const page = out.addPage(size);
    const m = o.paper === 'fit' ? 0 : o.margin;
    const s = Math.min((size[0] - 2 * m) / img.width, (size[1] - 2 * m) / img.height);
    const w = img.width * s, h = img.height * s;
    page.drawImage(img, { x: (size[0] - w) / 2, y: (size[1] - h) / 2, width: w, height: h });
  }
  return finish(out, 'JPG to PDF');
}

/** A PDF built from page pictures (compress and grayscale render pages first, then call this). Sizes in points. */
export async function pdfFromPageImages(pages: { jpeg: Bytes; w: number; h: number }[], tool: string): Promise<Bytes> {
  const out = await PDFDocument.create();
  for (const p of pages) {
    const img = await out.embedJpg(p.jpeg);
    const page = out.addPage([p.w, p.h]);
    page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
  }
  return finish(out, tool);
}

export interface SignOptions { pages: 'last' | 'first' | 'all' | number[]; pos: Corner | 'custom'; widthPct: number; x?: number; y?: number; date?: string }
/** Stamp a signature picture (PNG with transparency) on the chosen pages. x/y (0-1, from the top-left) are used for pos 'custom'. */
export async function sign(bytes: Bytes, png: Bytes, o: SignOptions): Promise<Bytes> {
  const doc = await load(bytes);
  const img = await doc.embedPng(png);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const all = doc.getPages();
  const idx = o.pages === 'last' ? [all.length - 1] : o.pages === 'first' ? [0] : o.pages === 'all' ? all.map((_, i) => i) : o.pages;
  for (const i of idx) {
    const page = all[i];
    if (!page) continue;
    const f = frame(page);
    const w = (f.vw * Math.max(5, Math.min(60, o.widthPct))) / 100, h = (w * img.height) / img.width, m = 36;
    let vx: number, vy: number;
    if (o.pos === 'custom') { vx = (o.x ?? 0.7) * f.vw - w / 2; vy = f.vh - (o.y ?? 0.85) * f.vh - h / 2; }
    else {
      vx = o.pos.endsWith('center') ? (f.vw - w) / 2 : o.pos.endsWith('right') ? f.vw - w - m : m;
      vy = o.pos.startsWith('bottom') ? m + (o.date ? 12 : 0) : f.vh - h - m;
    }
    const [x, y] = toPage(f, vx, vy);
    page.drawImage(img, { x, y, width: w, height: h, rotate: degrees(f.r) });
    if (o.date) {
      const t = latin(o.date), size = 8;
      const [tx, ty] = toPage(f, vx + (w - font.widthOfTextAtSize(t, size)) / 2, vy - 10);
      page.drawText(t, { x: tx, y: ty, size, font, color: rgb(0.25, 0.27, 0.32), rotate: degrees(f.r) });
    }
  }
  return finish(doc, 'Sign PDF');
}

/* ---------- a tiny ZIP writer (stored, no compression) so split / PDF-to-image results download as one file ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Bytes): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zip(files: { name: string; bytes: Bytes }[]): Bytes {
  const enc = new TextEncoder();
  const parts: Bytes[] = [], central: Bytes[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), size = f.bytes.length;
    const head = new Uint8Array(30 + name.length), v = new DataView(head.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint32(14, crc, true); v.setUint32(18, size, true); v.setUint32(22, size, true); v.setUint16(26, name.length, true);
    head.set(name, 30);
    const cen = new Uint8Array(46 + name.length), c = new DataView(cen.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true); cen.set(name, 46);
    parts.push(head, f.bytes); central.push(cen);
    offset += head.length + size;
  }
  const cenSize = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cenSize, true); e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cenSize + 22);
  let p = 0;
  for (const x of [...parts, ...central, end]) { out.set(x, p); p += x.length; }
  return out;
}

/* ---------- more one-job tools (29 Nov, round 2) ---------- */

/** Rebuild a damaged PDF: read it as leniently as pdf-lib allows and write a fresh file with a new cross-reference table.
 *  Throws if pdf-lib cannot read it at all; the UI then falls back to re-drawing the pages from pdf.js. */
export async function repair(bytes: Bytes): Promise<Bytes> {
  let src: PDFDocument;
  try { src = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false }); }
  catch { throw new Error('REPAIR_FALLBACK'); }
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, src.getPageIndices());
  pages.forEach((p) => out.addPage(p));
  if (!out.getPageCount()) throw new Error('REPAIR_FALLBACK');
  return finish(out, 'Repair PDF');
}

/** Reverse the page order. */
export async function reverse(bytes: Bytes): Promise<Bytes> {
  const n = await pageCount(bytes);
  return pick(bytes, Array.from({ length: n }, (_, i) => n - 1 - i), 'Reverse PDF');
}

/** Insert blank pages (same size as the page next to them): at the end, at the start, after a page, or after every page. */
export async function addBlank(bytes: Bytes, o: { where: 'end' | 'start' | 'after' | 'every'; after?: number; count?: number }): Promise<Bytes> {
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const n = src.getPageCount(), count = Math.max(1, Math.min(50, o.count ?? 1));
  const copied = await out.copyPages(src, src.getPageIndices());
  const blank = (ref: { getSize(): { width: number; height: number } }) => { const s = ref.getSize(); for (let k = 0; k < count; k++) out.addPage([s.width, s.height]); };
  if (o.where === 'start') blank(copied[0]!);
  copied.forEach((p, i) => {
    out.addPage(p);
    if (o.where === 'every' || (o.where === 'after' && i === Math.min(n - 1, Math.max(0, (o.after ?? 1) - 1)))) blank(p);
  });
  if (o.where === 'end') blank(copied[n - 1]!);
  return finish(out, 'Add blank page');
}

/** Blank pages have no content stream and cannot be embedded; give them an empty one. */
function ensureContents(doc: PDFDocument) {
  for (const p of doc.getPages()) if (!p.node.Contents()) p.drawRectangle({ x: 0, y: 0, width: 0.01, height: 0.01, opacity: 0 });
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55], legal: [612, 1008] } as const;
export type PaperSize = keyof typeof SIZES;

/** Fit every page onto the chosen paper size (keeps proportions, centred). */
export async function resize(bytes: Bytes, paper: PaperSize, orientation: 'auto' | 'portrait' | 'landscape' = 'auto'): Promise<Bytes> {
  const src = await load(bytes);
  ensureContents(src);
  const out = await PDFDocument.create();
  const embedded = await out.embedPages(src.getPages());
  src.getPages().forEach((p, i) => {
    const e = embedded[i]!, r = ((p.getRotation().angle % 360) + 360) % 360;
    const w0 = r === 90 || r === 270 ? e.height : e.width, h0 = r === 90 || r === 270 ? e.width : e.height;
    const [pw, ph] = SIZES[paper];
    const land = orientation === 'landscape' || (orientation === 'auto' && w0 > h0);
    const W = land ? ph : pw, H = land ? pw : ph;
    const s = Math.min(W / w0, H / h0), dw = w0 * s, dh = h0 * s;
    const page = out.addPage([W, H]);
    const x = (W - dw) / 2, y = (H - dh) / 2;
    if (r === 0) page.drawPage(e, { x, y, width: dw, height: dh });
    else if (r === 90) page.drawPage(e, { x: x + dw, y, width: dh, height: dw, rotate: degrees(90) });
    else if (r === 180) page.drawPage(e, { x: x + dw, y: y + dh, width: dw, height: dh, rotate: degrees(180) });
    else page.drawPage(e, { x, y: y + dh, width: dh, height: dw, rotate: degrees(270) });
  });
  return finish(out, 'Resize PDF');
}

/** Several pages on one sheet (2 side by side, or 4 in a grid), on A4. */
export async function nUp(bytes: Bytes, per: 2 | 4, paper: PaperSize = 'a4'): Promise<Bytes> {
  const src = await load(bytes);
  ensureContents(src);
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const [pw, ph] = SIZES[paper];
  const W = per === 2 ? ph : pw, H = per === 2 ? pw : ph;          // 2-up uses a landscape sheet
  const cols = 2, rows = per === 2 ? 1 : 2, gap = 14, m = 20;
  const cw = (W - 2 * m - gap * (cols - 1)) / cols, ch = (H - 2 * m - gap * (rows - 1)) / rows;
  for (let i = 0; i < pages.length; i += per) {
    const sheet = out.addPage([W, H]);
    for (let k = 0; k < per && i + k < pages.length; k++) {
      const e = pages[i + k]!, c = k % cols, r = Math.floor(k / cols);
      const s = Math.min(cw / e.width, ch / e.height), dw = e.width * s, dh = e.height * s;
      const x = m + c * (cw + gap) + (cw - dw) / 2, y = H - m - (r + 1) * ch - r * gap + (ch - dh) / 2;
      sheet.drawRectangle({ x: x - 0.5, y: y - 0.5, width: dw + 1, height: dh + 1, borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 0.5 });
      sheet.drawPage(e, { x, y, width: dw, height: dh });
    }
  }
  return finish(out, 'N-up PDF');
}

export interface Meta { title: string; author: string; subject: string; keywords: string }
export async function readMeta(bytes: Bytes): Promise<Meta> {
  const d = await load(bytes);
  return { title: d.getTitle() ?? '', author: d.getAuthor() ?? '', subject: d.getSubject() ?? '', keywords: d.getKeywords() ?? '' };
}
export async function writeMeta(bytes: Bytes, m: Meta): Promise<Bytes> {
  const d = await load(bytes);
  d.setTitle(m.title); d.setAuthor(m.author); d.setSubject(m.subject);
  d.setKeywords(m.keywords.split(',').map((k) => k.trim()).filter(Boolean));
  d.setModificationDate(new Date());
  return d.save({ useObjectStreams: true });
}
