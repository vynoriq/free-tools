import { COLORS, KINDS, STATUSES, type Kind, type Markup, type PageSize, type Project, type Pt, type Status } from './types';
import { scale } from './geometry';
import { formatArea, formatLength, formatVolume, quantityLine, takeoff } from './measure';

export function today(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function nextNumber(ms: readonly Markup[]): number {
  return ms.reduce((m, x) => Math.max(m, x.n), 0) + 1;
}

/** Re-number 1..n in page then creation order (used after deletions if the user asks). */
export function renumber(ms: readonly Markup[]): Markup[] {
  return [...ms].sort((a, b) => a.page - b.page || a.n - b.n).map((m, i) => ({ ...m, n: i + 1 }));
}

/** Guess drawing number and revision from a file name like AC652-AFE-ZZ-01-DR-A-1001_P02.pdf */
export function guessFromName(fileName: string): { drawing: string; rev: string } {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  const m = base.match(/^(.*?)[\s_-]+(?:rev(?:ision)?[\s._-]*)?([PCA]\d{2}|R\d{1,2}|Rev\s?\d{1,2}|[A-Z]\d?|\d{2})$/i);
  if (m && m[1] && m[2] && /[-_]/.test(m[1])) return { drawing: m[1], rev: m[2].toUpperCase().replace(/\s/g, '') };
  return { drawing: base, rev: '' };
}

export function emptyProject(fileName: string, pages: PageSize[]): Project {
  const g = guessFromName(fileName);
  return { app: 'vynoriq-redline', format: 1, drawing: g.drawing, rev: g.rev, fileName, pages, markups: [], scales: {}, updated: new Date().toISOString() };
}

/**
 * Carry markups onto a new revision. Pages that no longer exist are dropped
 * (and reported); different sheet sizes are scaled.
 */
export function carryOver(ms: readonly Markup[], oldPages: readonly PageSize[], newPages: readonly PageSize[]): { kept: Markup[]; dropped: Markup[] } {
  const kept: Markup[] = [], dropped: Markup[] = [];
  for (const m of ms) {
    const o = oldPages[m.page - 1], n = newPages[m.page - 1];
    if (!o || !n) { dropped.push(m); continue; }
    kept.push(o.w === n.w && o.h === n.h ? m : scale(m, n.w / o.w, n.h / o.h));
  }
  return { kept, dropped };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

function parseMarkup(v: unknown, pageCount: number): Markup | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const kind = o.kind as Kind;
  if (!KINDS.includes(kind)) return null;
  if (!Array.isArray(o.pts)) return null;
  const pts: Pt[] = [];
  for (const p of o.pts) if (Array.isArray(p) && isNum(p[0]) && isNum(p[1])) pts.push([p[0], p[1]]);
  if (pts.length === 0) return null;
  const page = isNum(o.page) ? Math.round(o.page) : 1;
  if (page < 1 || page > pageCount) return null;
  const status = STATUSES.includes(o.status as Status) ? (o.status as Status) : 'open';
  return {
    id: str(o.id) || newId(),
    n: isNum(o.n) ? Math.round(o.n) : 0,
    kind, page, pts,
    text: kind === 'text' || kind === 'stamp' || kind === 'callout' || (kind === 'cloud' && o.label === true) ? str(o.text) : undefined,
    cloud: kind === 'cloud' && (o.cloud === 'ellipse' || o.cloud === 'poly' || o.cloud === 'rect') ? o.cloud : undefined,
    arc: isNum(o.arc) && o.arc >= 2 && o.arc <= 40 ? o.arc : undefined,
    fill: o.fill === true ? true : undefined,
    dash: o.dash === true ? true : undefined,
    group: str(o.group).trim().slice(0, 60) || undefined,
    depth: isNum(o.depth) && o.depth > 0 && o.depth < 1e6 ? o.depth : undefined,
    label: kind === 'cloud' && o.label === true ? true : undefined,
    note: str(o.note),
    color: /^#[0-9a-f]{6}$/i.test(str(o.color)) ? str(o.color) : COLORS[0],
    w: isNum(o.w) && o.w > 0 && o.w <= 12 ? o.w : undefined,
    status,
    author: str(o.author),
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(o.date)) ? str(o.date) : today(),
    source: o.source === 'auto' ? 'auto' : 'manual',
    rev: str(o.rev),
  };
}

function parseScales(v: unknown, pageCount: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= pageCount && isNum(x) && x > 0) out[k] = x;
  }
  return out;
}

/** Read a saved markup file. Throws a readable message when it is not one. */
export function parseProject(json: string, pageCount: number): Project {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error('This is not a Vynoriq Redline markup file (not valid JSON).'); }
  if (!raw || typeof raw !== 'object' || (raw as Record<string, unknown>).app !== 'vynoriq-redline') {
    throw new Error('This is not a Vynoriq Redline markup file.');
  }
  const o = raw as Record<string, unknown>;
  const pages: PageSize[] = Array.isArray(o.pages)
    ? o.pages.filter((p): p is PageSize => !!p && isNum((p as PageSize).w) && isNum((p as PageSize).h)).map((p) => ({ w: p.w, h: p.h }))
    : [];
  const ms = (Array.isArray(o.markups) ? o.markups : []).map((m) => parseMarkup(m, pageCount)).filter((m): m is Markup => m !== null);
  // Make numbers unique even if the file was edited by hand.
  const used = new Set<number>();
  let next = Math.max(0, ...ms.map((m) => m.n)) + 1;
  for (const m of ms) { if (m.n < 1 || used.has(m.n)) m.n = next++; used.add(m.n); }
  return {
    app: 'vynoriq-redline', format: 1,
    drawing: str(o.drawing), rev: str(o.rev), fileName: str(o.fileName), pages,
    markups: ms.sort((a, b) => a.n - b.n), scales: parseScales(o.scales, pageCount), updated: str(o.updated) || new Date().toISOString(),
  };
}

/** Description used in the log: the note, else the words on the sheet, else a hint for found changes. */
export function describe(m: Markup): string {
  return m.note.trim() || (m.kind === 'text' || m.kind === 'stamp' || m.kind === 'callout' || m.label ? (m.text ?? '').split('\n')[0]! : '') || (m.source === 'auto' ? 'Change found between revisions (not described yet)' : '');
}

export const KIND_LABEL: Record<Kind, string> = {
  cloud: 'Cloud', rect: 'Box', arrow: 'Arrow', line: 'Line', pen: 'Pen', text: 'Text',
  stamp: 'Stamp', length: 'Length', area: 'Area', count: 'Count',
  ellipse: 'Ellipse', polygon: 'Polygon', polyline: 'Polyline', highlight: 'Highlight', callout: 'Callout',
};
export const STATUS_LABEL: Record<Status, string> = { open: 'Open', incorporated: 'Incorporated', void: 'Void' };

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Excel-friendly CSV (BOM + CRLF). */
export function logCsv(p: Project): string {
  const head = ['No', 'Drawing', 'Rev', 'Sheet', 'Type', 'Group', 'Description of change', 'Quantity', 'Status', 'By', 'Date', 'Source'];
  const rows = [...p.markups].sort((a, b) => a.n - b.n).map((m) => [
    m.n, p.drawing, m.rev || p.rev, m.page, KIND_LABEL[m.kind], m.group ?? '', describe(m), quantityLine(m, p.scales[String(m.page)]),
    STATUS_LABEL[m.status], m.author, m.date, m.source === 'auto' ? 'Find changes' : 'Manual',
  ]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Take-off sheet for Excel: one row per group with length, area, volume and count. */
export function takeoffCsv(p: Project): string {
  const rows = takeoff(p.markups, (m) => p.scales[String(m.page)]);
  const n = (v: number, d: number) => (v ? v.toFixed(d) : '');
  const head = ['Group', 'Items', 'Length (m)', 'Area (m2)', 'Volume (m3)', 'Count (nr)', 'Without scale'];
  const body = rows.map((r) => [r.group || 'Not grouped', r.items, n(r.length / 1000, 2), n(r.area / 1e6, 2), n(r.volume / 1e9, 2), r.count || '', r.unscaled || '']);
  const title = [`Take-off: ${p.drawing}${p.rev ? ` Rev ${p.rev}` : ''}`];
  return '﻿' + [title, head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Short totals for screens: "12.40 m · 31.20 m² · 2.40 m³ · 6 nr" (only the parts that are not zero). */
export function takeoffSummary(r: { length: number; area: number; volume: number; count: number }): string {
  const parts: string[] = [];
  if (r.length) parts.push(formatLength(r.length));
  if (r.area) parts.push(formatArea(r.area));
  if (r.volume) parts.push(formatVolume(r.volume));
  if (r.count) parts.push(`${r.count} nr`);
  return parts.join(' · ') || '–';
}

/** Standard PDF fonts only cover Latin-1; replace anything else so export never fails. */
export function latin1(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/…/g, '...').replace(/[^\x20-\x7e\xa0-\xff\n]/g, '?');
}
