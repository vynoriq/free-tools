import type { Markup, Pt } from './types';

/** One PDF point is 1/72 inch = 0.3528 mm on paper. */
export const MM_PER_PT = 25.4 / 72;

export const RATIOS = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 1250, 2500] as const;

/** Site millimetres per PDF point for a drawing plotted at 1:ratio at its true sheet size. */
export function scaleFromRatio(ratio: number): number {
  return MM_PER_PT * ratio;
}

/** Scale from a line drawn on the sheet that is known to be `realMm` long on site. */
export function calibrate(a: Pt, b: Pt, realMm: number): number {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(d > 0) || !(realMm > 0)) throw new Error('Draw a longer line and enter a length above zero.');
  return realMm / d;
}

/** If a scale matches a standard ratio within 0.5%, name it (1:50). */
export function ratioLabel(mmPerPt: number): string {
  const r = mmPerPt / MM_PER_PT;
  const near = RATIOS.find((x) => Math.abs(x - r) / x < 0.005);
  return near ? `1:${near}` : `1:${r >= 10 ? Math.round(r) : r.toFixed(2)}`;
}

export function pathLength(pts: readonly Pt[], closed = false): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  if (closed && pts.length > 2) d += Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1]);
  return d;
}

/** Shoelace area (always positive). */
export function polygonArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** Centre of mass of a polygon; falls back to the average for degenerate shapes. */
export function centroid(pts: readonly Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    const f = p[0] * q[1] - q[0] * p[1];
    a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = pts.length || 1;
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

const fmt = (v: number, dp: number) => v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export function formatLength(mm: number): string {
  return mm < 1000 ? `${fmt(Math.round(mm), 0)} mm` : `${fmt(mm / 1000, 2)} m`;
}
export function formatArea(mm2: number): string {
  return `${fmt(mm2 / 1e6, 2)} m²`;
}

export interface Quantity { value: number; unit: 'mm' | 'mm2' | 'nr'; text: string; extra?: string }

/**
 * The measured quantity of a markup, or null for non-measure markups.
 * Without a scale, length and area cannot be measured (count still works).
 */
export function quantity(m: Markup, mmPerPt: number | undefined): Quantity | null {
  if (m.kind === 'count') return { value: m.pts.length, unit: 'nr', text: `${m.pts.length} nr` };
  if (m.kind !== 'length' && m.kind !== 'area') return null;
  if (!mmPerPt) return { value: NaN, unit: m.kind === 'length' ? 'mm' : 'mm2', text: 'Set scale' };
  if (m.kind === 'length') {
    const mm = pathLength(m.pts) * mmPerPt;
    return { value: mm, unit: 'mm', text: formatLength(mm) };
  }
  const mm2 = polygonArea(m.pts) * mmPerPt * mmPerPt;
  const per = pathLength(m.pts, true) * mmPerPt;
  return { value: mm2, unit: 'mm2', text: formatArea(mm2), extra: `perimeter ${formatLength(per)}` };
}

/** Where to print the measurement on the sheet. */
export function labelAnchor(m: Markup): Pt {
  if (m.kind === 'area') return centroid(m.pts);
  if (m.kind === 'length') {
    const a = m.pts[0]!, b = m.pts[m.pts.length - 1]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 6];
  }
  const last = m.pts[m.pts.length - 1] ?? [0, 0];
  return [last[0] + 10, last[1] - 8];
}

/** Plain-text quantity for logs and CSV (no superscript, so Excel and PDF fonts cope). */
export function quantityPlain(q: Quantity | null): string {
  if (!q) return '';
  if (Number.isNaN(q.value)) return 'Scale not set';
  if (q.unit === 'mm2') return `${(q.value / 1e6).toFixed(2)} m2`;
  if (q.unit === 'mm') return q.value < 1000 ? `${Math.round(q.value)} mm` : `${(q.value / 1000).toFixed(2)} m`;
  return `${q.value} nr`;
}

export function formatVolume(mm3: number): string {
  return `${fmt(mm3 / 1e9, 2)} m³`;
}

/**
 * Take-off result that uses the markup's height or depth:
 * a length × height gives a wall area, an area × depth gives a volume.
 * Null when there is no depth, no scale, or the kind does not take one.
 */
export function derived(m: Markup, mmPerPt: number | undefined): { value: number; unit: 'mm2' | 'mm3'; text: string; plain: string } | null {
  const q = quantity(m, mmPerPt);
  if (!q || !m.depth || !(m.depth > 0) || Number.isNaN(q.value)) return null;
  if (q.unit === 'mm') { const v = q.value * m.depth; return { value: v, unit: 'mm2', text: formatArea(v), plain: `${(v / 1e6).toFixed(2)} m2` }; }
  if (q.unit === 'mm2') { const v = q.value * m.depth; return { value: v, unit: 'mm3', text: formatVolume(v), plain: `${(v / 1e9).toFixed(2)} m3` }; }
  return null;
}

/** What the depth means for this kind, for labels. */
export function depthLabel(kind: Markup['kind']): string | null {
  return kind === 'length' ? 'Height' : kind === 'area' ? 'Depth / thickness' : null;
}

/** One line for logs: "6.14 m x 3000 mm = 18.42 m2", or just the quantity. */
export function quantityLine(m: Markup, mmPerPt: number | undefined): string {
  const base = quantityPlain(quantity(m, mmPerPt));
  const d = derived(m, mmPerPt);
  return d ? `${base} x ${Math.round(m.depth!)} mm = ${d.plain}` : base;
}

export interface TakeoffRow {
  group: string;
  items: number;
  /** Totals in site units: mm, mm², mm³ and number. */
  length: number; area: number; volume: number; count: number;
  unscaled: number;
}

/** Totals per take-off group (void markups are left out). Groups keep first-seen order; ungrouped is last. */
export function takeoff(ms: readonly Markup[], scaleFor: (m: Markup) => number | undefined): TakeoffRow[] {
  const rows = new Map<string, TakeoffRow>();
  for (const m of ms) {
    if (m.status === 'void') continue;
    const q = quantity(m, scaleFor(m));
    if (!q) continue;
    const key = (m.group ?? '').trim();
    let r = rows.get(key);
    if (!r) { r = { group: key, items: 0, length: 0, area: 0, volume: 0, count: 0, unscaled: 0 }; rows.set(key, r); }
    r.items++;
    if (Number.isNaN(q.value)) { r.unscaled++; continue; }
    if (q.unit === 'nr') r.count += q.value;
    else if (q.unit === 'mm') r.length += q.value; else r.area += q.value;
    const d = derived(m, scaleFor(m));
    if (d) { if (d.unit === 'mm2') r.area += d.value; else r.volume += d.value; }
  }
  const out = [...rows.values()];
  return [...out.filter((r) => r.group), ...out.filter((r) => !r.group)];
}
