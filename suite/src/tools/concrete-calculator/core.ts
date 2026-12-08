/* Concrete Calculator: pure maths (no DOM), so it can be tested.
   Everything is worked out in cubic metres inside, then shown in the units the user picked. */

export type Units = 'imperial' | 'metric';
export type Shape = 'slab' | 'footing' | 'wall' | 'column' | 'stairs';

/** One piece of the job. Imperial: lengths in feet, thickness/diameter/rise/run in inches. Metric: metres and millimetres (UK and EU sizes like 100 mm). */
export interface Piece {
  shape: Shape; name: string; qty: number;
  a: number;   // slab/footing/wall: length · column: diameter · stairs: width
  b: number;   // slab/footing: width · wall: height · column: height · stairs: number of steps
  c: number;   // slab/footing: thickness · wall: thickness · stairs: rise per step
  d: number;   // stairs only: run (tread depth) per step; also platform depth (0 = none) is not used
}

export const FT = 0.3048, IN = 0.0254, M3_PER_YD3 = 0.764554857984, FT3_PER_M3 = 35.3146667;
/** Dry pre-mixed concrete yields about 0.6 cubic feet per 80 lb bag (≈ 2,130 kg per m³ of mix). Other bags scale by weight. */
export const MIX_KG_PER_M3 = 2130;
export const BAGS_US = [{ id: '40', label: '40 lb bag', yieldFt3: 0.30 }, { id: '60', label: '60 lb bag', yieldFt3: 0.45 }, { id: '80', label: '80 lb bag', yieldFt3: 0.60 }];
export const BAGS_METRIC = [{ id: '20', label: '20 kg bag', kg: 20 }, { id: '25', label: '25 kg bag', kg: 25 }];

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Volume of one piece (times its quantity) in cubic metres. */
export function pieceM3(p: Piece, u: Units): number {
  const L = u === 'imperial' ? FT : 1;          // long sizes: feet or metres
  const S = u === 'imperial' ? IN : 0.001;      // short sizes: inches or millimetres
  const q = Math.max(0, Math.round(p.qty || 0));
  let v = 0;
  switch (p.shape) {
    case 'slab': case 'footing': v = pos(p.a) * L * pos(p.b) * L * pos(p.c) * S; break;
    case 'wall': v = pos(p.a) * L * pos(p.b) * L * pos(p.c) * S; break;
    case 'column': { const r = (pos(p.a) * S) / 2; v = Math.PI * r * r * pos(p.b) * L; break; }
    case 'stairs': {
      // a = width (ft/m), b = steps, c = rise (in/mm), d = run (in/mm). Step i is a block i rises tall.
      const n = Math.max(0, Math.round(pos(p.b))), w = pos(p.a) * L, rise = pos(p.c) * S, run = pos(p.d) * S;
      v = w * run * rise * (n * (n + 1)) / 2; break;
    }
  }
  return v * q;
}

export interface Result { m3: number; yd3: number; ft3: number; withWaste: number; bags: { label: string; count: number }[]; kg: number; lb: number }

/** Normal-weight hardened concrete is about 2,400 kg per m³ (about 4,050 lb per cubic yard). */
export const CONCRETE_KG_PER_M3 = 2400;
export const LB_PER_KG = 2.20462262;

export function total(pieces: Piece[], u: Units, wastePct: number): Result {
  const m3 = pieces.reduce((s, p) => s + pieceM3(p, u), 0);
  const withWaste = m3 * (1 + Math.max(0, wastePct) / 100);
  const ft3 = withWaste * FT3_PER_M3;
  const bags = u === 'imperial'
    ? BAGS_US.map((b) => ({ label: b.label, count: Math.ceil(round6(ft3 / b.yieldFt3)) }))
    : BAGS_METRIC.map((b) => ({ label: b.label, count: Math.ceil(round6(withWaste / (b.kg / MIX_KG_PER_M3))) }));
  const kg = withWaste * CONCRETE_KG_PER_M3;
  return { m3, yd3: withWaste / M3_PER_YD3, ft3, withWaste, bags, kg, lb: kg * LB_PER_KG };
}
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;   // so 10.0000001 bags is 10, not 11

/** Rebar grid for a slab: bars each way at a spacing (inches or mm), 3 in / 75 mm in from the edges. Returns bar count and total length (ft or m). */
export function rebarGrid(p: Piece, u: Units, spacing: number): { bars: number; length: number } {
  if (p.shape !== 'slab' || !(spacing > 0)) return { bars: 0, length: 0 };
  const edge = u === 'imperial' ? 3 / 12 : 0.075, sp = u === 'imperial' ? spacing / 12 : spacing / 1000;
  const L = pos(p.a) - 2 * edge, W = pos(p.b) - 2 * edge;
  if (L <= 0 || W <= 0) return { bars: 0, length: 0 };
  const alongL = Math.floor(W / sp) + 1, alongW = Math.floor(L / sp) + 1;   // bars running the length, and across
  const q = Math.max(0, Math.round(p.qty || 0));
  return { bars: (alongL + alongW) * q, length: (alongL * L + alongW * W) * q };
}

export const fmt = (n: number, d = 2) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
