import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont, type PDFPage } from 'pdf-lib';
import { FILLABLE, strokeOf, type Markup, type Project, type Pt } from './types';
import { circlePath, noteBox, displayToPdf, rectPath, shapePath, stampBox, stampLines, tagCenter, toSvgD, TAG_R, TEXT_SIZE } from './geometry';
import { labelAnchor, quantity, quantityLine, quantityPlain } from './measure';
import { KIND_LABEL, STATUS_LABEL, describe, latin1 } from './project';

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

interface PageMap { rotate: number; box: { x: number; y: number; width: number; height: number } }

/**
 * pdf-lib's drawSvgPath flips y, so we hand it (X, -Y) of the PDF point and
 * draw at the origin. Because display→PDF is a rigid map, curves stay exact.
 */
function svgD(m: Markup, map: PageMap, cmds = shapePath(m)): string {
  return toSvgD(cmds, (p: Pt) => { const [x, y] = displayToPdf(p, map.rotate, map.box); return [x, -y]; });
}

function drawMarkup(page: PDFPage, m: Markup, map: PageMap, font: PDFFont, bold: PDFFont, mmPerPt: number | undefined) {
  const color = hex(m.color);
  const opacity = m.status === 'void' ? 0.35 : 1;
  if (m.kind === 'text') {
    const a = m.pts[0];
    if (a) {
      const lines = latin1(m.text ?? '').split('\n');
      lines.forEach((line, i) => {
        const [x, y] = displayToPdf([a[0], a[1] + i * TEXT_SIZE * 1.25], map.rotate, map.box);
        page.drawText(line, { x, y, size: TEXT_SIZE, font, color, opacity, rotate: degrees(map.rotate) });
      });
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
    latin1(m.text ?? '').split('\n').forEach((line, i) => {
      const [x, y] = displayToPdf([b.x + 6, b.y + 4 + TEXT_SIZE * (i + 0.85) * 1.25 - TEXT_SIZE * 0.2], map.rotate, map.box);
      page.drawText(line, { x, y, size: TEXT_SIZE, font, color, opacity, rotate: degrees(map.rotate) });
    });
  }
  if (m.kind === 'stamp') {
    const b = stampBox(m);
    let y = b.y + 5;
    for (const l of stampLines(m)) {
      y += l.size * 1.1;
      const f = l.size > 10 ? bold : font;
      const t = latin1(l.text);
      const w = f.widthOfTextAtSize(t, l.size);
      const [x, yy] = displayToPdf([b.x + (b.w - w) / 2, y], map.rotate, map.box);
      page.drawText(t, { x, y: yy, size: l.size, font: f, color, opacity, rotate: degrees(map.rotate) });
      y += l.size * 0.2;
    }
  }
  const q = quantity(m, mmPerPt);
  if (q) {
    // Standard fonts have no reliable superscript two, so "m²" is drawn as m + a raised small 2.
    const plain = latin1(quantityPlain(q));
    const squared = / m2$/.test(plain);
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

/** Append the redline log as A4 landscape pages. */
function addLog(doc: PDFDocument, p: Project, font: PDFFont, bold: PDFFont) {
  const W = 842, H = 595, M = 36;
  const netBy = W - 2 * M - (34 + 40 + 52 + 310 + 80 + 74 + 70);
  const cols = [
    { k: 'No', w: 34 }, { k: 'Sheet', w: 40 }, { k: 'Type', w: 52 }, { k: 'Description of change', w: 310 }, { k: 'Quantity', w: 80 },
    { k: 'Status', w: 74 }, { k: 'By', w: netBy }, { k: 'Date', w: 70 },
  ];
  const ink = rgb(0.07, 0.09, 0.15), muted = rgb(0.4, 0.44, 0.52), line = rgb(0.82, 0.84, 0.88);
  const rows = [...p.markups].sort((a, b) => a.n - b.n);
  let page = doc.addPage([W, H]);
  let y = H - M;
  const header = (first: boolean) => {
    page.drawText('Redline log', { x: M, y: y - 16, size: 16, font: bold, color: ink });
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
    const cells = [
      String(m.n), String(m.page), KIND_LABEL[m.kind], latin1(describe(m) || '-'), quantityLine(m, p.scales[String(m.page)]) || '-',
      STATUS_LABEL[m.status], latin1(m.author || '-'), m.date,
    ];
    const wrapped = cells.map((c, i) => wrap(c, font, 8.5, cols[i]!.w - 8));
    const hgt = Math.max(...wrapped.map((l) => l.length)) * 11 + 8;
    if (y - hgt < M + 20) { page = doc.addPage([W, H]); y = H - M; header(false); }
    let x = M;
    wrapped.forEach((lines, i) => {
      lines.forEach((l, j) => page.drawText(l, { x: x + 4, y: y - j * 11, size: 8.5, font: i === 0 ? bold : font, color: i === 0 ? hex(m.color) : ink }));
      x += cols[i]!.w;
    });
    y -= hgt;
    page.drawLine({ start: { x: M, y: y + 9 }, end: { x: W - M, y: y + 9 }, thickness: 0.5, color: line });
  }
  page.drawText('Made with Vynoriq PlanMark - free and open source - vynoriq.com/tools/planmark', { x: M, y: M - 14, size: 7.5, font, color: muted });
}

export interface ExportOptions { includeLog?: boolean; includeVoid?: boolean }

export async function exportMarkedPdf(original: ArrayBuffer | Uint8Array, p: Project, opt: ExportOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { ignoreEncryption: true, updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  for (const m of p.markups) {
    if (m.status === 'void' && !opt.includeVoid) continue;
    const page = pages[m.page - 1];
    if (!page) continue;
    const crop = page.getCropBox();
    drawMarkup(page, m, { rotate: page.getRotation().angle, box: crop }, font, bold, p.scales[String(m.page)]);
  }
  if (opt.includeLog !== false) addLog(doc, p, font, bold);
  doc.setProducer('Vynoriq PlanMark');
  return doc.save();
}
