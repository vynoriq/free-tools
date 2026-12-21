import { PDFDocument, PDFHexString, PDFName, PDFOperator, PDFOperatorNames, PDFNumber, PDFRef, PDFString, StandardFonts, TextRenderingMode, beginText, endText, popGraphicsState, pushGraphicsState, rgb, degrees, setFontAndSize, setTextMatrix, setTextRenderingMode, showText, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { FILLABLE, strokeOf, type Markup, type Project, type Pt } from './types';
import { circlePath, fsOf, noteBox, displayToPdf, rectPath, shapePath, stampBox, stampLines, stampScale, tagCenter, toSvgD, TAG_R } from './geometry';
import { symbolSolid, symbolText } from './symbols';
import { removeMarkupAnnots, writeAnnotations } from './annots';
import { labelAnchor, quantityLine, quantityPlain, sheetQuantity, takeoff, unitColumns } from './measure';
import { KIND_LABEL, STATUS_LABEL, describe, hiddenLayers, latin1, layerName, repliesLine } from './project';

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

interface PageMap { rotate: number; box: { x: number; y: number; width: number; height: number } }

/**
 * 2.1 Arabic (and any other script): the standard PDF fonts only cover Latin. Text that needs more is drawn by the
 * browser (which joins Arabic letters and orders right-to-left text correctly) and placed in the PDF as a sharp image.
 * The app passes `raster`; without it (tests, servers) such text falls back to '?' as before.
 * Returned sizes are in PDF points; base = top of the image to the first baseline.
 */
export type Rasterize = (text: string, size: number, color: string, bold: boolean, maxWidth?: number) => Promise<{ png: Uint8Array; w: number; h: number; base: number }>;
interface TextImg { img: PDFImage; w: number; h: number; base: number }
export const needsShaping = (s: string): boolean => /[^\x00-\xff\u2018\u2019\u201c\u201d\u2013\u2014\u2026]/.test(s);
class Texts {
  private map = new Map<string, TextImg>();
  constructor(private doc: PDFDocument, private raster?: Rasterize) {}
  private key(t: string, size: number, color: string, bold: boolean, maxW?: number) { return `${size}|${color}|${bold ? 1 : 0}|${maxW ?? ''}|${t}`; }
  async need(t: string, size: number, color: string, bold: boolean, maxW?: number): Promise<TextImg | null> {
    if (!this.raster || !needsShaping(t) || !t.trim()) return null;
    const k = this.key(t, size, color, bold, maxW);
    if (!this.map.has(k)) {
      try { const r = await this.raster(t, size, color, bold, maxW); this.map.set(k, { img: await this.doc.embedPng(r.png), w: r.w, h: r.h, base: r.base }); } catch { return null; }
    }
    return this.map.get(k) ?? null;
  }
  get(t: string, size: number, color: string, bold: boolean, maxW?: number): TextImg | null { return this.map.get(this.key(t, size, color, bold, maxW)) ?? null; }
}
let TX: Texts | null = null;

/*
 * Selectable text over the pictures: an invisible text layer (like a scanned PDF after OCR). A Unicode font with
 * a ToUnicode map lets every PDF reader select, copy and search the words, while the picture above shows them
 * with joined Arabic letters. The font is not embedded because the layer is never painted.
 */
const uniFont = new WeakMap<PDFDocument, PDFRef>();
function unicodeFont(doc: PDFDocument): PDFRef {
  let ref = uniFont.get(doc);
  if (ref) return ref;
  const ranges: string[] = [];
  for (let hi = 0; hi < 256; hi++) { const h2 = hi.toString(16).padStart(2, '0'); ranges.push(`<${h2}00> <${h2}ff> <${h2}00>`); }
  const blocks: string[] = [];
  for (let i = 0; i < ranges.length; i += 100) { const part = ranges.slice(i, i + 100); blocks.push(`${part.length} beginbfrange\n${part.join('\n')}\nendbfrange`); }
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /PlanMark-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
  const toUni = doc.context.register(doc.context.flateStream(cmap));
  const fd = doc.context.register(doc.context.obj({ Type: 'FontDescriptor', FontName: 'PlanMarkUnicode', Flags: 32, FontBBox: [0, -250, 1000, 900], ItalicAngle: 0, Ascent: 900, Descent: -250, CapHeight: 700, StemV: 80 } as never));
  const cid = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'PlanMarkUnicode', CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: fd, DW: 1000, CIDToGIDMap: 'Identity' } as never));
  ref = doc.context.register(doc.context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'PlanMarkUnicode', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUni } as never));
  uniFont.set(doc, ref);
  return ref;
}
/**
 * PDF text is stored in the order it is drawn (left to right); readers put right-to-left words back in reading order.
 * So Arabic runs are written reversed, and in a right-to-left line the runs themselves go right to left.
 * Numbers and Latin words inside keep their own order.
 */
export function visualOrder(text: string): string {
  const RTL = /[֐-׿؀-ٟ٪-ۯۺ-ࣿיִ-﷿ﹰ-﻿]/;
  const LTR = /[A-Za-z0-9٠-٩۰-۹À-ɏ]/;
  const runs: { rtl: boolean | null; s: string }[] = [];
  for (const ch of text) {
    const k = RTL.test(ch) ? true : LTR.test(ch) ? false : null;
    const last = runs[runs.length - 1];
    if (!last) runs.push({ rtl: k, s: ch });
    else if (k === null || last.rtl === k) last.s += ch;
    else if (last.rtl === null) { last.rtl = k; last.s += ch; }
    else runs.push({ rtl: k, s: ch });
  }
  // Spaces at the edges of a run sit between runs, not inside them.
  const parts: { rtl: boolean | null; s: string }[] = [];
  for (const r of runs) {
    const m = r.s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
    if (m[1]) parts.push({ rtl: null, s: m[1] });
    if (m[2]) parts.push({ rtl: r.rtl, s: m[2] });
    if (m[3]) parts.push({ rtl: null, s: m[3] });
  }
  runs.splice(0, runs.length, ...parts);
  const firstStrong = runs.find((r) => r.rtl !== null)?.rtl ?? false;
  // Reverse letters, but keep each mark (harakat, tanween) with the letter it sits on.
  const MARK = /[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۤۧۨ-ۭ]/;
  const rev = (t: string) => { const cl: string[] = []; for (const ch of t) { if (MARK.test(ch) && cl.length) cl[cl.length - 1] += ch; else cl.push(ch); } return cl.reverse().join(''); };
  const out = runs.map((r) => (r.rtl ? rev(r.s) : r.s));
  return firstStrong ? out.reverse().join('') : out.join('');
}
const pageFontName = new WeakMap<object, PDFName>();
/** Invisible, selectable copy of `text`, its baseline at (x, y), stretched to `w` points. */
function invisibleText(page: PDFPage, text: string, x: number, y: number, w: number, size: number, rotate: number) {
  const vis = visualOrder(text);
  const units: number[] = [];
  for (let i = 0; i < vis.length; i++) units.push(vis.charCodeAt(i));
  if (!units.length || !(w > 0)) return;
  let name = pageFontName.get(page.node);
  if (!name) { name = page.node.newFontDictionary('PMU', unicodeFont(page.doc)); pageFontName.set(page.node, name); }
  const th = (rotate * Math.PI) / 180, c = Math.cos(th), s2 = Math.sin(th);
  const hexs = units.map((u) => u.toString(16).padStart(4, '0')).join('');
  page.pushOperators(
    pushGraphicsState(), beginText(), setFontAndSize(name, size), setTextRenderingMode(TextRenderingMode.Invisible),
    PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [PDFNumber.of(Math.max(1, (w / (units.length * size)) * 100))]),
    setTextMatrix(c, s2, -s2, c, x, y), showText(PDFHexString.of(hexs)), endText(), popGraphicsState(),
  );
}

/** Every line drawMarkup will write for a markup, so the Arabic ones can be drawn by the browser first. */
async function prepareMarkupText(m: Markup) {
  if (!TX) return;
  const FS = fsOf(m);
  if (m.kind === 'text' || noteBox(m)) for (const l of (m.text ?? '').split('\n')) await TX.need(l, FS, m.color, false);
  if (m.kind === 'stamp') for (const l of stampLines(m)) await TX.need(l.text, l.size, m.color, l === stampLines(m)[0]);
  const t = m.kind === 'symbol' ? symbolText(m) : null;
  if (t) await TX.need(t.text, t.size, m.color, true);
}
/** Write one line at a PDF baseline point: as text, or as the browser-drawn image when it needs shaping. */
function putLine(page: PDFPage, text: string, x: number, y: number, size: number, font: PDFFont, color: string, opacity: number, rotate: number, bold = false) {
  const im = TX?.get(text, size, color, bold);
  if (!im) { page.drawText(latin1(text), { x, y, size, font, color: hex(color), opacity, rotate: degrees(rotate) }); return; }
  const k = im.h - im.base, th = (rotate * Math.PI) / 180;
  page.drawImage(im.img, { x: x + k * Math.sin(th), y: y - k * Math.cos(th), width: im.w, height: im.h, rotate: degrees(rotate), opacity });
  invisibleText(page, text, x, y, im.w, size, rotate);
}
function lineWidth(text: string, size: number, font: PDFFont, color: string, bold = false): number {
  const im = TX?.get(text, size, color, bold);
  return im ? im.w : font.widthOfTextAtSize(latin1(text), size);
}

/**
 * pdf-lib's drawSvgPath flips y, so we hand it (X, -Y) of the PDF point and
 * draw at the origin. Because display→PDF is a rigid map, curves stay exact.
 */
function svgD(m: Markup, map: PageMap, cmds = shapePath(m)): string {
  return toSvgD(cmds, (p: Pt) => { const [x, y] = displayToPdf(p, map.rotate, map.box); return [x, -y]; });
}

function drawMarkup(page: PDFPage, m: Markup, map: PageMap, font: PDFFont, bold: PDFFont, mmPerPt: number | undefined) {
  const color = hex(m.color);
  const opacity = (m.status === 'void' ? 0.35 : 1) * (m.opacity ?? 1);
  const FS = fsOf(m);
  if (m.kind === 'text') {
    const a = m.pts[0];
    if (a) {
      const lines = (m.text ?? '').split('\n');
      lines.forEach((line, i) => {
        const [x, y] = displayToPdf([a[0], a[1] + i * FS * 1.25], map.rotate, map.box);
        putLine(page, line, x, y, FS, font, m.color, opacity, map.rotate);
      });
    }
  } else if (m.kind === 'symbol') {
    const d = svgD(m, map);
    if (d) page.drawSvgPath(d, { x: 0, y: 0, borderColor: color, borderWidth: strokeOf(m), borderOpacity: opacity, ...(m.fill ? { color, opacity: opacity * 0.14 } : {}) });
    const sol = symbolSolid(m);
    if (sol.length) page.drawSvgPath(svgD(m, map, sol), { x: 0, y: 0, color, opacity, borderWidth: 0 });
    const t = symbolText(m);
    if (t) {
      const w = lineWidth(t.text, t.size, bold, m.color, true);
      const [x, y] = displayToPdf([t.x - w / 2, t.y + t.size * 0.35], map.rotate, map.box);
      putLine(page, t.text, x, y, t.size, bold, m.color, opacity, map.rotate, true);
    }
  } else {
    const d = svgD(m, map);
    if (m.kind === 'highlight') {
      if (d) page.drawSvgPath(d, { x: 0, y: 0, color, opacity: opacity * 0.32, borderWidth: 0 });
    } else {
      const fill = m.kind === 'area' || (m.fill && FILLABLE.includes(m.kind)) ? { color, opacity: opacity * 0.14 } : m.kind === 'count' ? { color, opacity: opacity * 0.35 } : m.kind === 'callout' ? { color: rgb(1, 1, 1), opacity: 0.92 * opacity } : {};
      if (d) page.drawSvgPath(d, { x: 0, y: 0, borderColor: color, borderWidth: strokeOf(m), borderOpacity: opacity, ...(m.dash ? { borderDashArray: [6, 4] } : {}), ...fill });
    }
  }
  const nb = noteBox(m);
  if (nb) {
    const b = nb;
    if (m.kind === 'cloud') page.drawSvgPath(svgD(m, map, rectPath(b)), { x: 0, y: 0, color: rgb(1, 1, 1), opacity: 0.92 * opacity, borderColor: color, borderWidth: strokeOf(m), borderOpacity: opacity });
    (m.text ?? '').split('\n').forEach((line, i) => {
      const [x, y] = displayToPdf([b.x + 6, b.y + 4 + FS * (i + 0.85) * 1.25 - FS * 0.2], map.rotate, map.box);
      putLine(page, line, x, y, FS, font, m.color, opacity, map.rotate);
    });
  }
  if (m.kind === 'stamp') {
    const b = stampBox(m);
    let y = b.y + 5 * stampScale(m);
    for (const [i, l] of stampLines(m).entries()) {
      y += l.size * 1.1;
      const title = i === 0, f = title ? bold : font;
      const w = lineWidth(l.text, l.size, f, m.color, title);
      const [x, yy] = displayToPdf([b.x + (b.w - w) / 2, y], map.rotate, map.box);
      putLine(page, l.text, x, yy, l.size, f, m.color, opacity, map.rotate, title);
      y += l.size * 0.2;
    }
  }
  const q = sheetQuantity(m, mmPerPt);
  if (q) {
    // Standard fonts have no reliable superscript two, so "m²" is drawn as m + a raised small 2.
    const plain = latin1(q.unit === 'deg' ? q.text : quantityPlain(q));
    const squared = / (m|ft)2$/.test(plain);
    const label = squared ? plain.slice(0, -1) : plain;
    const size = 9, sup = size * 0.62;
    const w = bold.widthOfTextAtSize(label, size) + (squared ? bold.widthOfTextAtSize('2', sup) + 0.5 : 0);
    const [ax, ay] = labelAnchor(m);
    const lx = m.kind === 'count' ? ax : ax - w / 2;
    const bg = rectPath({ x: lx - 3, y: ay - size, w: w + 6, h: size + 4 });
    page.drawSvgPath(svgD(m, map, bg), { x: 0, y: 0, color: rgb(1, 1, 1), opacity: 0.9 * opacity, borderWidth: 0 });
    const [tx, ty] = displayToPdf([lx, ay], map.rotate, map.box);
    page.drawText(label, { x: tx, y: ty, size, font: bold, color, opacity, rotate: degrees(map.rotate) });
    if (squared) {
      const [sx, sy] = displayToPdf([lx + bold.widthOfTextAtSize(label, size) + 0.5, ay - size * 0.38], map.rotate, map.box);
      page.drawText('2', { x: sx, y: sy, size: sup, font: bold, color, opacity, rotate: degrees(map.rotate) });
    }
  }
  // Numbered tag.
  const [cx, cy] = tagCenter(m);
  page.drawSvgPath(svgD(m, map, circlePath(cx, cy, TAG_R)), { x: 0, y: 0, color, opacity, borderWidth: 0 });
  const label = String(m.n);
  const size = label.length > 2 ? 6.5 : 8;
  const w = bold.widthOfTextAtSize(label, size);
  const [tx, ty] = displayToPdf([cx - w / 2, cy + size * 0.36], map.rotate, map.box);
  page.drawText(label, { x: tx, y: ty, size, font: bold, color: rgb(1, 1, 1), opacity, rotate: degrees(map.rotate) });
}

/** 2.0: a sticky-note comment at each markup tag, so other PDF readers list the review comments too. */
function addComment(doc: PDFDocument, page: PDFPage, m: Markup, map: PageMap) {
  const [cx, cy] = tagCenter(m);
  const [x, y] = displayToPdf([cx, cy], map.rotate, map.box);
  const c = parseInt(m.color.slice(1), 16);
  const body = [describe(m), ...(m.replies ?? []).map((r) => `${r.author || 'Reviewer'} (${r.date}): ${r.text}`)].filter(Boolean).join('\n\n');
  const d = m.date.replace(/-/g, '');
  const annot = doc.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: [x - 8, y - 8, x + 8, y + 8], Name: 'Comment', F: 4, Open: false,
    C: [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255],
    Contents: PDFHexString.fromText(body || `${KIND_LABEL[m.kind]} ${m.n}`),
    T: PDFHexString.fromText(m.author || 'PlanMark'),
    Subj: PDFHexString.fromText(`${m.n} ${KIND_LABEL[m.kind]} - ${STATUS_LABEL[m.status]}`),
    M: PDFString.of(`D:${d}000000`), CreationDate: PDFString.of(`D:${d}000000`),
  });
  page.node.addAnnot(doc.context.register(annot));
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) <= width) { line = tryLine; continue; }
      if (line) out.push(line);
      // Very long single word: hard cut.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > width) k--;
        out.push(w.slice(0, k)); w = w.slice(k);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

/** "12.5 m2" to "12.5 m²" (the standard PDF fonts do have ² and ³). */
const units = (s: string) => s.replace(/\b(m|ft)([23])\b/g, (_, u: string, n: string) => u + (n === '2' ? '²' : '³'));

/** Append the markup log as A4 landscape pages. */
async function addLog(doc: PDFDocument, p: Project, font: PDFFont, bold: PDFFont, appIcon?: Uint8Array) {
  const mark = appIcon ? await doc.embedPng(appIcon).catch(() => null) : null;
  const W = 842, H = 595, M = 36;
  const netBy = W - 2 * M - (34 + 40 + 52 + 310 + 80 + 74 + 70);
  const cols = [
    { k: 'No', w: 34 }, { k: 'Sheet', w: 40 }, { k: 'Type', w: 52 }, { k: 'Description of change', w: 310 }, { k: 'Quantity', w: 80 },
    { k: 'Status', w: 74 }, { k: 'By', w: netBy }, { k: 'Date', w: 70 },
  ];
  const ink = rgb(0.07, 0.09, 0.15), muted = rgb(0.4, 0.44, 0.52), line = rgb(0.82, 0.84, 0.88);
  const rows = [...p.markups].sort((a, b) => a.n - b.n);
  const firstPage = doc.getPageCount();
  let page = doc.addPage([W, H]);
  let y = H - M;
  const header = (first: boolean) => {
    page.drawText('Markup log', { x: M, y: y - 16, size: 16, font: bold, color: ink });
    const meta = latin1(`${p.drawing}${p.rev ? `  Rev ${p.rev}` : ''}  -  ${rows.length} markup${rows.length === 1 ? '' : 's'}  -  exported ${new Date().toISOString().slice(0, 10)}`);
    page.drawText(meta, { x: M, y: y - 32, size: 9, font, color: muted });
    if (!first) page.drawText('(continued)', { x: W - M - 50, y: y - 16, size: 9, font, color: muted });
    y -= 52;
    let x = M;
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0.94, 0.95, 0.97) });
    for (const c of cols) { page.drawText(c.k, { x: x + 4, y, size: 8.5, font: bold, color: ink }); x += c.w; }
    y -= 20;
  };
  header(true);
  if (rows.length === 0) page.drawText('No markups.', { x: M + 4, y: y - 4, size: 9, font, color: muted });
  for (const m of rows) {
    const rep = repliesLine(m);
    const cells = [
      String(m.n), String(m.page), KIND_LABEL[m.kind], latin1((describe(m) || '-') + (rep ? `\nComments: ${rep}` : '') + (m.layer ? `\nLayer: ${layerName(m)}` : '')), latin1(units(quantityLine(m, p.scales[String(m.page)]) || '-')),
      STATUS_LABEL[m.status], latin1(m.author || '-'), m.date,
    ];
    const rawDesc = (describe(m) || '-') + (rep ? `\nComments: ${rep}` : '') + (m.layer ? `\nLayer: ${layerName(m)}` : '');
    const imgs = await Promise.all([3, 6].map((ci) => { const t = ci === 3 ? rawDesc : m.author || '-'; return TX && needsShaping(t) ? TX.need(t, 8.5, '#111827', false, cols[ci]!.w - 8) : Promise.resolve(null); }));
    const cellImg = (i: number) => (i === 3 ? imgs[0] : i === 6 ? imgs[1] : null) ?? null;
    const wrapped = cells.map((c, i) => (cellImg(i) ? [] : wrap(c, font, 8.5, cols[i]!.w - 8)));
    const hgt = Math.max(...wrapped.map((l) => l.length * 11 + 8), ...[3, 6].map((i) => (cellImg(i)?.h ?? 0) + 6));
    if (y - hgt < M + 20) { page = doc.addPage([W, H]); y = H - M; header(false); }
    let x = M;
    wrapped.forEach((lines, i) => {
      const ci = cellImg(i);
      if (ci) {
        page.drawImage(ci.img, { x: x + 4, y: y + 6.5 - ci.h, width: ci.w, height: ci.h });
        invisibleText(page, (i === 3 ? rawDesc : m.author || '-').replace(/\s+/g, ' '), x + 4, y, ci.w, 8.5, 0);
      }
      lines.forEach((l, j) => page.drawText(l, { x: x + 4, y: y - j * 11, size: 8.5, font: i === 0 ? bold : font, color: i === 0 ? hex(m.color) : ink }));
      x += cols[i]!.w;
    });
    y -= hgt;
    page.drawLine({ start: { x: M, y: y + 9 }, end: { x: W - M, y: y + 9 }, thickness: 0.5, color: line });
  }
  const own = doc.getPages().slice(firstPage);
  own.forEach((pg, i) => {
    if (mark) pg.drawImage(mark, { x: M, y: M - 18, width: 14, height: 14 });
    pg.drawText('Made with Vynoriq PlanMark, vynoriq.com/tools/planmark', { x: mark ? M + 19 : M, y: M - 14, size: 7.5, font, color: muted });
    const t = `Page ${i + 1} of ${own.length}`;
    pg.drawText(t, { x: W - M - font.widthOfTextAtSize(t, 7.5), y: M - 14, size: 7.5, font, color: muted });
  });
}

/** Take-off totals as an A4 landscape page (2.0, used by the summary PDF). */
function addTakeoffPage(doc: PDFDocument, p: Project, font: PDFFont, bold: PDFFont) {
  const rows = takeoff(p.markups, (m) => p.scales[String(m.page)]);
  if (!rows.length) return;
  const W = 842, H = 595, M = 36, u = unitColumns();
  const page = doc.addPage([W, H]);
  const ink = rgb(0.07, 0.09, 0.15), muted = rgb(0.4, 0.44, 0.52);
  page.drawText('Take-off summary', { x: M, y: H - M - 16, size: 16, font: bold, color: ink });
  page.drawText(latin1(`${p.drawing}${p.rev ? `  Rev ${p.rev}` : ''}  -  void markups left out`), { x: M, y: H - M - 32, size: 9, font, color: muted });
  const cols = [['Group', 260], ['Items', 60], [u.len[1], 100], [u.area[1], 100], [u.vol[1], 100], ['Count (nr)', 80], ['No scale', 70]] as const;
  let y = H - M - 70, x = M;
  page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0.94, 0.95, 0.97) });
  for (const [k, w] of cols) { page.drawText(units(k), { x: x + 4, y, size: 9, font: bold, color: ink }); x += w; }
  y -= 22;
  const f = (v: number, d: number) => (v ? (v / d).toFixed(2) : '-');
  for (const r of rows) {
    if (y < M + 20) break;
    const cells = [latin1(r.group || 'Not grouped'), String(r.items), f(r.length, u.len[0]), f(r.area, u.area[0]), f(r.volume, u.vol[0]), r.count ? String(r.count) : '-', r.unscaled ? String(r.unscaled) : '-'];
    x = M;
    cells.forEach((c, i) => { page.drawText(c.slice(0, 60), { x: x + 4, y, size: 9, font: i === 0 ? bold : font, color: ink }); x += cols[i]![1]; });
    y -= 18;
    page.drawLine({ start: { x: M, y: y + 9 }, end: { x: W - M, y: y + 9 }, thickness: 0.5, color: rgb(0.82, 0.84, 0.88) });
  }
}

export interface ExportOptions {
  includeLog?: boolean; includeVoid?: boolean;
  /** 2.0: leave out markups on hidden layers (default true). */
  visibleOnly?: boolean;
  /** 2.0: add a sticky-note comment per markup that other PDF readers list. */
  comments?: boolean;
  /** 2.0: attach the clean drawing and the markups so PlanMark can reopen them for editing. */
  editable?: boolean;
  /** 2.1: write markups as real PDF annotations (editable in Acrobat, Bluebeam and other readers) instead of flattening them. */
  annotations?: boolean;
  /** 2.1: remove markup annotations the PDF already had (they were read into PlanMark). */
  replaceExisting?: boolean;
  /** 2.1: draws text the standard fonts cannot (Arabic, Urdu, …); supplied by the browser app. */
  raster?: Rasterize;
  /** PNG of the PlanMark icon for the footer of the log pages. */
  icon?: Uint8Array;
}

/** Writing into a protected PDF gives a damaged file, so say so instead. */
export const PROTECTED = 'This drawing is password-protected, so markups cannot be written into it. Export the Summary PDF or Excel list, or open an unprotected copy of the drawing.';
export const ATTACH_ORIGINAL = 'planmark-original.pdf';
export const ATTACH_MARKUPS = 'planmark-markups.json';

export async function exportMarkedPdf(original: ArrayBuffer | Uint8Array, p: Project, opt: ExportOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { ignoreEncryption: true, updateMetadata: false });
  if (doc.isEncrypted) throw new Error(PROTECTED);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  TX = new Texts(doc, opt.raster);
  const hid = opt.visibleOnly === false ? new Set<string>() : hiddenLayers(p);
  const shown = p.markups.filter((m) => !hid.has(layerName(m)));
  for (const m of shown) await prepareMarkupText(m);
  if (opt.replaceExisting) removeMarkupAnnots(doc);
  const out = shown.filter((m) => (m.status !== 'void' || opt.includeVoid) && pages[m.page - 1]);
  const mapOf = (n: number) => { const pg = pages[n - 1]!; return { rotate: pg.getRotation().angle, box: pg.getCropBox() }; };
  if (opt.annotations) {
    writeAnnotations(doc, out, (scratch, m) => drawMarkup(scratch, m, mapOf(m.page), font, bold, p.scales[String(m.page)]));
  } else {
    for (const m of out) {
      const page = pages[m.page - 1]!, map = mapOf(m.page);
      drawMarkup(page, m, map, font, bold, p.scales[String(m.page)]);
      if (opt.comments) addComment(doc, page, m, map);
    }
  }
  if (opt.includeLog !== false) await addLog(doc, { ...p, markups: shown }, font, bold, opt.icon);
  TX = null;
  if (opt.editable) {
    const orig = original instanceof Uint8Array ? original : new Uint8Array(original);
    await doc.attach(orig.slice(), ATTACH_ORIGINAL, { mimeType: 'application/pdf', description: 'The drawing without markups (PlanMark)' });
    await doc.attach(new TextEncoder().encode(JSON.stringify(p)), ATTACH_MARKUPS, { mimeType: 'application/json', description: 'PlanMark markups, to keep editing' });
  }
  doc.setProducer('Vynoriq PlanMark 2.0');
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of(opt.editable ? 'UseAttachments' : 'UseNone'));
  return doc.save();
}

/** 2.0: a short PDF report of the markups list and take-off totals, without the drawing. */
export async function exportSummaryPdf(p: Project, opt: { visibleOnly?: boolean; raster?: Rasterize; icon?: Uint8Array } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  TX = new Texts(doc, opt.raster);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const hid = opt.visibleOnly === false ? new Set<string>() : hiddenLayers(p);
  const q = { ...p, markups: p.markups.filter((m) => !hid.has(layerName(m))) };
  await addLog(doc, q, font, bold, opt.icon);
  addTakeoffPage(doc, q, font, bold);
  TX = null;
  doc.setCreator('Vynoriq PlanMark');
  doc.setTitle(latin1(`Markup summary ${p.drawing}${p.rev ? ` Rev ${p.rev}` : ''}`));
  doc.setProducer('Vynoriq PlanMark 2.0');
  return doc.save();
}
