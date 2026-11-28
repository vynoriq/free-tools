import { degrees, PDFDocument, rgb, StandardFonts, type PDFPage } from 'pdf-lib';

export type Rot = 0 | 90 | 180 | 270;

/** A file the user added: a PDF, or a JPEG/PNG picture (other picture types are turned into JPEG first). */
export interface Source { id: string; name: string; kind: 'pdf' | 'jpg' | 'png'; bytes: Uint8Array; pages: number }
/** One page in the output, in order. */
export interface PageRef { id: string; src: string; index: number; rotate: Rot }

export interface BuildOptions {
  /** Add "Page n of N" (or just n) at the bottom. */
  numbers?: { style: 'n' | 'n-of-N'; start: number; pos: 'center' | 'right' };
  /** Diagonal text across every page. */
  watermark?: { text: string; opacity: number };
  /** Paper size for picture pages. */
  imagePaper?: 'a4' | 'fit';
}

const A4: [number, number] = [595.28, 841.89];

export function rotateBy(r: Rot, by: 90 | -90): Rot {
  return (((r + by) % 360) + 360) % 360 as Rot;
}

/** Move the item at `from` to `to` (both indexes in the current list). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, x!);
  return out;
}

/** Parse "1-3, 5, 8-" style page lists into 0-based indexes, in the order written. */
export function parseRanges(text: string, count: number): number[] {
  const out: number[] = [];
  for (const raw of text.split(/[,;\s]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)?\s*-\s*(\d+)?$/);
    if (m) {
      const a = m[1] ? Number(m[1]) : 1, b = m[2] ? Number(m[2]) : count;
      const step = a <= b ? 1 : -1;
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) if (i >= 1 && i <= count) out.push(i - 1);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= count) out.push(n - 1);
    } else throw new Error(`"${part}" is not a page number or range.`);
  }
  return out;
}

function fitInto(w: number, h: number, boxW: number, boxH: number, margin: number) {
  const s = Math.min((boxW - 2 * margin) / w, (boxH - 2 * margin) / h, 1.5);
  const dw = w * s, dh = h * s;
  return { x: (boxW - dw) / 2, y: (boxH - dh) / 2, w: dw, h: dh };
}

/** Make one PDF from the pages in `pages`, in order. */
export async function buildPdf(sources: ReadonlyMap<string, Source>, pages: readonly PageRef[], opt: BuildOptions = {}): Promise<Uint8Array> {
  if (!pages.length) throw new Error('There are no pages to save.');
  const out = await PDFDocument.create();
  const loaded = new Map<string, PDFDocument>();
  for (const p of pages) {
    const s = sources.get(p.src);
    if (!s) throw new Error('A page points to a file that was removed.');
    if (s.kind === 'pdf') {
      let doc = loaded.get(s.id);
      if (!doc) { doc = await PDFDocument.load(s.bytes, { ignoreEncryption: true }); loaded.set(s.id, doc); }
      const [cp] = await out.copyPages(doc, [p.index]);
      const page = out.addPage(cp!);
      page.setRotation(degrees((page.getRotation().angle + p.rotate) % 360));
    } else {
      const img = s.kind === 'png' ? await out.embedPng(s.bytes) : await out.embedJpg(s.bytes);
      const landscape = img.width > img.height;
      const size: [number, number] = opt.imagePaper === 'fit' ? [img.width * 0.75, img.height * 0.75] : landscape ? [A4[1], A4[0]] : A4;
      const page = out.addPage(size);
      const f = opt.imagePaper === 'fit' ? { x: 0, y: 0, w: size[0], h: size[1] } : fitInto(img.width, img.height, size[0], size[1], 24);
      page.drawImage(img, { x: f.x, y: f.y, width: f.w, height: f.h });
      if (p.rotate) page.setRotation(degrees(p.rotate));
    }
  }
  if (opt.numbers || opt.watermark?.text.trim()) {
    const font = await out.embedFont(StandardFonts.Helvetica);
    const bold = await out.embedFont(StandardFonts.HelveticaBold);
    const all = out.getPages();
    all.forEach((page, i) => {
      if (opt.watermark?.text.trim()) watermark(page, latin(opt.watermark.text), bold, opt.watermark.opacity);
      if (opt.numbers) {
        const n = opt.numbers.start + i, total = opt.numbers.start + all.length - 1;
        number(page, opt.numbers.style === 'n' ? String(n) : `Page ${n} of ${total}`, font, opt.numbers.pos);
      }
    });
  }
  out.setProducer('Vynoriq PDF Studio');
  out.setCreator('Vynoriq PDF Studio (vynoriq.com/tools)');
  return out.save({ useObjectStreams: true });
}

/** Text drawn in the page's visible (rotated) frame. */
function visibleFrame(page: PDFPage) {
  const { width, height } = page.getSize();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  return { r, vw: r === 90 || r === 270 ? height : width, vh: r === 90 || r === 270 ? width : height, width, height };
}
/** Map a point in the visible frame (origin bottom-left) to page space. */
function toPage(f: ReturnType<typeof visibleFrame>, x: number, y: number): [number, number] {
  switch (f.r) {
    case 90: return [f.width - y, x];
    case 180: return [f.width - x, f.height - y];
    case 270: return [y, f.height - x];
    default: return [x, y];
  }
}
function number(page: PDFPage, text: string, font: Awaited<ReturnType<PDFDocument['embedFont']>>, pos: 'center' | 'right') {
  const f = visibleFrame(page);
  const size = 9, w = font.widthOfTextAtSize(text, size);
  const vx = pos === 'center' ? (f.vw - w) / 2 : f.vw - w - 28, vy = 18;
  const [x, y] = toPage(f, vx, vy);
  page.drawText(text, { x, y, size, font, color: rgb(0.25, 0.27, 0.32), rotate: degrees(f.r) });
}
function watermark(page: PDFPage, text: string, font: Awaited<ReturnType<PDFDocument['embedFont']>>, opacity: number) {
  const f = visibleFrame(page);
  const diag = Math.hypot(f.vw, f.vh);
  const size = Math.max(18, Math.min(96, (diag * 0.7) / Math.max(1, font.widthOfTextAtSize(text, 1))));
  const w = font.widthOfTextAtSize(text, size);
  const ang = Math.atan2(f.vh, f.vw);
  const vx = f.vw / 2 - (Math.cos(ang) * w) / 2 + (Math.sin(ang) * size) / 3;
  const vy = f.vh / 2 - (Math.sin(ang) * w) / 2 - (Math.cos(ang) * size) / 3;
  const [x, y] = toPage(f, vx, vy);
  page.drawText(text, { x, y, size, font, color: rgb(0.85, 0.15, 0.2), opacity: Math.max(0.05, Math.min(0.6, opacity)), rotate: degrees(f.r + (ang * 180) / Math.PI) });
}

/** Standard PDF fonts only cover Latin-1. */
export function latin(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

/** A PDF made only of page pictures (used by "Make smaller"). Sizes are in PDF points. */
export async function pdfFromJpegs(pages: { jpeg: Uint8Array; w: number; h: number }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const p of pages) {
    const img = await out.embedJpg(p.jpeg);
    const page = out.addPage([p.w, p.h]);
    page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
  }
  out.setProducer('Vynoriq PDF Studio');
  return out.save({ useObjectStreams: true });
}

export function sniffKind(name: string, bytes: Uint8Array): Source['kind'] | 'other' {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  return /\.pdf$/i.test(name) ? 'pdf' : 'other';
}
