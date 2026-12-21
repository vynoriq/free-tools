/**
 * 2.1: markups as real PDF annotations and XFDF, both ways.
 *
 * - writeAnnotations: every markup becomes a standard PDF annotation (Square, Circle, Polygon, PolyLine, Line,
 *   Ink, FreeText, Stamp) with its own appearance, so Acrobat, Bluebeam and other PDF programs can select,
 *   move, edit and reply to it. The full PlanMark markup rides along in a private /PlanMark key, so PlanMark
 *   reopens it exactly.
 * - readAnnotations: reads markup annotations made by any PDF program back into PlanMark markups.
 * - xfdf / parseXfdf: the XML exchange format Acrobat and Bluebeam use to import and export markups.
 */
import { PDFArray, PDFContentStream, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, type PDFObject, type PDFPage } from 'pdf-lib';
import { COLORS, type Markup, type Project, type Pt, type Reply } from './types';
import { bounds, boxFrom, displayToPdf, ellipsePts, fsOf, markupBox, pdfToDisplay, shapePath, TAG_R, tagCenter, type Box } from './geometry';
import { SYMBOLS, symbolDef } from './symbols';
import { describe, KIND_LABEL, newId, parseProject, today } from './project';
import { labelAnchor } from './measure';

export interface PageMap { rotate: number; box: { x: number; y: number; width: number; height: number } }

/** A markup annotation in PDF space, independent of how it is stored (PDF dictionary or XFDF). */
export interface RawAnnot {
  subtype: 'Square' | 'Circle' | 'Polygon' | 'PolyLine' | 'Line' | 'Ink' | 'FreeText' | 'Stamp' | 'Text' | 'Highlight';
  page: number;
  rect: [number, number, number, number];
  vertices?: number[];
  line?: [number, number, number, number];
  ink?: number[][];
  le?: [string, string];
  cloudy?: boolean;
  /** Rectangle differences: how far the shape sits inside rect (left, bottom, right, top). */
  rd?: [number, number, number, number];
  color?: string;
  fill?: string;
  width?: number;
  dash?: boolean;
  opacity?: number;
  contents?: string;
  author?: string;
  subject?: string;
  name?: string;
  date?: string;
  irt?: string;
  /** Exact PlanMark markup (JSON) when the annotation was written by PlanMark. */
  pm?: string;
}

const flat = (pts: readonly Pt[]) => pts.flatMap(([x, y]) => [round(x), round(y)]);
const round = (v: number) => Math.round(v * 100) / 100;
const hexOf = (rgb: number[]) => `#${rgb.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const rgbOf = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => round(v * 1000) / 1000); };
const pdfDate = (d: string) => `D:${d.replace(/-/g, '')}000000`;
const isoDate = (d: string | undefined) => { const m = d?.match(/^D?:?(\d{4})(\d{2})(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : today(); };

/** Box (display units) that holds the markup with its number tag and quantity label. */
function fullBox(m: Markup): Box {
  const b = markupBox(m), [tx, ty] = tagCenter(m);
  const pts: Pt[] = [[b.x, b.y], [b.x + b.w, b.y + b.h], [tx - TAG_R, ty - TAG_R], [tx + TAG_R, ty + TAG_R]];
  if (['length', 'area', 'count', 'polylength', 'perimeter', 'angle'].includes(m.kind) || m.showLen) { const [lx, ly] = labelAnchor(m); pts.push([lx - 50, ly - 12], [lx + 60, ly + 6]); }
  const r = bounds(pts);
  return { x: r.x - 4, y: r.y - 4, w: r.w + 8, h: r.h + 8 };
}
function rectOf(b: Box, map: PageMap): [number, number, number, number] {
  const c = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map((p) => displayToPdf(p as unknown as Pt, map.rotate, map.box));
  return [round(Math.min(...c.map((p) => p[0]))), round(Math.min(...c.map((p) => p[1]))), round(Math.max(...c.map((p) => p[0]))), round(Math.max(...c.map((p) => p[1])))];
}

const rdOf = (outer: number[], inner: number[]): [number, number, number, number] =>
  [round(inner[0]! - outer[0]!), round(inner[1]! - outer[1]!), round(outer[2]! - inner[2]!), round(outer[3]! - inner[3]!)];

/** Sample a path's commands into points (for symbols and ink). */
function sample(m: Markup): Pt[][] {
  const out: Pt[][] = []; let cur: Pt[] = []; let last: Pt = [0, 0];
  for (const c of shapePath(m)) {
    if (c.c === 'M') { if (cur.length > 1) out.push(cur); cur = [c.p]; last = c.p; }
    else if (c.c === 'L') { cur.push(c.p); last = c.p; }
    else if (c.c === 'Q') { for (let t = 0.25; t <= 1; t += 0.25) { const u = 1 - t; cur.push([u * u * last[0] + 2 * u * t * c.k[0] + t * t * c.p[0], u * u * last[1] + 2 * u * t * c.k[1] + t * t * c.p[1]]); } last = c.p; }
    else if (c.c === 'C') { for (let t = 0.2; t <= 1.001; t += 0.2) { const u = 1 - t; cur.push([u ** 3 * last[0] + 3 * u * u * t * c.k1[0] + 3 * u * t * t * c.k2[0] + t ** 3 * c.p[0], u ** 3 * last[1] + 3 * u * u * t * c.k1[1] + 3 * u * t * t * c.k2[1] + t ** 3 * c.p[1]]); } last = c.p; }
    else if (c.c === 'Z' && cur.length) { cur.push(cur[0]!); }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** The standard annotation(s) for one markup, in PDF space. Replies become Text annotations in reply to it. */
export function annotSpecs(m: Markup, map: PageMap): RawAnnot[] {
  const P = (pts: readonly Pt[]) => flat(pts.map((p) => displayToPdf(p, map.rotate, map.box)));
  const [a, b] = [m.pts[0] ?? [0, 0], m.pts[1] ?? m.pts[0] ?? [0, 0]] as [Pt, Pt];
  const base = {
    page: m.page, rect: rectOf(fullBox(m), map), color: m.color, width: m.kind === 'highlight' ? 0 : m.w ?? (m.kind === 'pen' ? 1.6 : 1.4),
    dash: m.dash, opacity: m.kind === 'highlight' ? 0.32 * (m.opacity ?? 1) : m.opacity, author: m.author, name: m.id, date: pdfDate(m.date),
    subject: m.kind === 'symbol' ? `Symbol: ${symbolDef(m.symbol).label}` : KIND_LABEL[m.kind], contents: describe(m), pm: JSON.stringify(m),
    fill: m.kind === 'highlight' || m.kind === 'area' || m.fill ? m.color : undefined,
  };
  let main: RawAnnot;
  switch (m.kind) {
    case 'rect': case 'highlight': main = { ...base, subtype: 'Square', rd: rdOf(base.rect, rectOf(boxFrom(a, b), map)) }; break;
    case 'ellipse': main = { ...base, subtype: 'Circle', rd: rdOf(base.rect, rectOf(boxFrom(a, b), map)) }; break;
    case 'cloud':
      if (m.cloud === 'poly') main = { ...base, subtype: 'Polygon', vertices: P(m.pts), cloudy: true };
      else if (m.cloud === 'ellipse') main = { ...base, subtype: 'Polygon', vertices: P(ellipsePts(boxFrom(a, b), (m.arc ?? 9) * 2)), cloudy: true };
      else main = { ...base, subtype: 'Square', cloudy: true, rd: rdOf(base.rect, rectOf(boxFrom(a, b), map)) };
      break;
    case 'polygon': case 'area': case 'perimeter': main = { ...base, subtype: 'Polygon', vertices: P(m.pts) }; break;
    case 'polyline': case 'polylength': case 'angle': main = { ...base, subtype: 'PolyLine', vertices: P(m.pts) }; break;
    case 'line': case 'length': main = { ...base, subtype: 'Line', line: P([a, b]) as [number, number, number, number] }; break;
    case 'arrow': main = { ...base, subtype: 'Line', line: P([a, b]) as [number, number, number, number], le: ['None', 'OpenArrow'] }; break;
    case 'pen': main = { ...base, subtype: 'Ink', ink: [P(m.pts)] }; break;
    case 'count': main = { ...base, subtype: 'Ink', ink: m.pts.map((p) => P(sample({ ...m, pts: [p] })[0] ?? [p])) }; break;
    case 'symbol': main = { ...base, subtype: 'Stamp' }; break;
    case 'stamp': main = { ...base, subtype: 'Stamp', contents: m.text ?? '' }; break;
    case 'text': case 'callout': main = { ...base, subtype: 'FreeText', contents: m.text ?? '' }; break;
  }
  const replies: RawAnnot[] = (m.replies ?? []).map((r, i) => ({
    subtype: 'Text', page: m.page, rect: [main.rect[0], main.rect[3] - 16, main.rect[0] + 16, main.rect[3]], color: m.color,
    author: r.author, contents: r.text, date: pdfDate(r.date), irt: m.id, name: `${m.id}-r${i}`, subject: 'Reply',
  }));
  return [main, ...replies];
}

/* ---------- writing into a PDF ---------- */
type Draw = (page: PDFPage, m: Markup) => void;

/** Remove the markup annotations a PDF already has (used after they were read into PlanMark, so nothing is doubled). */
export function removeMarkupAnnots(doc: PDFDocument): number {
  let n = 0;
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    const keep: PDFObject[] = [];
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i);
      const d = annots.lookupMaybe(i, PDFDict);
      const st = d?.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString().slice(1);
      if (st && READABLE.includes(st as RawAnnot['subtype'] | 'Popup')) { n++; continue; }
      keep.push(ref);
    }
    page.node.set(PDFName.of('Annots'), doc.context.obj(keep));
  }
  return n;
}
const READABLE = ['Square', 'Circle', 'Polygon', 'PolyLine', 'Line', 'Ink', 'FreeText', 'Stamp', 'Text', 'Highlight', 'Popup'] as const;

/**
 * Add every markup as an editable annotation. `draw` paints one markup the way the flattened export does;
 * it is run on a scratch page and the result becomes the annotation's appearance.
 */
export function writeAnnotations(doc: PDFDocument, ms: readonly Markup[], draw: Draw): number {
  const pages = doc.getPages();
  let count = 0;
  for (const m of ms) {
    const page = pages[m.page - 1]; if (!page) continue;
    const map: PageMap = { rotate: page.getRotation().angle, box: page.getCropBox() };
    const specs = annotSpecs(m, map);
    // Appearance: draw on a scratch page, take its drawing operators as a form XObject.
    const scratch = doc.addPage([10, 10]);
    draw(scratch, m);
    const cs = (scratch as unknown as { contentStream?: PDFContentStream }).contentStream;
    const ops = cs ? (cs as unknown as { operators: unknown[] }).operators : [];
    const res = scratch.node.Resources();
    doc.removePage(doc.getPageCount() - 1);
    const main = specs[0]!;
    const apDict = doc.context.obj({ Type: "XObject", Subtype: "Form", BBox: main.rect, ...(res ? { Resources: res } : {}) } as never) as unknown as PDFDict;
    const apRef = doc.context.register(PDFContentStream.of(apDict, ops as never));
    let parentRef: PDFRef | null = null;
    for (const sp of specs) {
      const dict = annotDict(doc, sp, sp === main ? apRef : null, parentRef);
      const ref = doc.context.register(dict);
      if (sp === main) parentRef = ref;
      addToPage(doc, page, ref);
      count++;
    }
  }
  return count;
}
function addToPage(doc: PDFDocument, page: PDFPage, ref: PDFRef) {
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (annots) annots.push(ref); else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
}
function annotDict(doc: PDFDocument, a: RawAnnot, ap: PDFRef | null, parent: PDFRef | null): PDFDict {
  const o: Record<string, unknown> = {
    Type: 'Annot', Subtype: a.subtype, Rect: a.rect, F: 4,
    C: a.color ? rgbOf(a.color) : undefined,
    CA: a.opacity !== undefined && a.opacity < 1 ? a.opacity : undefined,
    BS: a.subtype === 'Text' ? undefined : { Type: 'Border', W: a.width ?? 1, S: a.dash ? 'D' : 'S', ...(a.dash ? { D: [6, 4] } : {}) },
    IC: a.fill && ['Square', 'Circle', 'Polygon', 'Line', 'PolyLine'].includes(a.subtype) ? rgbOf(a.fill) : undefined,
    BE: a.cloudy ? { S: 'C', I: 1 } : undefined,
    RD: a.rd,
    Vertices: a.vertices, L: a.line, InkList: a.ink, LE: a.le,
    Contents: a.contents ? PDFHexString.fromText(a.contents) : undefined,
    T: a.author ? PDFHexString.fromText(a.author) : undefined,
    Subj: a.subject ? PDFHexString.fromText(a.subject) : undefined,
    NM: a.name ? PDFString.of(a.name) : undefined,
    M: a.date ? PDFString.of(a.date) : undefined, CreationDate: a.date ? PDFString.of(a.date) : undefined,
    AP: ap ? { N: ap } : undefined,
    IRT: parent ?? undefined, RT: parent ? 'R' : undefined, Name: a.subtype === 'Text' ? 'Comment' : undefined,
    DA: a.subtype === 'FreeText' ? PDFString.of(`/Helv 11 Tf ${a.color ? rgbOf(a.color).join(' ') : '1 0 0'} rg`) : undefined,
    PlanMark: a.pm ? PDFHexString.fromText(a.pm) : undefined,
  };
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return doc.context.obj(o as never) as unknown as PDFDict;
}

/* ---------- reading from a PDF ---------- */
const num = (d: PDFDict, k: string) => d.lookupMaybe(PDFName.of(k), PDFNumber)?.asNumber();
const nums = (d: PDFDict, k: string): number[] | undefined => {
  const a = d.lookupMaybe(PDFName.of(k), PDFArray); if (!a) return undefined;
  const out: number[] = []; for (let i = 0; i < a.size(); i++) { const v = a.lookupMaybe(i, PDFNumber); if (v) out.push(v.asNumber()); }
  return out;
};
const text = (d: PDFDict, k: string): string | undefined => {
  const v = d.lookup(PDFName.of(k));
  return v instanceof PDFHexString || v instanceof PDFString ? v.decodeText() : undefined;
};

/** Every markup annotation in the PDF, in PDF space. Links, form fields and popups are skipped. */
export function readRawAnnots(doc: PDFDocument): { raws: RawAnnot[]; maps: PageMap[] } {
  const raws: RawAnnot[] = [], maps: PageMap[] = [];
  doc.getPages().forEach((page, pi) => {
    maps.push({ rotate: page.getRotation().angle, box: page.getCropBox() });
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) return;
    const names = new Map<string, string>();
    for (let i = 0; i < annots.size(); i++) {
      const d = annots.lookupMaybe(i, PDFDict); if (!d) continue;
      const st = d.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString().slice(1) as RawAnnot['subtype'] | undefined;
      if (!st || !READABLE.includes(st) || (st as string) === 'Popup') continue;
      const ref = annots.get(i);
      const name = text(d, 'NM') || (ref instanceof PDFRef ? `ref${ref.objectNumber}` : `a${pi}-${i}`);
      if (ref instanceof PDFRef) names.set(`${ref.objectNumber}`, name);
      const rect = nums(d, 'Rect') ?? [0, 0, 0, 0];
      const c = nums(d, 'C'), ic = nums(d, 'IC');
      const bs = d.lookupMaybe(PDFName.of('BS'), PDFDict), be = d.lookupMaybe(PDFName.of('BE'), PDFDict);
      const ink = d.lookupMaybe(PDFName.of('InkList'), PDFArray);
      const le = d.lookupMaybe(PDFName.of('LE'), PDFArray);
      const irt = d.get(PDFName.of('IRT'));
      raws.push({
        subtype: st, page: pi + 1, rect: [Math.min(rect[0]!, rect[2]!), Math.min(rect[1]!, rect[3]!), Math.max(rect[0]!, rect[2]!), Math.max(rect[1]!, rect[3]!)],
        vertices: nums(d, 'Vertices'), line: nums(d, 'L') as RawAnnot['line'], rd: nums(d, 'RD') as RawAnnot['rd'],
        ink: ink ? Array.from({ length: ink.size() }, (_, k) => { const g = ink.lookupMaybe(k, PDFArray); return g ? Array.from({ length: g.size() }, (_, j) => g.lookupMaybe(j, PDFNumber)?.asNumber() ?? 0) : []; }) : undefined,
        le: le && le.size() === 2 ? [le.lookupMaybe(0, PDFName)?.asString().slice(1) ?? 'None', le.lookupMaybe(1, PDFName)?.asString().slice(1) ?? 'None'] : undefined,
        cloudy: be?.lookupMaybe(PDFName.of('S'), PDFName)?.asString() === '/C',
        color: c && c.length >= 3 ? hexOf(c) : undefined, fill: ic && ic.length >= 3 ? hexOf(ic) : undefined,
        width: bs ? num(bs, 'W') : undefined, dash: bs?.lookupMaybe(PDFName.of('S'), PDFName)?.asString() === '/D',
        opacity: num(d, 'CA'), contents: text(d, 'Contents'), author: text(d, 'T'), subject: text(d, 'Subj'), name,
        date: text(d, 'M') ?? text(d, 'CreationDate'), irt: irt instanceof PDFRef ? `#${irt.objectNumber}` : undefined, pm: text(d, 'PlanMark'),
      });
    }
    for (const r of raws) if (r.page === pi + 1 && r.irt?.startsWith('#')) r.irt = names.get(r.irt.slice(1)) ?? r.irt;
  });
  return { raws, maps };
}

/** Turn annotations (from a PDF or XFDF) into PlanMark markups, numbered after `startN`. Replies join their markup. */
export function rawToMarkups(raws: readonly RawAnnot[], maps: readonly PageMap[], startN: number, pageCount: number): Markup[] {
  const out: Markup[] = [];
  const byName = new Map<string, Markup>();
  let n = startN;
  for (const r of raws) {
    if (r.subtype === 'Text' && r.irt) continue;
    const map = maps[r.page - 1]; if (!map || r.page > pageCount) continue;
    if (r.pm) {
      try {
        const back = parseProject(JSON.stringify({ app: 'vynoriq-redline', markups: [JSON.parse(r.pm)] }), pageCount).markups[0];
        if (back) { const m = { ...back, n: n++, replies: undefined }; out.push(m); byName.set(r.name ?? m.id, m); continue; }
      } catch { /* fall through to the standard fields */ }
    }
    const D = (x: number, y: number): Pt => { const [u, v] = pdfToDisplay([x, y], map.rotate, map.box); return [round(u), round(v)]; };
    const pairs = (a: number[] = []) => Array.from({ length: Math.floor(a.length / 2) }, (_, i) => D(a[i * 2]!, a[i * 2 + 1]!));
    const rr = r.rd && r.rd.length === 4 && (r.subtype === 'Square' || r.subtype === 'Circle') ? [r.rect[0] + r.rd[0], r.rect[1] + r.rd[1], r.rect[2] - r.rd[2], r.rect[3] - r.rd[3]] : r.rect;
    const corners = (): [Pt, Pt] => { const p = [D(rr[0]!, rr[1]!), D(rr[2]!, rr[3]!)]; return [[Math.min(p[0]![0], p[1]![0]), Math.min(p[0]![1], p[1]![1])], [Math.max(p[0]![0], p[1]![0]), Math.max(p[0]![1], p[1]![1])]]; };
    const subj = (r.subject ?? '').toLowerCase();
    const base: Markup = {
      id: newId(), n: n++, kind: 'rect', page: r.page, pts: corners(), note: '', color: r.color && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : COLORS[0],
      status: 'open', author: r.author ?? '', date: isoDate(r.date), source: 'manual', rev: '',
      ...(r.width !== undefined && r.width > 0 && r.width <= 12 ? { w: r.width } : {}), ...(r.dash ? { dash: true } : {}),
      ...(r.opacity !== undefined && r.opacity >= 0.1 && r.opacity < 1 ? { opacity: r.opacity } : {}),
      ...(r.fill ? { fill: true } : {}),
    };
    const note = (r.contents ?? '').trim();
    let m: Markup | null = null;
    switch (r.subtype) {
      case 'Square': m = r.cloudy ? { ...base, kind: 'cloud', cloud: 'rect', fill: undefined, note } : subj.includes('highlight') || (r.opacity !== undefined && r.opacity < 0.5 && r.fill) ? { ...base, kind: 'highlight', opacity: undefined, fill: undefined, note } : { ...base, kind: 'rect', note }; break;
      case 'Highlight': m = { ...base, kind: 'highlight', note }; break;
      case 'Circle': m = r.cloudy ? { ...base, kind: 'cloud', cloud: 'ellipse', note } : { ...base, kind: 'ellipse', note }; break;
      case 'Polygon': {
        const pts = pairs(r.vertices); if (pts.length < 3) break;
        m = r.cloudy ? { ...base, kind: 'cloud', cloud: 'poly', pts, note } : subj.includes('area') ? { ...base, kind: 'area', pts, note, fill: undefined } : subj.includes('perimeter') ? { ...base, kind: 'perimeter', pts, note, fill: undefined } : { ...base, kind: 'polygon', pts, note };
        break;
      }
      case 'PolyLine': { const pts = pairs(r.vertices); if (pts.length < 2) break; m = { ...base, kind: subj.includes('length') ? 'polylength' : 'polyline', pts, note, fill: undefined }; break; }
      case 'Line': {
        if (!r.line) break;
        const pts = pairs(r.line);
        const arrowEnd = r.le && r.le[0] !== 'None' && r.le[1] === 'None';
        m = { ...base, kind: r.le?.some((x) => x !== 'None') ? 'arrow' : subj.includes('length') ? 'length' : 'line', pts: arrowEnd ? [pts[1]!, pts[0]!] : pts, note, fill: undefined };
        break;
      }
      case 'Ink': { const strokes = (r.ink ?? []).map(pairs).filter((s) => s.length > 1); if (!strokes.length) break; m = { ...base, kind: 'pen', pts: strokes.reduce((a, s) => (s.length > a.length ? s : a)), note, fill: undefined }; break; }
      case 'FreeText': { const [tl] = corners(); m = { ...base, kind: 'text', pts: [[tl[0] + 2, tl[1] + fsOf({}) + 2]], text: note || ' ', note: '', fill: undefined }; break; }
      case 'Stamp': {
        const [tl, br] = corners();
        const sym = subj.startsWith('symbol:') ? SYMBOLS.find((x) => x.label.toLowerCase() === subj.slice(7).trim()) : undefined;
        m = sym ? { ...base, kind: 'symbol', symbol: sym.id, pts: [tl, br], note, fill: undefined } : { ...base, kind: 'stamp', pts: [tl], text: note || (r.subject ?? 'STAMP').toUpperCase(), note: '', fill: undefined };
        break;
      }
      case 'Text': { const [tl] = corners(); m = { ...base, kind: 'text', pts: [[tl[0], tl[1] + 11]], text: note.split('\n')[0]?.slice(0, 80) || 'Note', note, fill: undefined }; break; }
    }
    if (!m) { n--; continue; }
    out.push(m);
    if (r.name) byName.set(r.name, m);
  }
  for (const r of raws) {
    if (r.subtype !== 'Text' || !r.irt || !r.contents?.trim()) continue;
    const parent = byName.get(r.irt); if (!parent) continue;
    parent.replies = [...(parent.replies ?? []), { author: r.author ?? '', date: isoDate(r.date), text: r.contents.trim() } satisfies Reply];
  }
  return out;
}

/** Read markups another PDF program saved in this PDF. */
export async function importPdfMarkups(bytes: Uint8Array, startN: number): Promise<{ markups: Markup[]; found: number; fromPlanMark: boolean }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const { raws, maps } = readRawAnnots(doc);
  const ms = rawToMarkups(raws, maps, startN, maps.length);
  return { markups: ms, found: raws.filter((r) => !(r.subtype === 'Text' && r.irt)).length, fromPlanMark: raws.some((r) => !!r.pm) };
}

/* ---------- XFDF ---------- */
const xe = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const XTAG: Record<RawAnnot['subtype'], string> = { Square: 'square', Circle: 'circle', Polygon: 'polygon', PolyLine: 'polyline', Line: 'line', Ink: 'ink', FreeText: 'freetext', Stamp: 'stamp', Text: 'text', Highlight: 'highlight' };

/** XFDF that Acrobat and Bluebeam can import ("Import markups / comments"). `maps` holds each page's rotation and crop box. */
export function xfdf(p: Project, maps: readonly PageMap[], fileName = p.fileName): string {
  const rows: string[] = [];
  for (const m of [...p.markups].sort((a, b) => a.n - b.n)) {
    const map = maps[m.page - 1]; if (!map) continue;
    for (const a of annotSpecs(m, map)) {
      const at: string[] = [`page="${a.page - 1}"`, `rect="${a.rect.join(',')}"`, `name="${xe(a.name ?? '')}"`];
      if (a.color) at.push(`color="${a.color.toUpperCase()}"`);
      if (a.fill && a.subtype !== 'Text') at.push(`interior-color="${a.fill.toUpperCase()}"`);
      if (a.author) at.push(`title="${xe(a.author)}"`);
      if (a.subject) at.push(`subject="${xe(a.subject)}"`);
      if (a.date) at.push(`date="${a.date}"`, `creationdate="${a.date}"`);
      if (a.width !== undefined && a.subtype !== 'Text') at.push(`width="${a.width}"`);
      if (a.opacity !== undefined && a.opacity < 1) at.push(`opacity="${a.opacity}"`);
      if (a.dash) at.push('style="dash"', 'dashes="6,4"');
      if (a.cloudy) at.push('style="cloudy"', 'intensity="1"');
      if (a.rd) at.push(`fringe="${a.rd.join(',')}"`);
      if (a.irt) at.push(`inreplyto="${xe(a.irt)}"`, 'replyType="reply"');
      if (a.line) at.push(`start="${a.line[0]},${a.line[1]}"`, `end="${a.line[2]},${a.line[3]}"`);
      if (a.le) at.push(`head="${a.le[0]}"`, `tail="${a.le[1]}"`);
      if (a.subtype === 'Text') at.push('icon="Comment"');
      const kids: string[] = [];
      if (a.contents) kids.push(`<contents>${xe(a.contents)}</contents>`);
      if (a.vertices) kids.push(`<vertices>${pairsText(a.vertices)}</vertices>`);
      if (a.ink) kids.push(`<inklist>${a.ink.map((g) => `<gesture>${pairsText(g)}</gesture>`).join('')}</inklist>`);
      if (a.subtype === 'FreeText') kids.push(`<defaultappearance>/Helv 11 Tf ${rgbOf(a.color ?? '#e5242b').join(' ')} rg</defaultappearance>`);
      rows.push(`<${XTAG[a.subtype]} ${at.join(' ')}>${kids.join('')}</${XTAG[a.subtype]}>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n<annots>\n${rows.join('\n')}\n</annots>\n<f href="${xe(fileName)}"/>\n</xfdf>\n`;
}
const pairsText = (a: readonly number[]) => Array.from({ length: Math.floor(a.length / 2) }, (_, i) => `${a[i * 2]},${a[i * 2 + 1]}`).join(';');

interface XNode { tag: string; attrs: Record<string, string>; kids: XNode[]; text: string }
/** Small XML reader for XFDF (works in the browser and in tests; no DOM needed). */
export function parseXml(src: string): XNode {
  const root: XNode = { tag: '#root', attrs: {}, kids: [], text: '' };
  const stack = [root];
  const ent = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let mt: RegExpExecArray | null;
  while ((mt = re.exec(src))) {
    const top = stack[stack.length - 1]!;
    if (mt[1] !== undefined) { top.text += mt[1]; continue; }
    if (mt[6] !== undefined) { top.text += ent(mt[6]); continue; }
    if (!mt[3]) continue;
    const tag = mt[3].replace(/^.*:/, '').toLowerCase();
    if (mt[2]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    for (const am of (mt[4] ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[am[1]!.toLowerCase()] = ent(am[2] ?? am[3] ?? '');
    const node: XNode = { tag, attrs, kids: [], text: '' };
    top.kids.push(node);
    if (!mt[5]) stack.push(node);
  }
  return root;
}
const find = (n: XNode, tag: string): XNode | undefined => n.kids.find((k) => k.tag === tag);
const allText = (n: XNode): string => n.text + n.kids.map(allText).join('');
const numList = (s: string | undefined) => (s ?? '').split(/[;,\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);

/** Read an XFDF file (from Acrobat, Bluebeam or PlanMark) into markups. */
export function parseXfdf(src: string, maps: readonly PageMap[], startN: number): Markup[] {
  const root = parseXml(src);
  const x = root.kids.find((k) => k.tag === 'xfdf');
  if (!x) throw new Error('This is not an XFDF markups file.');
  const ann = find(x, 'annots');
  const raws: RawAnnot[] = [];
  const BY: Record<string, RawAnnot['subtype']> = Object.fromEntries(Object.entries(XTAG).map(([k, v]) => [v, k as RawAnnot['subtype']]));
  for (const n of ann?.kids ?? []) {
    const st = BY[n.tag]; if (!st) continue;
    const A = n.attrs, rect = numList(A.rect);
    if (rect.length < 4) continue;
    const contents = find(n, 'contents') ? allText(find(n, 'contents')!) : find(n, 'contents-richtext') ? allText(find(n, 'contents-richtext')!) : undefined;
    const s1 = numList(A.start), e1 = numList(A.end);
    const ink = find(n, 'inklist');
    raws.push({
      subtype: st, page: (Number(A.page) || 0) + 1, rect: [Math.min(rect[0]!, rect[2]!), Math.min(rect[1]!, rect[3]!), Math.max(rect[0]!, rect[2]!), Math.max(rect[1]!, rect[3]!)],
      vertices: find(n, 'vertices') ? numList(allText(find(n, 'vertices')!)) : undefined,
      line: s1.length >= 2 && e1.length >= 2 ? [s1[0]!, s1[1]!, e1[0]!, e1[1]!] : undefined,
      ink: ink ? ink.kids.filter((g) => g.tag === 'gesture').map((g) => numList(allText(g))) : undefined,
      le: A.head || A.tail ? [A.head ?? 'None', A.tail ?? 'None'] : undefined,
      rd: numList(A.fringe).length === 4 ? numList(A.fringe) as RawAnnot['rd'] : undefined,
      cloudy: A.style === 'cloudy', color: A.color?.toLowerCase(), fill: A['interior-color']?.toLowerCase(),
      width: A.width ? Number(A.width) : undefined, dash: A.style === 'dash', opacity: A.opacity ? Number(A.opacity) : undefined,
      contents, author: A.title, subject: A.subject, name: A.name, date: A.date ?? A.creationdate, irt: A.inreplyto,
    });
  }
  return rawToMarkups(raws, maps, startN, maps.length);
}
