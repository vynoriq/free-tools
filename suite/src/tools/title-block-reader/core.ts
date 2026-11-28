/** A piece of text on the page. x, y are 0..1 of the page width/height, y from the top. */
export interface Item { str: string; x: number; y: number; w: number; h: number }
export interface Fields { number: string; rev: string; title: string; scale: string; date: string; sheet: string; found: number }

interface Line { text: string; x: number; y: number; right: number; h: number }

/** Join items that sit on the same line, left to right. */
export function toLines(items: readonly Item[]): Line[] {
  const its = items.filter((i) => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { parts: Item[]; y: number; h: number }[] = [];
  for (const it of its) {
    const l = lines.find((x) => Math.abs(x.y - it.y) < Math.max(0.004, Math.min(x.h, it.h) * 0.5));
    if (l) l.parts.push(it); else lines.push({ parts: [it], y: it.y, h: it.h });
  }
  return lines.map((l) => {
    const p = l.parts.sort((a, b) => a.x - b.x);
    let text = '';
    p.forEach((it, i) => {
      const prev = p[i - 1];
      const gap = prev ? it.x - (prev.x + prev.w) : 0;
      text += (i ? (gap > 0.03 ? '   ' : gap > -0.001 ? ' ' : '') : '') + it.str.trim();
    });
    return { text: text.trim(), x: p[0]!.x, y: l.y, right: Math.max(...p.map((q) => q.x + q.w)), h: l.h };
  }).sort((a, b) => a.y - b.y || a.x - b.x);
}

const NUM_RE = /\b[A-Z0-9]{2,10}(?:[-_.][A-Z0-9]{1,10}){3,9}\b/g;
const REV_RE = /^(?:[PCAD]\d{1,2}|[A-Z]\d?|\d{1,2}|R\d{1,2})$/;
const DATE_RE = /\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{2,4})\b/i;
const SCALE_RE = /\b(1\s*:\s*\d{1,5}(?:\s*@\s*A\d)?|N\.?T\.?S\.?|AS\s+SHOWN|NOT\s+TO\s+SCALE)\b/i;
const LABELS = {
  number: /\b(?:DRAWING|DWG|DOCUMENT|DOC)\.?\s*(?:NO|NUMBER|NUM|#)\.?\b|\bDRG\.?\s*NO\b/i,
  rev: /\b(?:REV(?:ISION)?)\.?\s*(?:NO\.?)?\b/i,
  title: /\b(?:DRAWING\s+TITLE|TITLE|DESCRIPTION)\b/i,
  scale: /\bSCALE\b/i,
  date: /\b(?:DATE|ISSUE\s+DATE)\b/i,
  sheet: /\b(?:SHEET|SHT)\.?\s*(?:NO\.?)?\b/i,
};

/** Value after a label on the same line, else the next line below that starts near it. */
function afterLabel(lines: Line[], re: RegExp, accept: (v: string) => boolean): string {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const m = l.text.match(re);
    if (!m) continue;
    const rest = l.text.slice((m.index ?? 0) + m[0].length).replace(/^[\s:.#-]+/, '').split(/\s{3,}/)[0]!.trim();
    if (rest && accept(rest)) return rest;
    const below = lines.slice(i + 1).filter((b) => b.y - l.y < 0.06 && b.y > l.y && b.x < l.x + 0.08 && b.right > l.x - 0.02);
    for (const b of below) { const v = b.text.split(/\s{3,}/)[0]!.trim(); if (v && accept(v)) return v; }
  }
  return '';
}

/** Find title-block fields in the page text. Prefers the bottom-right of the sheet, where title blocks usually are. */
export function extract(items: readonly Item[]): Fields {
  const inBlock = items.filter((i) => i.x > 0.55 && i.y > 0.5);
  const lines = toLines(inBlock.length >= 6 ? inBlock : items);
  const all = toLines(items);
  const out: Fields = { number: '', rev: '', title: '', scale: '', date: '', sheet: '', found: 0 };

  out.number = afterLabel(lines, LABELS.number, (v) => /[A-Z0-9]{2,}[-_.][A-Z0-9]/i.test(v)).split(/\s/)[0] ?? '';
  if (!out.number) {
    const cands = [...lines, ...all].flatMap((l) => [...l.text.toUpperCase().matchAll(NUM_RE)].map((m) => m[0]))
      .filter((c) => /[A-Z]/.test(c) && /\d/.test(c) && !/^\d{1,2}[./-]\d{1,2}/.test(c));
    out.number = cands.sort((a, b) => b.length - a.length)[0] ?? '';
  }
  const rv = afterLabel(lines, LABELS.rev, (v) => REV_RE.test(v.split(/\s/)[0]!.toUpperCase()));
  out.rev = (rv.split(/\s/)[0] ?? '').toUpperCase();
  if (!out.rev) {
    const m = out.number.match(/[_-]((?:[PCA]\d{2}))$/);
    if (m) { out.rev = m[1]!; out.number = out.number.slice(0, -m[0].length); }
  }
  if (!out.rev) {
    const r = lines.map((l) => l.text.match(/\b([PC]\d{2})\b/)).find(Boolean);
    if (r) out.rev = r[1]!;
  }
  const sc = afterLabel(lines, LABELS.scale, (v) => SCALE_RE.test(v)) || (lines.map((l) => l.text.match(SCALE_RE)?.[1]).find(Boolean) ?? '');
  out.scale = (sc.match(SCALE_RE)?.[1] ?? sc).replace(/\s+/g, '').replace(/^(\d)/, '$1').toUpperCase().replace('NOTTOSCALE', 'NTS').replace('ASSHOWN', 'AS SHOWN');
  const dt = afterLabel(lines, LABELS.date, (v) => DATE_RE.test(v)) || (lines.map((l) => l.text.match(DATE_RE)?.[1]).find(Boolean) ?? '');
  out.date = dt.match(DATE_RE)?.[1] ?? '';
  out.sheet = afterLabel(lines, LABELS.sheet, (v) => /^\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(v));

  // Title: lines under a TITLE label (up to 3), else the longest mostly-letters line in the block.
  const ti = lines.findIndex((l) => LABELS.title.test(l.text) && !LABELS.number.test(l.text));
  const isData = (t: string) => SCALE_RE.test(t) || DATE_RE.test(t) || NUM_RE.test(t) || Object.values(LABELS).some((r) => r.test(t));
  if (ti >= 0) {
    const l = lines[ti]!;
    const same = l.text.replace(LABELS.title, '').replace(/^[\s:.-]+/, '').trim();
    const parts = same && !isData(same) ? [same] : [];
    for (const b of lines.slice(ti + 1)) {
      NUM_RE.lastIndex = 0;
      if (b.y - l.y > 0.08 || parts.length >= 3) break;
      if (isData(b.text) || b.text.length < 3) { if (parts.length) break; continue; }
      parts.push(b.text.split(/\s{3,}/)[0]!);
    }
    out.title = parts.join(' ').trim();
  }
  if (!out.title) {
    NUM_RE.lastIndex = 0;
    const words = lines.map((l) => l.text.split(/\s{3,}/)[0]!.trim()).filter((t) => { NUM_RE.lastIndex = 0; return t.length >= 8 && !isData(t) && (t.match(/[A-Za-z]/g)?.length ?? 0) > t.length * 0.6; });
    out.title = words.sort((a, b) => b.length - a.length)[0] ?? '';
  }
  NUM_RE.lastIndex = 0;
  out.found = [out.number, out.rev, out.title, out.scale, out.date].filter(Boolean).length;
  return out;
}

/** Number and revision from a file name, used when the PDF has no text. */
export function fromFileName(name: string): Partial<Fields> {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '');
  const m = base.match(/^(.*?)[\s_-]+(?:rev(?:ision)?[\s._-]*)?([PCA]\d{2}|R\d{1,2})(?:[\s_-]+(.*))?$/i);
  return m ? { number: m[1]!, rev: m[2]!.toUpperCase(), title: (m[3] ?? '').replace(/_/g, ' ') } : { number: base };
}
