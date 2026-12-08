import { describe, expect, it } from 'vitest';
import { FT3_PER_M3, pieceM3, rebarGrid, total, type Piece } from '../src/tools/concrete-calculator/core';

const P = (o: Partial<Piece>): Piece => ({ shape: 'slab', name: '', qty: 1, a: 0, b: 0, c: 0, d: 0, ...o });
const ft3 = (m3: number) => m3 * FT3_PER_M3;

describe('concrete calculator', () => {
  it('slab 10 x 10 ft x 4 in', () => {
    const r = total([P({ a: 10, b: 10, c: 4 })], 'imperial', 0);
    expect(r.ft3).toBeCloseTo(33.333, 2);
    expect(r.yd3).toBeCloseTo(1.2346, 3);
    expect(r.bags.find((b) => b.label.startsWith('80'))!.count).toBe(56);   // matches the usual bag charts
    expect(r.bags.find((b) => b.label.startsWith('60'))!.count).toBe(75);
  });
  it('waste is added on top', () => {
    expect(total([P({ a: 10, b: 10, c: 4 })], 'imperial', 10).ft3).toBeCloseTo(36.667, 2);
  });
  it('round column and stairs', () => {
    expect(ft3(pieceM3(P({ shape: 'column', a: 12, b: 4 }), 'imperial'))).toBeCloseTo(Math.PI, 3);
    expect(ft3(pieceM3(P({ shape: 'stairs', a: 4, b: 3, c: 7, d: 11 }), 'imperial'))).toBeCloseTo(4 * (11 / 12) * (7 / 12) * 6, 3);
    expect(ft3(pieceM3(P({ shape: 'column', a: 12, b: 4, qty: 3 }), 'imperial'))).toBeCloseTo(3 * Math.PI, 3);
  });
  it('metric slab and bags', () => {
    const r = total([P({ a: 3, b: 3, c: 100 })], 'metric', 0);
    expect(r.m3).toBeCloseTo(0.9, 6);
    expect(r.bags.find((b) => b.label.startsWith('25'))!.count).toBe(77);
  });
  it('metric rebar spacing in mm', () => {
    // 3 x 3 m slab, 300 mm spacing, 75 mm edge: 2.85 m each way -> 10 bars each way
    expect(rebarGrid(P({ a: 3, b: 3, c: 100 }), 'metric', 300).bars).toBe(20);
  });
  it('rebar grid', () => {
    // 10 x 10 ft slab, 12 in spacing, 3 in edge: 9.5 ft each way -> 10 bars each way of 9.5 ft
    expect(rebarGrid(P({ a: 10, b: 10, c: 4 }), 'imperial', 12)).toEqual({ bars: 20, length: 190 });
  });
});

describe('weight', () => {
  it('1 cubic yard weighs about 4,050 lb; 1 m³ about 2,400 kg', () => {
    const y = total([{ shape: 'slab', name: '', qty: 1, a: 3, b: 3, c: 36, d: 0 }], 'imperial', 0);
    expect(y.yd3).toBeCloseTo(1, 6);
    expect(Math.round(y.lb)).toBe(4045);
    const m = total([{ shape: 'slab', name: '', qty: 1, a: 1, b: 1, c: 1000, d: 0 }], 'metric', 0);
    expect(m.kg).toBeCloseTo(2400, 6);
  });
});
