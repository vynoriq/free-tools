import type { Markup, Pt } from './types';
import { boxFrom, circlePath, type Box, type Cmd } from './geometry';

/**
 * 2.0 symbol library for the Tool Chest. Every symbol is drawn on a 24 x 24 grid with plain
 * lines and curves (no fonts, no images), so it scales to any box and writes into the PDF exactly.
 * They are generic drafting symbols, drawn for PlanMark.
 */
export interface SymbolDef {
  id: string;
  label: string;
  /** Outline, stroked in the markup colour. */
  stroke: Cmd[];
  /** Parts filled in the markup colour. */
  solid?: Cmd[];
  /** Where the symbol's own text goes (centre and size on the 24 grid) and the default wording. */
  text?: { x: number; y: number; size: number; def: string };
  group: 'Drafting' | 'Building services' | 'Review';
}

const M = (x: number, y: number): Cmd => ({ c: 'M', p: [x, y] });
const L = (x: number, y: number): Cmd => ({ c: 'L', p: [x, y] });
const Z: Cmd = { c: 'Z' };
const C = (cx: number, cy: number, r: number) => circlePath(cx, cy, r);

export const SYMBOLS: readonly SymbolDef[] = [
  { id: 'north', label: 'North arrow', group: 'Drafting', stroke: [...C(12, 13, 9), M(12, 1.5), L(12, 4)], solid: [M(12, 4), L(16, 19), L(12, 15.5), L(8, 19), Z] },
  { id: 'grid', label: 'Grid bubble', group: 'Drafting', stroke: C(12, 12, 10.5), text: { x: 12, y: 12, size: 10, def: 'A' } },
  { id: 'section', label: 'Section mark', group: 'Drafting', stroke: [...C(11, 12, 8), M(3, 12), L(19, 12)], solid: [M(19, 7), L(23.5, 12), L(19, 17), Z], text: { x: 11, y: 8.6, size: 5.5, def: '1' } },
  { id: 'detail', label: 'Detail callout', group: 'Drafting', stroke: [...C(12, 12, 10), M(2, 12), L(22, 12)], text: { x: 12, y: 7.4, size: 6, def: '5' } },
  { id: 'level', label: 'Level datum', group: 'Drafting', stroke: [...C(6, 12, 4.5), M(10.5, 12), L(23.5, 12)], solid: [M(6, 7.5), L(6, 12), L(1.5, 12), { c: 'Q', k: [1.6, 7.6], p: [6, 7.5] }, Z, M(6, 12), L(10.5, 12), { c: 'Q', k: [10.4, 16.4], p: [6, 16.5] }, Z], text: { x: 17, y: 8.5, size: 4.6, def: '+0.000' } },
  { id: 'revision', label: 'Revision triangle', group: 'Review', stroke: [M(12, 2), L(22.5, 21), L(1.5, 21), Z], text: { x: 12, y: 14.5, size: 8, def: '1' } },
  { id: 'door', label: 'Door tag', group: 'Drafting', stroke: [M(5, 5), L(19, 5), L(23, 12), L(19, 19), L(5, 19), L(1, 12), Z], text: { x: 12, y: 12, size: 6.5, def: 'D01' } },
  { id: 'window', label: 'Window tag', group: 'Drafting', stroke: [M(12, 2), L(22, 12), L(12, 22), L(2, 12), Z], text: { x: 12, y: 12, size: 6.5, def: 'W1' } },
  { id: 'column', label: 'Column', group: 'Drafting', stroke: [M(4, 4), L(20, 4), L(20, 20), L(4, 20), Z, M(4, 4), L(20, 20), M(20, 4), L(4, 20)] },
  { id: 'spot', label: 'Spot level', group: 'Drafting', stroke: [M(12, 3), L(12, 21), M(3, 12), L(21, 12), ...C(12, 12, 5)] },
  { id: 'light', label: 'Light fitting', group: 'Building services', stroke: [...C(12, 12, 9), M(5.6, 5.6), L(18.4, 18.4), M(18.4, 5.6), L(5.6, 18.4)] },
  { id: 'socket', label: 'Socket outlet', group: 'Building services', stroke: [...C(12, 12, 8), M(9, 4), L(9, 20), M(15, 4), L(15, 20)] },
  { id: 'switch', label: 'Light switch', group: 'Building services', stroke: C(12, 12, 9), text: { x: 12, y: 12, size: 9, def: 'S' } },
  { id: 'smoke', label: 'Smoke detector', group: 'Building services', stroke: C(12, 12, 10), text: { x: 12, y: 12, size: 8, def: 'SD' } },
  { id: 'sprinkler', label: 'Sprinkler head', group: 'Building services', stroke: [...C(12, 12, 6), M(12, 2), L(12, 6), M(12, 18), L(12, 22), M(2, 12), L(6, 12), M(18, 12), L(22, 12)], solid: C(12, 12, 2) },
  { id: 'extinguisher', label: 'Fire extinguisher', group: 'Building services', stroke: [M(3, 3), L(21, 3), L(21, 21), L(3, 21), Z], text: { x: 12, y: 12, size: 8, def: 'FE' } },
  { id: 'check', label: 'Checked', group: 'Review', stroke: [M(3.5, 12.5), L(9.5, 18.5), L(20.5, 5.5)] },
  { id: 'cross', label: 'Not accepted', group: 'Review', stroke: [M(5, 5), L(19, 19), M(19, 5), L(5, 19)] },
  { id: 'question', label: 'Query', group: 'Review', stroke: C(12, 12, 10), text: { x: 12, y: 12, size: 12, def: '?' } },
  { id: 'pin', label: 'Location pin', group: 'Review', stroke: [M(12, 22), L(5.5, 12.5), { c: 'C', k1: [1.5, 6], k2: [6.5, 1.5], p: [12, 1.5] }, { c: 'C', k1: [17.5, 1.5], k2: [22.5, 6], p: [18.5, 12.5] }, Z, ...C(12, 8.5, 3)] },
];

export function symbolDef(id: string | undefined): SymbolDef {
  return SYMBOLS.find((s) => s.id === id) ?? SYMBOLS[0]!;
}

/** Map the 24 grid to the markup's box. */
function fit(b: Box): (p: Pt) => Pt {
  return ([x, y]) => [b.x + (x / 24) * b.w, b.y + (y / 24) * b.h];
}
function mapCmds(cmds: readonly Cmd[], f: (p: Pt) => Pt): Cmd[] {
  return cmds.map((c) => {
    switch (c.c) {
      case 'M': case 'L': return { c: c.c, p: f(c.p) };
      case 'Q': return { c: 'Q', k: f(c.k), p: f(c.p) };
      case 'C': return { c: 'C', k1: f(c.k1), k2: f(c.k2), p: f(c.p) };
      case 'Z': return c;
    }
  });
}

const boxOf = (m: Markup): Box => boxFrom(m.pts[0] ?? [0, 0], m.pts[1] ?? m.pts[0] ?? [0, 0]);

export function symbolStroke(m: Markup): Cmd[] { return mapCmds(symbolDef(m.symbol).stroke, fit(boxOf(m))); }
export function symbolSolid(m: Markup): Cmd[] { const d = symbolDef(m.symbol); return d.solid ? mapCmds(d.solid, fit(boxOf(m))) : []; }

/** The symbol's own text (e.g. grid letter), centred, or null. */
export function symbolText(m: Markup): { x: number; y: number; size: number; text: string } | null {
  const d = symbolDef(m.symbol); if (!d.text) return null;
  const b = boxOf(m);
  const text = (m.text ?? d.text.def).split('\n')[0] ?? '';
  if (!text) return null;
  const [x, y] = fit(b)([d.text.x, d.text.y]);
  return { x, y, size: Math.max(3, (d.text.size / 24) * Math.min(b.w, b.h)), text };
}
