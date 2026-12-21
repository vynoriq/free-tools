import type { Markup, Pt } from './types';
import { symbolStroke } from './symbols';

/** A tiny path language that survives any rigid transform (no arcs). */
export type Cmd =
  | { c: 'M' | 'L'; p: Pt }
  | { c: 'Q'; k: Pt; p: Pt }
  | { c: 'C'; k1: Pt; k2: Pt; p: Pt }
  | { c: 'Z' };

export interface Box { x: number; y: number; w: number; h: number }

export function boxFrom(a: Pt, b: Pt): Box {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}

export function bounds(pts: readonly Pt[]): Box {
  if (pts.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Twice the signed area in y-down space; positive means clockwise on screen. */
function signedArea2(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; a += p[0] * q[1] - q[0] * p[1]; }
  return a;
}

/** Revision cloud round any closed outline: scalloped bumps bulging outwards. */
export function cloudLoop(input: readonly Pt[], arc = 9): Cmd[] {
  if (input.length < 2) return [];
  const corners = signedArea2(input) < 0 ? [...input].reverse() : [...input];
  const cmds: Cmd[] = [{ c: 'M', p: corners[0]! }];
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!, z = corners[(i + 1) % corners.length]!;
    const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
    const n = Math.max(1, Math.round(len / (arc * 2)));
    const dx = (z[0] - a[0]) / n, dy = (z[1] - a[1]) / n;
    // Outward normal for a clockwise loop in y-down space.
    const nx = len ? (z[1] - a[1]) / len : 0, ny = len ? -(z[0] - a[0]) / len : 0;
    const bulge = Math.min(arc, Math.hypot(dx, dy) * 0.6);
    for (let s = 0; s < n; s++) {
      const sx = a[0] + dx * s, sy = a[1] + dy * s;
      const k: Pt = [sx + dx / 2 + nx * bulge * 1.3, sy + dy / 2 + ny * bulge * 1.3];
      cmds.push({ c: 'Q', k, p: [sx + dx, sy + dy] });
    }
  }
  cmds.push({ c: 'Z' });
  return cmds;
}

export function cloudPath(b: Box, arc = 9): Cmd[] {
  return cloudLoop([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]], arc);
}

/** Points round an ellipse, about one per cloud bump. */
export function ellipsePts(b: Box, step: number): Pt[] {
  const rx = b.w / 2, ry = b.h / 2, cx = b.x + rx, cy = b.y + ry;
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(8, Math.round(per / step));
  return Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as Pt; });
}

export function ellipsePath(b: Box): Cmd[] {
  const rx = b.w / 2, ry = b.h / 2, cx = b.x + rx, cy = b.y + ry, kx = 0.5523 * rx, ky = 0.5523 * ry;
  return [
    { c: 'M', p: [cx + rx, cy] },
    { c: 'C', k1: [cx + rx, cy + ky], k2: [cx + kx, cy + ry], p: [cx, cy + ry] },
    { c: 'C', k1: [cx - kx, cy + ry], k2: [cx - rx, cy + ky], p: [cx - rx, cy] },
    { c: 'C', k1: [cx - rx, cy - ky], k2: [cx - kx, cy - ry], p: [cx, cy - ry] },
    { c: 'C', k1: [cx + kx, cy - ry], k2: [cx + rx, cy - ky], p: [cx + rx, cy] },
    { c: 'Z' },
  ];
}

export function rectPath(b: Box): Cmd[] {
  return [
    { c: 'M', p: [b.x, b.y] }, { c: 'L', p: [b.x + b.w, b.y] },
    { c: 'L', p: [b.x + b.w, b.y + b.h] }, { c: 'L', p: [b.x, b.y + b.h] }, { c: 'Z' },
  ];
}

export function linePath(a: Pt, b: Pt, head = 0): Cmd[] {
  const cmds: Cmd[] = [{ c: 'M', p: a }, { c: 'L', p: b }];
  if (head > 0) {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const s of [-1, 1]) {
      const t = ang + Math.PI + s * 0.45;
      cmds.push({ c: 'M', p: b }, { c: 'L', p: [b[0] + Math.cos(t) * head, b[1] + Math.sin(t) * head] });
    }
  }
  return cmds;
}

export function polyPath(pts: readonly Pt[]): Cmd[] {
  if (pts.length === 0) return [];
  const cmds: Cmd[] = [{ c: 'M', p: pts[0]! }];
  for (let i = 1; i < pts.length; i++) cmds.push({ c: 'L', p: pts[i]! });
  return cmds;
}

/** Circle made of four cubic curves (k = 0.5523). */
export function circlePath(cx: number, cy: number, r: number): Cmd[] {
  const k = 0.5523 * r;
  return [
    { c: 'M', p: [cx + r, cy] },
    { c: 'C', k1: [cx + r, cy + k], k2: [cx + k, cy + r], p: [cx, cy + r] },
    { c: 'C', k1: [cx - k, cy + r], k2: [cx - r, cy + k], p: [cx - r, cy] },
    { c: 'C', k1: [cx - r, cy - k], k2: [cx - k, cy - r], p: [cx, cy - r] },
    { c: 'C', k1: [cx + k, cy - r], k2: [cx + r, cy - k], p: [cx + r, cy] },
    { c: 'Z' },
  ];
}

export const TEXT_SIZE = 11;
export const STAMP_SIZE = 13;
export const TAG_R = 8;
export const COUNT_R = 5;

/** Font size of a markup's text (2.0: adjustable). */
export function fsOf(m: { fs?: number }): number { return m.fs && m.fs >= 4 && m.fs <= 72 ? m.fs : TEXT_SIZE; }

/** Rough text width for Helvetica-like fonts; good enough for hit boxes. */
export function textWidth(s: string, size = TEXT_SIZE): number {
  return s.length * size * 0.55;
}

/** The outline of a markup (without its number tag). */
export function shapePath(m: Markup): Cmd[] {
  const [a, b] = [m.pts[0], m.pts[1] ?? m.pts[0]];
  if (!a || !b) return [];
  switch (m.kind) {
    case 'cloud': {
      const arc = m.arc ?? 9;
      if (m.cloud === 'poly') return m.pts.length > 2 ? cloudLoop(m.pts, arc) : polyPath(m.pts);
      if (m.cloud === 'ellipse') return cloudLoop(ellipsePts(boxFrom(a, b), arc * 2), arc);
      return [...cloudPath(boxFrom(a, b), arc), ...(m.label ? cloudPlusLeader(m) : [])];
    }
    case 'ellipse': return ellipsePath(boxFrom(a, b));
    case 'polygon': return m.pts.length > 1 ? [...polyPath(m.pts), { c: 'Z' }] : [];
    case 'polyline': return polyPath(m.pts);
    case 'highlight': return rectPath(boxFrom(a, b));
    case 'callout': return calloutPath(m);
    case 'rect': return rectPath(boxFrom(a, b));
    case 'line': return linePath(a, b);
    case 'arrow': return linePath(a, b, 12);
    case 'pen': return polyPath(m.pts);
    case 'length': return lengthPath(m.pts);
    case 'polylength': return m.pts.length > 1 ? lengthPath(m.pts) : [];
    case 'perimeter': return m.pts.length > 1 ? [...polyPath(m.pts), { c: 'Z' }] : [];
    case 'angle': return anglePath(m.pts);
    case 'symbol': return symbolStroke(m);
    case 'area': return m.pts.length > 1 ? [...polyPath(m.pts), { c: 'Z' }, ...(m.holes ?? []).filter((h) => h.length > 2).flatMap((h) => [...polyPath(signedArea2(h) * signedArea2(m.pts) > 0 ? [...h].reverse() : h), { c: 'Z' as const }])] : [];
    case 'count': return m.pts.flatMap(([x, y]) => circlePath(x, y, COUNT_R));
    case 'stamp': return roundRectPath(stampBox(m), 4);
    case 'text': return [];
  }
}

/** Two arms and a small arc at the middle point. */
export function anglePath(pts: readonly Pt[]): Cmd[] {
  if (pts.length < 2) return [];
  const out = polyPath(pts);
  const [a, b, c] = pts;
  if (!a || !b || !c) return out;
  const r = Math.min(18, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
  const t1 = Math.atan2(a[1] - b[1], a[0] - b[0]);
  let t2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  let d = t2 - t1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  t2 = t1 + d;
  const n = 10;
  out.push({ c: 'M', p: [b[0] + Math.cos(t1) * r, b[1] + Math.sin(t1) * r] });
  for (let i = 1; i <= n; i++) { const t = t1 + (d * i) / n; out.push({ c: 'L', p: [b[0] + Math.cos(t) * r, b[1] + Math.sin(t) * r] }); }
  return out;
}

/** Measured line with short ticks at both ends. */
export function lengthPath(pts: readonly Pt[]): Cmd[] {
  const a = pts[0], b = pts[pts.length - 1];
  if (!a || !b) return [];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / len * 5, ny = (b[0] - a[0]) / len * 5;
  return [
    ...polyPath(pts),
    { c: 'M', p: [a[0] - nx, a[1] - ny] }, { c: 'L', p: [a[0] + nx, a[1] + ny] },
    { c: 'M', p: [b[0] - nx, b[1] - ny] }, { c: 'L', p: [b[0] + nx, b[1] + ny] },
  ];
}

export function roundRectPath(b: Box, r: number): Cmd[] {
  const k = r * 0.5523, x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  return [
    { c: 'M', p: [x0 + r, y0] }, { c: 'L', p: [x1 - r, y0] }, { c: 'C', k1: [x1 - r + k, y0], k2: [x1, y0 + r - k], p: [x1, y0 + r] },
    { c: 'L', p: [x1, y1 - r] }, { c: 'C', k1: [x1, y1 - r + k], k2: [x1 - r + k, y1], p: [x1 - r, y1] },
    { c: 'L', p: [x0 + r, y1] }, { c: 'C', k1: [x0 + r - k, y1], k2: [x0, y1 - r + k], p: [x0, y1 - r] },
    { c: 'L', p: [x0, y0 + r] }, { c: 'C', k1: [x0, y0 + r - k], k2: [x0 + r - k, y0], p: [x0 + r, y0] }, { c: 'Z' },
  ];
}

/** Callout: pts[0] is the arrow tip, pts[1] the top-left of the text box. */
export function calloutBox(m: Markup): Box {
  const a = m.pts[1] ?? m.pts[0] ?? [0, 0];
  const lines = (m.text ?? '').split('\n'), fs = fsOf(m);
  const w = Math.max(40, ...lines.map((l) => textWidth(l, fs))) + 12;
  return { x: a[0], y: a[1], w, h: lines.length * fs * 1.25 + 9 };
}
/** The text box of a callout or a Cloud+, or null. */
export function noteBox(m: Markup): Box | null {
  if (m.kind === 'callout') return calloutBox(m);
  if (m.kind !== 'cloud' || !m.label) return null;
  const c = boxFrom(m.pts[0] ?? [0, 0], m.pts[1] ?? m.pts[0] ?? [0, 0]);
  const at = m.pts[2] ?? [c.x + c.w + 18, c.y - 34];
  return calloutBox({ ...m, pts: [at, at] });
}
function nearestOnBox(b: Box, p: Pt): Pt {
  return [Math.max(b.x, Math.min(p[0], b.x + b.w)), Math.max(b.y, Math.min(p[1], b.y + b.h))];
}
/** Leader from the note box to the cloud, between the closest points of the two boxes. */
function cloudPlusLeader(m: Markup): Cmd[] {
  const nb = noteBox(m); if (!nb) return [];
  const c = boxFrom(m.pts[0]!, m.pts[1] ?? m.pts[0]!);
  const nc: Pt = [nb.x + nb.w / 2, nb.y + nb.h / 2];
  const onCloud = nearestOnBox(c, nc);
  const onNote = nearestOnBox(nb, onCloud);
  return [...rectPath(nb), { c: 'M', p: onNote }, { c: 'L', p: onCloud }];
}
function calloutPath(m: Markup): Cmd[] {
  const tip = m.pts[0]; if (!tip) return [];
  const b = calloutBox(m);
  // Leader leaves the box from the nearest point on its outline.
  const ex: Pt = [Math.max(b.x, Math.min(tip[0], b.x + b.w)), Math.max(b.y, Math.min(tip[1], b.y + b.h))];
  const inside = ex[0] === tip[0] && ex[1] === tip[1];
  return [...rectPath(b), ...(inside ? [] : linePath(ex, tip, 9))];
}

/** Stamp lines: the first is the big title, the rest are small (date, name). */
export function stampLines(m: Markup): { text: string; size: number }[] {
  const k = stampScale(m);
  return (m.text ?? '').split('\n').map((t, i) => ({ text: t, size: (i === 0 ? STAMP_SIZE : 8) * k }));
}
/** Stamps grow with the text size, so they stay readable on A1 and A0 sheets (no size = the normal 13 pt title). */
export function stampScale(m: { fs?: number }): number { return fsOf(m) / TEXT_SIZE; }
/** Text size for a new stamp: normal up to A3, then in step with the short side of the sheet. */
export function stampSizeFor(page: { w: number; h: number }): number | undefined {
  const k = Math.min(page.w, page.h) / 842;
  return k > 1.1 ? Math.min(72, Math.round(TEXT_SIZE * k)) : undefined;
}

/* ---------- view rotation: the drawing is turned on screen only, markups stay in page units ---------- */
export type Turn = 0 | 90 | 180 | 270;
export const addTurn = (t: Turn, by: 90 | -90): Turn => ((((t + by) % 360) + 360) % 360) as Turn;
export function turnedSize(p: { w: number; h: number }, t: Turn): { w: number; h: number } {
  return t === 90 || t === 270 ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}
/** Page point to the place it has on the turned sheet (clockwise turns). */
export function toTurned([x, y]: Pt, p: { w: number; h: number }, t: Turn): Pt {
  return t === 90 ? [p.h - y, x] : t === 180 ? [p.w - x, p.h - y] : t === 270 ? [y, p.w - x] : [x, y];
}
/** The other way: a place on the turned sheet back to the page point. */
export function fromTurned([x, y]: Pt, p: { w: number; h: number }, t: Turn): Pt {
  return t === 90 ? [y, p.h - x] : t === 180 ? [p.w - x, p.h - y] : t === 270 ? [p.w - y, x] : [x, y];
}

export function stampBox(m: Markup): Box {
  const a = m.pts[0] ?? [0, 0];
  const lines = stampLines(m), k = stampScale(m);
  const w = Math.max(60 * k, ...lines.map((l, i) => textWidth(l.text, l.size) * (i === 0 ? 1.12 : 1))) + 18 * k;
  const h = lines.reduce((s, l) => s + l.size * 1.3, 0) + 10 * k;
  return { x: a[0], y: a[1], w, h };
}

export function markupBox(m: Markup): Box {
  if (m.kind === 'stamp') return stampBox(m);
  if (m.kind === 'cloud' && m.label) {
    const nb = noteBox(m)!, c = boxFrom(m.pts[0]!, m.pts[1] ?? m.pts[0]!);
    return bounds([[c.x, c.y], [c.x + c.w, c.y + c.h], [nb.x, nb.y], [nb.x + nb.w, nb.y + nb.h]]);
  }
  if (m.kind === 'callout') {
    const b = calloutBox(m), t = m.pts[0] ?? [b.x, b.y];
    return bounds([[b.x, b.y], [b.x + b.w, b.y + b.h], t]);
  }
  if (m.kind === 'count') {
    const b = bounds(m.pts);
    return { x: b.x - COUNT_R, y: b.y - COUNT_R, w: b.w + 2 * COUNT_R, h: b.h + 2 * COUNT_R };
  }
  if (m.kind === 'text') {
    const a = m.pts[0] ?? [0, 0];
    const lines = (m.text ?? '').split('\n'), fs = fsOf(m);
    const w = Math.max(...lines.map((l) => textWidth(l, fs)), 20);
    return { x: a[0], y: a[1] - fs, w, h: lines.length * fs * 1.25 };
  }
  return bounds(m.pts);
}

/** Where the numbered tag sits: just outside the top-left corner. */
export function tagCenter(m: Markup): Pt {
  const b = markupBox(m);
  return [b.x - TAG_R - 2, b.y - TAG_R - 2];
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** True when point p (page units) is on or near the markup. */
export function hit(m: Markup, p: Pt, tol = 6): boolean {
  const [tx, ty] = tagCenter(m);
  if (Math.hypot(p[0] - tx, p[1] - ty) <= TAG_R + 2) return true;
  if (m.kind === 'count') return m.pts.some(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= COUNT_R + tol);
  if (m.kind === 'callout') {
    const b = calloutBox(m);
    if (p[0] >= b.x - tol && p[0] <= b.x + b.w + tol && p[1] >= b.y - tol && p[1] <= b.y + b.h + tol) return true;
    const t = m.pts[0];
    return !!t && distToSegment(p, t, [b.x, b.y]) <= tol * 4;
  }
  if (m.kind === 'line' || m.kind === 'arrow' || m.kind === 'pen' || m.kind === 'length' || m.kind === 'polyline' || m.kind === 'polylength' || m.kind === 'angle') {
    for (let i = 1; i < m.pts.length; i++) if (distToSegment(p, m.pts[i - 1]!, m.pts[i]!) <= tol) return true;
    return false;
  }
  const b = markupBox(m);
  return p[0] >= b.x - tol && p[0] <= b.x + b.w + tol && p[1] >= b.y - tol && p[1] <= b.y + b.h + tol;
}

export function move(m: Markup, dx: number, dy: number): Markup {
  const f = ([x, y]: Pt) => [x + dx, y + dy] as Pt;
  return { ...m, pts: m.pts.map(f), ...(m.holes ? { holes: m.holes.map((h) => h.map(f)) } : {}) };
}

export function scale(m: Markup, sx: number, sy: number): Markup {
  const f = ([x, y]: Pt) => [x * sx, y * sy] as Pt;
  return { ...m, pts: m.pts.map(f), ...(m.holes ? { holes: m.holes.map((h) => h.map(f)) } : {}) };
}

/** Drop pen points closer than `min` to the previous one. */
export function simplify(pts: readonly Pt[], min = 1.5): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= min) out.push(p);
  }
  return out;
}

export function toSvgD(cmds: readonly Cmd[], f: (p: Pt) => Pt = (p) => p): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  const P = (p: Pt) => { const [x, y] = f(p); return `${r(x)} ${r(y)}`; };
  return cmds.map((c) => {
    switch (c.c) {
      case 'M': case 'L': return `${c.c}${P(c.p)}`;
      case 'Q': return `Q${P(c.k)} ${P(c.p)}`;
      case 'C': return `C${P(c.k1)} ${P(c.k2)} ${P(c.p)}`;
      case 'Z': return 'Z';
    }
  }).join(' ');
}

/**
 * Map a display point (page units, y down) to PDF user space for a page with
 * the given /Rotate and crop box. Returns PDF coordinates (y up).
 */
export function displayToPdf(p: Pt, rotate: number, box: { x: number; y: number; width: number; height: number }): Pt {
  const [u, v] = p;
  const W = box.width, H = box.height;
  const r = ((rotate % 360) + 360) % 360;
  let x: number, y: number;
  if (r === 90) { x = v; y = u; }
  else if (r === 180) { x = W - u; y = v; }
  else if (r === 270) { x = W - v; y = H - u; }
  else { x = u; y = H - v; }
  return [box.x + x, box.y + y];
}

/** Points the user can drag to reshape a markup (empty when it can only be moved). */
export function handles(m: Markup): Pt[] {
  return m.kind === 'pen' || m.kind === 'text' || m.kind === 'stamp' || m.kind === 'count' ? [] : m.pts;
}

export function setPoint(m: Markup, i: number, p: Pt): Markup {
  return { ...m, pts: m.pts.map((q, j) => (j === i ? p : q)) };
}

/** Snap `b` so the line a→b runs at a multiple of 45° (Shift while drawing). */
export function snapAngle(a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (!len) return b;
  const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(a[0] + Math.cos(ang) * len), r(a[1] + Math.sin(ang) * len)];
}

/** Inverse of displayToPdf: PDF user space (y up) to display page units (y down). */
export function pdfToDisplay(p: Pt, rotate: number, box: { x: number; y: number; width: number; height: number }): Pt {
  const x = p[0] - box.x, y = p[1] - box.y, W = box.width, H = box.height;
  const r = ((rotate % 360) + 360) % 360;
  if (r === 90) return [y, x];
  if (r === 180) return [W - x, y];
  if (r === 270) return [H - y, W - x];
  return [x, H - y];
}
