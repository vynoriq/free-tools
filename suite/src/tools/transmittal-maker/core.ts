import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';

export interface DocLine { docNo: string; rev: string; title: string; format: string; copies: number }
export interface Transmittal {
  number: string; date: string; project: string; company: string;
  from: string; to: string; attention: string; purpose: string; respondBy: string; remarks: string;
  docs: DocLine[];
}

export const PURPOSES = ['For Approval', 'For Review / Comment', 'For Information', 'For Construction', 'For Tender', 'As Built', 'For Record'];
export const FORMATS = ['PDF', 'Native (DWG / RVT)', 'Hard copy', 'PDF + Native'];

/** "PRJ01-ABC-ZZ-01-DR-A-1001_P02 Ground floor plan.pdf" → number, revision and the rest as a title. */
export function parseDocName(file: string): { docNo: string; rev: string; title: string } {
  const base = file.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  const m = base.match(/^([A-Z0-9]+(?:[-_.][A-Z0-9]+){2,})(?:[\s_-]+(?:rev(?:ision)?[\s._-]*)?([PCA]\d{2}|R\d{1,2}|Rev\s?\d{1,2}|\d{2}|[A-Z]))?(?:[\s_-]+(.+))?$/i);
  if (m && m[1]) {
    let docNo = m[1], rev = (m[2] ?? '').toUpperCase().replace(/\s/g, '');
    if (!rev) { const r = docNo.match(/^(.*)[_-]((?:[PCA]\d{2})|(?:R\d{1,2}))$/i); if (r) { docNo = r[1]!; rev = r[2]!.toUpperCase(); } }
    return { docNo, rev, title: (m[3] ?? '').replace(/[_]+/g, ' ').trim() };
  }
  return { docNo: base, rev: '', title: '' };
}

/** Next number after the last one used: TR-0007 → TR-0008, keeping the prefix and the width. */
export function nextTransmittalNo(last: string | null, prefix = 'TR-'): string {
  const m = last?.match(/^(.*?)(\d+)$/);
  if (!m) return `${prefix}0001`;
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2]!.length, '0')}`;
}

export function latin(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  for (const para of latin(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(t, size) <= max) line = t;
      else {
        if (line) out.push(line);
        let w = word;
        while (font.widthOfTextAtSize(w, size) > max && w.length > 1) { let k = w.length; while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > max) k--; out.push(w.slice(0, k)); w = w.slice(k); }
        line = w;
      }
    }
    out.push(line);
  }
  return out.length ? out : [''];
}

/** A4 transmittal PDF with the document table and signature boxes. */
export async function transmittalPdf(t: Transmittal): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 40;
  const ink = rgb(0.08, 0.1, 0.16), muted = rgb(0.42, 0.45, 0.52), line = rgb(0.8, 0.82, 0.87), band = rgb(0.94, 0.95, 0.97), accent = rgb(0.1, 0.55, 0.6);
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const text = (s: string, x: number, yy: number, size = 9, f = font, color = ink) => page.drawText(latin(s), { x, y: yy, size, font: f, color });

  const head = (first: boolean) => {
    page.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 3, color: accent });
    y -= 26;
    text(t.company || 'Company', M, y, 11, bold);
    text('DOCUMENT TRANSMITTAL', W - M - bold.widthOfTextAtSize('DOCUMENT TRANSMITTAL', 15), y - 2, 15, bold);
    y -= 16;
    text(t.project || '', M, y, 9, font, muted);
    text(first ? `No. ${t.number}` : `No. ${t.number} (continued)`, W - M - bold.widthOfTextAtSize(`No. ${t.number}${first ? '' : ' (continued)'}`, 10), y, 10, bold);
    y -= 18;
  };
  head(true);

  // Details grid
  const rows: [string, string, string, string][] = [
    ['Transmittal No.', t.number, 'Date', t.date],
    ['From', t.from, 'To', t.to],
    ['Attention', t.attention, 'Purpose', t.purpose],
    ['Project', t.project, 'Response required by', t.respondBy || '-'],
  ];
  const colW = (W - 2 * M) / 2;
  for (const [k1, v1, k2, v2] of rows) {
    const l1 = wrap(v1 || '-', font, 9.5, colW - 110), l2 = wrap(v2 || '-', font, 9.5, colW - 110);
    const hh = Math.max(l1.length, l2.length) * 12 + 10;
    page.drawRectangle({ x: M, y: y - hh, width: W - 2 * M, height: hh, borderColor: line, borderWidth: 0.6 });
    page.drawLine({ start: { x: M + colW, y }, end: { x: M + colW, y: y - hh }, color: line, thickness: 0.6 });
    text(k1, M + 6, y - 14, 8, bold, muted); l1.forEach((l, i) => text(l, M + 106, y - 14 - i * 12, 9.5));
    text(k2, M + colW + 6, y - 14, 8, bold, muted); l2.forEach((l, i) => text(l, M + colW + 106, y - 14 - i * 12, 9.5));
    y -= hh;
  }
  y -= 18;
  text('We send you the following documents:', M, y, 10, bold);
  y -= 10;

  const cols = [{ k: 'No', w: 26 }, { k: 'Document number', w: 170 }, { k: 'Rev', w: 36 }, { k: 'Title', w: 175 }, { k: 'Format', w: 62 }, { k: 'Copies', w: 46 }];
  const tableHead = () => {
    page.drawRectangle({ x: M, y: y - 18, width: W - 2 * M, height: 18, color: band });
    let x = M; for (const c of cols) { text(c.k, x + 4, y - 12.5, 8, bold, muted); x += c.w; }
    y -= 18;
  };
  tableHead();
  t.docs.forEach((d, i) => {
    const cells = [String(i + 1), d.docNo || '-', d.rev || '-', d.title || '-', d.format || '-', String(d.copies || 1)];
    const lines = cells.map((c, j) => wrap(c, j === 1 ? bold : font, 8.5, cols[j]!.w - 8));
    const hh = Math.max(...lines.map((l) => l.length)) * 11 + 8;
    if (y - hh < M + 150) { page = doc.addPage([W, H]); y = H - M; head(false); tableHead(); }
    let x = M;
    lines.forEach((ls, j) => { ls.forEach((l, k) => text(l, x + 4, y - 12 - k * 11, 8.5, j === 1 ? bold : font)); x += cols[j]!.w; });
    y -= hh;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, color: line, thickness: 0.5 });
  });
  if (!t.docs.length) { text('No documents listed.', M + 4, y - 14, 9, font, muted); y -= 22; }
  text(`${t.docs.length} document${t.docs.length === 1 ? '' : 's'}, ${t.docs.reduce((s, d) => s + (d.copies || 1), 0)} cop${t.docs.reduce((s, d) => s + (d.copies || 1), 0) === 1 ? 'y' : 'ies'}`, M, y - 14, 8.5, font, muted);
  y -= 30;

  if (t.remarks.trim()) {
    const rl = wrap(t.remarks, font, 9, W - 2 * M - 12);
    if (y - rl.length * 12 - 30 < M + 110) { page = doc.addPage([W, H]); y = H - M; head(false); }
    text('Remarks', M, y, 9, bold, muted); y -= 14;
    rl.forEach((l) => { text(l, M, y, 9); y -= 12; });
    y -= 10;
  }
  if (y < M + 110) { page = doc.addPage([W, H]); y = H - M; head(false); }
  // Signature boxes
  const bw = (W - 2 * M - 14) / 2, bh = 86;
  [['Sent by', M], ['Received by', M + bw + 14]].forEach(([label, x]) => {
    const xx = x as number;
    page.drawRectangle({ x: xx, y: y - bh, width: bw, height: bh, borderColor: line, borderWidth: 0.8 });
    text(label as string, xx + 8, y - 15, 9, bold);
    ['Name', 'Signature', 'Date'].forEach((f, i) => {
      text(f, xx + 8, y - 36 - i * 20, 8, font, muted);
      page.drawLine({ start: { x: xx + 62, y: y - 38 - i * 20 }, end: { x: xx + bw - 10, y: y - 38 - i * 20 }, color: line, thickness: 0.6 });
    });
  });
  doc.getPages().forEach((p, i, all) => {
    p.drawText(latin(`${t.number}  -  page ${i + 1} of ${all.length}`), { x: M, y: 22, size: 7.5, font, color: muted });
    p.drawText('Made with Vynoriq Transmittal Maker - vynoriq.com/tools', { x: W - M - font.widthOfTextAtSize('Made with Vynoriq Transmittal Maker - vynoriq.com/tools', 7.5), y: 22, size: 7.5, font, color: muted });
  });
  doc.setTitle(`Transmittal ${t.number}`);
  doc.setProducer('Vynoriq Transmittal Maker');
  return doc.save();
}
