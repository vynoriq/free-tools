import { LINE_KINDS, type Markup, type Pt, type Units } from './types';

/* 2.0: metric or imperial display. Values are always stored in site millimetres; only the text changes. */
let UNITS: Units = 'metric';
export function setUnits(u: Units | undefined): void { UNITS = u === 'imperial' ? 'imperial' : 'metric'; }
export function getUnits(): Units { return UNITS; }
const MM_PER_IN = 25.4, MM2_PER_FT2 = 92903.04, MM3_PER_FT3 = 28316846.592;

/** Feet and inches to the nearest 1/8 inch: 12'-6 1/2". */
export function feetInches(mm: number): string {
  const neg = mm < 0; const eighths = Math.round((Math.abs(mm) / MM_PER_IN) * 8);
  const ft = Math.floor(eighths / 96), rest = eighths - ft * 96, inch = Math.floor(rest / 8), frac = rest % 8;
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  const fr = frac ? ` ${frac / g(frac, 8)}/${8 / g(frac, 8)}` : '';
  return `${neg ? '-' : ''}${ft}'-${inch}${fr}"`;
}

/** Architectural and engineering scales (imperial). ratio = real / paper. */
export const ARCH_SCALES: readonly { label: string; ratio: number }[] = [
  { label: '1/16" = 1\'-0"', ratio: 192 }, { label: '3/32" = 1\'-0"', ratio: 128 }, { label: '1/8" = 1\'-0"', ratio: 96 },
  { label: '3/16" = 1\'-0"', ratio: 64 }, { label: '1/4" = 1\'-0"', ratio: 48 }, { label: '3/8" = 1\'-0"', ratio: 32 },
  { label: '1/2" = 1\'-0"', ratio: 24 }, { label: '3/4" = 1\'-0"', ratio: 16 }, { label: '1" = 1\'-0"', ratio: 12 },
  { label: '1 1/2" = 1\'-0"', ratio: 8 }, { label: '3" = 1\'-0"', ratio: 4 },
  { label: '1" = 10\'', ratio: 120 }, { label: '1" = 20\'', ratio: 240 }, { label: '1" = 30\'', ratio: 360 },
  { label: '1" = 40\'', ratio: 480 }, { label: '1" = 50\'', ratio: 600 }, { label: '1" = 100\'', ratio: 1200 },
];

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
  const arch = ARCH_SCALES.find((x) => Math.abs(x.ratio - r) / x.ratio < 0.005);
  if (arch && (UNITS === 'imperial' || !RATIOS.some((x) => x === arch.ratio))) return arch.label;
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
  if (UNITS === 'imperial') return feetInches(mm);
  return mm < 1000 ? `${fmt(Math.round(mm), 0)} mm` : `${fmt(mm / 1000, 2)} m`;
}
export function formatArea(mm2: number): string {
  if (UNITS === 'imperial') return `${fmt(mm2 / MM2_PER_FT2, 2)} ft²`;
  return `${fmt(mm2 / 1e6, 2)} m²`;
}

/** Angle in degrees at the middle point b of a-b-c (0 to 180). */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1];
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (!d) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180) / Math.PI;
}

export interface Quantity { value: number; unit: 'mm' | 'mm2' | 'nr' | 'deg'; text: string; extra?: string }

/**
 * The measured quantity of a markup, or null for non-measure markups.
 * Without a scale, length and area cannot be measured (count still works).
 */
export function quantity(m: Markup, mmPerPt: number | undefined): Quantity | null {
  if (m.kind === 'count') return { value: m.pts.length, unit: 'nr', text: `${m.pts.length} nr` };
  if (m.kind === 'angle') {
    if (m.pts.length < 3) return null;
    const v = angleAt(m.pts[0]!, m.pts[1]!, m.pts[2]!);
    return { value: v, unit: 'deg', text: `${v.toFixed(1)}°` };
  }
  if (m.kind !== 'length' && m.kind !== 'area' && m.kind !== 'polylength' && m.kind !== 'perimeter') return null;
  if (!mmPerPt) return { value: NaN, unit: m.kind === 'area' ? 'mm2' : 'mm', text: 'Set scale' };
  if (m.kind === 'length' || m.kind === 'polylength') {
    const mm = pathLength(m.pts) * mmPerPt;
    return { value: mm, unit: 'mm', text: formatLength(mm), ...(m.pts.length > 2 ? { extra: `${m.pts.length - 1} segments` } : {}) };
  }
  if (m.kind === 'perimeter') {
    const mm = pathLength(m.pts, true) * mmPerPt;
    return { value: mm, unit: 'mm', text: formatLength(mm), extra: `encloses ${formatArea(polygonArea(m.pts) * mmPerPt * mmPerPt)}` };
  }
  const cut = (m.holes ?? []).reduce((s, h) => s + (h.length > 2 ? polygonArea(h) : 0), 0);
  const mm2 = Math.max(0, polygonArea(m.pts) - cut) * mmPerPt * mmPerPt;
  const per = pathLength(m.pts, true) * mmPerPt;
  const nh = (m.holes ?? []).length;
  return { value: mm2, unit: 'mm2', text: formatArea(mm2), extra: `perimeter ${formatLength(per)}${nh ? ` · ${nh} cutout${nh === 1 ? '' : 's'}` : ''}` };
}

/** Length of a plain line, arrow or polyline. For information only: quantity() and the take-off leave these out. */
export function lineLength(m: Markup, mmPerPt: number | undefined): Quantity | null {
  if (!LINE_KINDS.includes(m.kind) || m.pts.length < 2) return null;
  return quantity({ ...m, kind: 'polylength' }, mmPerPt);
}
/** What to print next to the markup on the sheet, on screen and in the exported PDF. */
export function sheetQuantity(m: Markup, mmPerPt: number | undefined): Quantity | null {
  if (!LINE_KINDS.includes(m.kind)) return quantity(m, mmPerPt);
  return m.showLen && mmPerPt ? lineLength(m, mmPerPt) : null;
}
/** What the Markups list and the logs show: lines without a scale stay blank. */
export function listQuantity(m: Markup, mmPerPt: number | undefined): Quantity | null {
  return quantity(m, mmPerPt) ?? (mmPerPt ? lineLength(m, mmPerPt) : null);
}

/** Where to print the measurement on the sheet. */
export function labelAnchor(m: Markup): Pt {
  if (m.kind === 'area' || m.kind === 'perimeter') return centroid(m.pts);
  if (m.kind === 'angle' && m.pts[1]) return [m.pts[1][0] + 16, m.pts[1][1] - 10];
  if ((m.kind === 'polylength' || m.kind === 'polyline') && m.pts.length > 1) {
    const i = Math.max(1, Math.floor(m.pts.length / 2)), a = m.pts[i - 1]!, b = m.pts[i]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 6];
  }
  if (m.kind === 'length' || m.kind === 'line' || m.kind === 'arrow') {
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
  if (q.unit === 'deg') return `${q.value.toFixed(1)} deg`;
  if (UNITS === 'imperial') {
    if (q.unit === 'mm2') return `${(q.value / MM2_PER_FT2).toFixed(2)} ft2`;
    if (q.unit === 'mm') return feetInches(q.value);
    return `${q.value} nr`;
  }
  if (q.unit === 'mm2') return `${(q.value / 1e6).toFixed(2)} m2`;
  if (q.unit === 'mm') return q.value < 1000 ? `${Math.round(q.value)} mm` : `${(q.value / 1000).toFixed(2)} m`;
  return `${q.value} nr`;
}

export function formatVolume(mm3: number): string {
  if (UNITS === 'imperial') return `${fmt(mm3 / MM3_PER_FT3, 2)} ft³`;
  return `${fmt(mm3 / 1e9, 2)} m³`;
}

/** Plain-text (Latin-1 safe) area and volume for CSV and PDF. */
export function areaPlain(mm2: number): string { return UNITS === 'imperial' ? `${(mm2 / MM2_PER_FT2).toFixed(2)} ft2` : `${(mm2 / 1e6).toFixed(2)} m2`; }
export function volumePlain(mm3: number): string { return UNITS === 'imperial' ? `${(mm3 / MM3_PER_FT3).toFixed(2)} ft3` : `${(mm3 / 1e9).toFixed(2)} m3`; }
/** Spreadsheet columns in the current units: divisor from mm, mm2, mm3 and the heading. */
export function unitColumns(): { len: [number, string]; area: [number, string]; vol: [number, string] } {
  return UNITS === 'imperial'
    ? { len: [304.8, 'Length (ft)'], area: [MM2_PER_FT2, 'Area (ft2)'], vol: [MM3_PER_FT3, 'Volume (ft3)'] }
    : { len: [1000, 'Length (m)'], area: [1e6, 'Area (m2)'], vol: [1e9, 'Volume (m3)'] };
}

/**
 * Take-off result that uses the markup's height or depth:
 * a length × height gives a wall area, an area × depth gives a volume.
 * Null when there is no depth, no scale, or the kind does not take one.
 */
export function derived(m: Markup, mmPerPt: number | undefined): { value: number; unit: 'mm2' | 'mm3'; text: string; plain: string } | null {
  const q = quantity(m, mmPerPt);
  if (!q || !m.depth || !(m.depth > 0) || Number.isNaN(q.value)) return null;
  if (q.unit === 'mm') { const v = q.value * m.depth; return { value: v, unit: 'mm2', text: formatArea(v), plain: areaPlain(v) }; }
  if (q.unit === 'mm2') { const v = q.value * m.depth; return { value: v, unit: 'mm3', text: formatVolume(v), plain: volumePlain(v) }; }
  return null;
}

/** What the depth means for this kind, for labels. */
export function depthLabel(kind: Markup['kind']): string | null {
  return kind === 'length' || kind === 'polylength' || kind === 'perimeter' ? 'Height' : kind === 'area' ? 'Depth / thickness' : null;
}

/** One line for logs: "6.14 m x 3000 mm = 18.42 m2", or just the quantity. */
export function quantityLine(m: Markup, mmPerPt: number | undefined): string {
  const base = quantityPlain(listQuantity(m, mmPerPt));
  const d = derived(m, mmPerPt);
  const dep = UNITS === 'imperial' ? feetInches(m.depth ?? 0) : `${Math.round(m.depth ?? 0)} mm`;
  return d ? `${base} x ${dep} = ${d.plain}` : base;
}

/** Cost of a take-off row at a unit rate. Rates are per m, m², m³ or nr (per ft, ft², ft³ in imperial). */
export function rowCost(r: { length: number; area: number; volume: number; count: number }, rate: { rate: number; basis: 'length' | 'area' | 'volume' | 'count' } | undefined): number {
  if (!rate || !(rate.rate > 0)) return 0;
  const u = unitColumns();
  const q = rate.basis === 'length' ? r.length / u.len[0] : rate.basis === 'area' ? r.area / u.area[0] : rate.basis === 'volume' ? r.volume / u.vol[0] : r.count;
  return Math.round(q * rate.rate * 100) / 100;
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
    if (!q || q.unit === 'deg') continue;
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
