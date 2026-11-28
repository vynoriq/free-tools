import { bestSheet, mmToPx, PRESETS, sheetLayout } from '../src/tools/passport-photo/core';

describe('Passport Photo', () => {
  it('converts mm to 300 dpi pixels', () => {
    expect(mmToPx(35)).toBe(413);
    expect(mmToPx(45)).toBe(531);
    expect(mmToPx(25.4)).toBe(300);
  });
  it('lays copies on a sheet without overlap', () => {
    const spots = sheetLayout(100, 100, 340, 230, 10);
    expect(spots.length).toBe(6);
    expect(spots[1]!.x - spots[0]!.x).toBe(110);
    expect(sheetLayout(500, 500, 100, 100, 10)).toEqual([]);
  });
  it('fits 6+ Pakistan photos on a 4x6 sheet', () => {
    const p = PRESETS.find((x) => x.id === 'pk')!;
    const s = bestSheet(mmToPx(p.w), mmToPx(p.h), mmToPx(2));
    expect(s.spots.length).toBeGreaterThanOrEqual(6);
    for (const sp of s.spots) { expect(sp.x + mmToPx(p.w)).toBeLessThanOrEqual(s.w); expect(sp.y + mmToPx(p.h)).toBeLessThanOrEqual(s.h); }
  });
});
