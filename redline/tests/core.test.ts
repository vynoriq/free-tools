import { PDFDocument, degrees } from 'pdf-lib';
import { cloudPath, displayToPdf, hit, toSvgD, boxFrom, simplify, markupBox } from '../src/core/geometry';
import { findChanges, mergeOverlaps } from '../src/core/diff';
import { carryOver, guessFromName, logCsv, parseProject, emptyProject, latin1, nextNumber } from '../src/core/project';
import { exportMarkedPdf } from '../src/core/exportPdf';
import { samplePdf } from '../src/core/sample';
import type { Markup } from '../src/core/types';

const mk = (o: Partial<Markup>): Markup => ({
  id: 'x', n: 1, kind: 'cloud', page: 1, pts: [[100, 100], [200, 160]], note: '', color: '#e5242b',
  status: 'open', author: 'QA', date: '2026-11-27', source: 'manual', rev: 'P01', ...o,
});

describe('geometry', () => {
  it('cloud bumps bulge outwards', () => {
    const b = boxFrom([100, 100], [200, 160]);
    const cmds = cloudPath(b);
    const ctrl = cmds.filter((c) => c.c === 'Q').map((c) => (c as { k: readonly [number, number] }).k);
    // Every control point lies outside (or on) the box.
    for (const [x, y] of ctrl) {
      const inside = x > b.x + 0.01 && x < b.x + b.w - 0.01 && y > b.y + 0.01 && y < b.y + b.h - 0.01;
      expect(inside).toBe(false);
    }
    expect(toSvgD(cmds)).toMatch(/^M100 100 Q/);
  });

  it('maps display points to PDF space for every rotation', () => {
    const box = { x: 0, y: 0, width: 600, height: 400 };
    expect(displayToPdf([0, 0], 0, box)).toEqual([0, 400]);
    expect(displayToPdf([10, 20], 0, box)).toEqual([10, 380]);
    // 90: displayed sheet is 400 wide, 600 tall; top-left is PDF origin.
    expect(displayToPdf([0, 0], 90, box)).toEqual([0, 0]);
    expect(displayToPdf([400, 600], 90, box)).toEqual([600, 400]);
    expect(displayToPdf([0, 0], 180, box)).toEqual([600, 0]);
    expect(displayToPdf([0, 0], 270, box)).toEqual([600, 400]);
    expect(displayToPdf([0, 0], 0, { x: 10, y: 20, width: 100, height: 50 })).toEqual([10, 70]);
  });

  it('hits shapes, lines and tags', () => {
    expect(hit(mk({}), [150, 130])).toBe(true);
    expect(hit(mk({}), [400, 400])).toBe(false);
    const line = mk({ kind: 'line', pts: [[0, 0], [100, 0]] });
    expect(hit(line, [50, 3])).toBe(true);
    expect(hit(line, [50, 30])).toBe(false);
    expect(markupBox(mk({ kind: 'text', pts: [[10, 50]], text: 'two\nlines' })).h).toBeGreaterThan(20);
  });

  it('simplifies pen strokes', () => {
    expect(simplify([[0, 0], [0.5, 0], [3, 0], [3.2, 0], [6, 0]])).toEqual([[0, 0], [3, 0], [6, 0]]);
  });
});

describe('find changes', () => {
  const W = 120, H = 80;
  const blank = () => new Uint8Array(W * H).fill(255);
  const rect = (g: Uint8Array, x: number, y: number, w: number, h: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j * W + i] = 0;
  };

  it('finds nothing in identical images', () => {
    const a = blank(); rect(a, 10, 10, 30, 4);
    expect(findChanges(a, a.slice(), W, H)).toEqual([]);
  });

  it('ignores a one-pixel shift (anti-aliasing)', () => {
    const a = blank(), b = blank();
    rect(a, 10, 10, 40, 3); rect(b, 11, 10, 40, 3);
    expect(findChanges(a, b, W, H)).toEqual([]);
  });

  it('finds a moved wall as one region around old and new position', () => {
    const a = blank(), b = blank();
    rect(a, 20, 10, 4, 50); rect(b, 40, 10, 4, 50);
    const r = findChanges(a, b, W, H);
    expect(r.length).toBe(1);
    expect(r[0]!.x).toBeLessThanOrEqual(20);
    expect(r[0]!.x + r[0]!.w).toBeGreaterThanOrEqual(44);
  });

  it('keeps separate edits apart', () => {
    const a = blank(), b = blank();
    rect(b, 5, 5, 10, 10); rect(b, 95, 60, 10, 10);
    expect(findChanges(a, b, W, H).length).toBe(2);
  });

  it('merges overlapping boxes', () => {
    expect(mergeOverlaps([{ x: 0, y: 0, w: 10, h: 10, pixels: 1 }, { x: 5, y: 5, w: 10, h: 10, pixels: 1 }]))
      .toEqual([{ x: 0, y: 0, w: 15, h: 15, pixels: 2 }]);
  });
});

describe('project', () => {
  it('reads drawing number and revision from file names', () => {
    expect(guessFromName('AC652-AFE-ZZ-01-DR-A-1001_P02.pdf')).toEqual({ drawing: 'AC652-AFE-ZZ-01-DR-A-1001', rev: 'P02' });
    expect(guessFromName('PRJ-ME-SD-0042 Rev 3.pdf')).toEqual({ drawing: 'PRJ-ME-SD-0042', rev: 'REV3' });
    expect(guessFromName('pump room.pdf')).toEqual({ drawing: 'pump room', rev: '' });
  });

  it('round-trips a project and repairs bad numbers', () => {
    const p = emptyProject('A-1_P01.pdf', [{ w: 100, h: 100 }]);
    p.markups = [mk({ n: 3 }), mk({ id: 'y', n: 3 }), mk({ id: 'z', page: 9 })];
    const back = parseProject(JSON.stringify(p), 1);
    expect(back.markups.map((m) => m.n)).toEqual([3, 4]);
    expect(() => parseProject('{"app":"other"}', 1)).toThrow(/not a PlanMark/);
    expect(() => parseProject('nope', 1)).toThrow(/could not be read as PlanMark/);
    expect(nextNumber(back.markups)).toBe(5);
  });

  it('carries markups to a new revision, scaling and dropping pages', () => {
    const r = carryOver([mk({}), mk({ id: 'b', page: 2 })], [{ w: 100, h: 100 }, { w: 100, h: 100 }], [{ w: 200, h: 100 }]);
    expect(r.kept[0]!.pts[0]).toEqual([200, 100]);
    expect(r.dropped.length).toBe(1);
  });

  it('writes an Excel-friendly log', () => {
    const p = emptyProject('A-1_P01.pdf', [{ w: 100, h: 100 }]);
    p.markups = [mk({ note: 'Wall moved 600mm, see "site"' })];
    const csv = logCsv(p);
    expect(csv.startsWith('﻿No,Drawing')).toBe(true);
    expect(csv).toContain('"Wall moved 600mm, see ""site"""');
  });

  it('cleans text for standard PDF fonts', () => {
    expect(latin1('“ok” — done… سلام')).toBe('"ok" - done... ????');
  });
});

describe('PDF export', () => {
  it('draws markups and appends the log page', async () => {
    const src = await samplePdf('P01');
    const p = emptyProject('DEMO_P01.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [
      mk({}), mk({ id: 'b', n: 2, kind: 'arrow', pts: [[10, 10], [80, 90]], note: 'Pump moved' }),
      mk({ id: 'c', n: 3, kind: 'text', pts: [[300, 300]], text: 'AS BUILT\nسلام' }),
      mk({ id: 'd', n: 4, kind: 'pen', pts: [[1, 1], [5, 9], [20, 4]] }),
      mk({ id: 'e', n: 5, status: 'void' }),
    ];
    const out = await exportMarkedPdf(src, p);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    expect(out.length).toBeGreaterThan(src.length);
  });

  it('handles a rotated page', async () => {
    const d = await PDFDocument.create();
    d.addPage([600, 400]).setRotation(degrees(90));
    const src = await d.save();
    const p = emptyProject('r.pdf', [{ w: 400, h: 600 }]);
    p.markups = [mk({})];
    const out = await exportMarkedPdf(src, p, { includeLog: false });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});

import { calibrate, centroid, formatArea, formatLength, polygonArea, quantity, quantityPlain, ratioLabel, scaleFromRatio, MM_PER_PT } from '../src/core/measure';
import { handles, setPoint, stampBox, shapePath } from '../src/core/geometry';

describe('measurement', () => {
  it('turns drawing ratios into site millimetres', () => {
    expect(scaleFromRatio(50)).toBeCloseTo(MM_PER_PT * 50);
    expect(ratioLabel(scaleFromRatio(100))).toBe('1:100');
    expect(ratioLabel(scaleFromRatio(33.3))).toBe('1:33');
  });

  it('calibrates from a known dimension', () => {
    expect(calibrate([0, 0], [100, 0], 6000)).toBe(60);
    expect(() => calibrate([0, 0], [0, 0], 10)).toThrow();
    expect(() => calibrate([0, 0], [10, 0], 0)).toThrow();
  });

  it('measures length, area, perimeter and count', () => {
    const k = 10; // 10 mm per point
    const len = mk({ kind: 'length', pts: [[0, 0], [300, 400]] });
    expect(quantity(len, k)!.value).toBe(5000);
    expect(quantity(len, k)!.text).toBe('5.00 m');
    const area = mk({ kind: 'area', pts: [[0, 0], [100, 0], [100, 50], [0, 50]] });
    const q = quantity(area, k)!;
    expect(q.value).toBe(500000 * 1000 / 1000 * 1 * 1); // 100*50 pt² × 100 = 500,000 mm²
    expect(q.text).toBe('0.50 m²');
    expect(q.extra).toBe('perimeter 3.00 m');
    expect(quantity(mk({ kind: 'count', pts: [[0, 0], [5, 5], [9, 9]] }), undefined)!.text).toBe('3 nr');
    expect(quantityPlain(quantity(len, undefined))).toBe('Scale not set');
    expect(quantity(mk({}), k)).toBeNull();
  });

  it('formats and finds centres', () => {
    expect(formatLength(450)).toBe('450 mm');
    expect(formatLength(12345)).toBe('12.35 m');
    expect(formatArea(2_500_000)).toBe('2.50 m²');
    expect(polygonArea([[0, 0], [4, 0], [4, 3]])).toBe(6);
    expect(centroid([[0, 0], [10, 0], [10, 10], [0, 10]])).toEqual([5, 5]);
  });
});

describe('editing and stamps', () => {
  it('reshapes by handle and keeps pens fixed', () => {
    const m = mk({ kind: 'rect' });
    expect(handles(m).length).toBe(2);
    expect(setPoint(m, 1, [300, 300]).pts[1]).toEqual([300, 300]);
    expect(handles(mk({ kind: 'pen' }))).toEqual([]);
  });

  it('sizes stamps from their wording', () => {
    const short = stampBox(mk({ kind: 'stamp', pts: [[0, 0]], text: 'OK' }));
    const long = stampBox(mk({ kind: 'stamp', pts: [[0, 0]], text: 'REVISE & RESUBMIT\n2026-11-27 · QA' }));
    expect(long.w).toBeGreaterThan(short.w);
    expect(long.h).toBeGreaterThan(short.h);
    expect(shapePath(mk({ kind: 'stamp', pts: [[0, 0]], text: 'OK' })).length).toBeGreaterThan(4);
  });

  it('exports measurements, stamps and the quantity column', async () => {
    const src = await samplePdf('P01');
    const p = emptyProject('DEMO_P01.pdf', [{ w: 1191, h: 842 }]);
    p.scales = { '1': scaleFromRatio(50) };
    p.markups = [
      mk({ kind: 'length', pts: [[100, 100], [400, 100]] }),
      mk({ id: 'a', n: 2, kind: 'area', pts: [[10, 10], [200, 10], [200, 90]] }),
      mk({ id: 'c', n: 3, kind: 'count', pts: [[50, 50], [60, 70]] }),
      mk({ id: 's', n: 4, kind: 'stamp', pts: [[600, 300]], text: 'APPROVED AS NOTED\n2026-11-27 · DEMO' }),
    ];
    const out = await exportMarkedPdf(src, p);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
    expect(logCsv(p)).toContain(',Quantity,');
    expect(logCsv(p)).toContain('5.29 m');
  });

  it('keeps scales when reading a saved file', () => {
    const p = emptyProject('A_P01.pdf', [{ w: 100, h: 100 }]);
    p.scales = { '1': 17.6, '7': 3, x: 2 } as Record<string, number>;
    expect(parseProject(JSON.stringify(p), 1).scales).toEqual({ '1': 17.6 });
  });
});

import { cloudLoop, ellipsePts, calloutBox } from '../src/core/geometry';

describe('cloud options and new shapes', () => {
  const ctrl = (cmds: ReturnType<typeof cloudLoop>) => cmds.filter((c) => c.c === 'Q').map((c) => (c as { k: readonly [number, number] }).k);
  const inPoly = (p: readonly [number, number], poly: readonly (readonly [number, number])[]) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  it('bulges outwards whichever way the polygon was drawn', () => {
    const tri: [number, number][] = [[0, 0], [200, 0], [100, 150]];
    for (const poly of [tri, [...tri].reverse()]) for (const k of ctrl(cloudLoop(poly))) expect(inPoly(k, tri)).toBe(false);
  });
  it('makes oval clouds and sizes arcs', () => {
    const pts = ellipsePts({ x: 0, y: 0, w: 200, h: 100 }, 18);
    expect(pts.length).toBeGreaterThan(8);
    const small = shapePath(mk({ cloud: 'rect', arc: 5 })).length, big = shapePath(mk({ cloud: 'rect', arc: 15 })).length;
    expect(small).toBeGreaterThan(big);
    expect(shapePath(mk({ cloud: 'ellipse' })).length).toBeGreaterThan(8);
    expect(shapePath(mk({ cloud: 'poly', pts: [[0, 0], [100, 0], [50, 80]] })).length).toBeGreaterThan(6);
  });
  it('lays out callouts and keeps the leader outside the box', () => {
    const m = mk({ kind: 'callout', pts: [[10, 200], [100, 100]], text: 'Check sleeve\nsize' });
    const b = calloutBox(m);
    expect(b.h).toBeGreaterThan(20);
    expect(hit(m, [10, 200], 4)).toBe(true);
    expect(markupBox(m).y).toBe(100);
  });
  it('exports the new kinds with fill and dashes', async () => {
    const src = await samplePdf('P01');
    const p = emptyProject('A_P01.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [
      mk({ cloud: 'ellipse', fill: true, dash: true }), mk({ id: 'p', n: 2, cloud: 'poly', pts: [[10, 10], [90, 20], [40, 80]] }),
      mk({ id: 'e', n: 3, kind: 'ellipse' }), mk({ id: 'g', n: 4, kind: 'polygon', pts: [[10, 10], [90, 20], [40, 80]], fill: true }),
      mk({ id: 'l', n: 5, kind: 'polyline', pts: [[10, 10], [90, 20], [40, 80]] }), mk({ id: 'h', n: 6, kind: 'highlight' }),
      mk({ id: 'c', n: 7, kind: 'callout', pts: [[10, 300], [120, 260]], text: 'Sleeve 100 dia' }),
    ];
    const out = await exportMarkedPdf(src, p);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
    const back = parseProject(JSON.stringify(p), 1);
    expect(back.markups[0]).toMatchObject({ cloud: 'ellipse', fill: true, dash: true });
    expect(back.markups[6]!.text).toBe('Sleeve 100 dia');
  });
});

import { noteBox } from '../src/core/geometry';
describe('Cloud + note', () => {
  it('places a note box with a leader and exports it', async () => {
    const m = mk({ label: true, text: 'Duct moved', pts: [[100, 100], [200, 160], [240, 50]] });
    const nb = noteBox(m)!;
    expect(nb.x).toBe(240);
    expect(markupBox(m).x + markupBox(m).w).toBeGreaterThan(240);
    expect(hit(m, [250, 55])).toBe(true);
    const p = emptyProject('A_P01.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [m, mk({ id: 'n', n: 2, label: true, text: 'Default spot' })];
    const out = await exportMarkedPdf(await samplePdf('P01'), p);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
    expect(parseProject(JSON.stringify(p), 1).markups[0]).toMatchObject({ label: true, text: 'Duct moved' });
    expect(logCsv(p)).toContain('Duct moved');
  });
});

import { derived, quantityLine, takeoff } from '../src/core/measure';
import { snapAngle } from '../src/core/geometry';
import { takeoffCsv, takeoffSummary } from '../src/core/project';
describe('take-off (v0.4)', () => {
  const sc = 10; // 10 mm on site per point
  it('length x height gives a wall area; area x depth gives a volume', () => {
    const wall = mk({ kind: 'length', pts: [[0, 0], [300, 0]], depth: 3000 }); // 3 m long, 3 m high
    expect(derived(wall, sc)!.value).toBe(3000 * 3000);
    expect(derived(wall, sc)!.text).toBe('9.00 m²');
    expect(quantityLine(wall, sc)).toBe('3.00 m x 3000 mm = 9.00 m2');
    const slab = mk({ kind: 'area', pts: [[0, 0], [400, 0], [400, 500], [0, 500]], depth: 150 }); // 4 x 5 m, 150 deep
    expect(derived(slab, sc)!.text).toBe('3.00 m³');
    expect(derived(slab, undefined)).toBeNull();
    expect(derived(mk({ kind: 'count', pts: [[1, 1]], depth: 100 }), sc)).toBeNull();
  });
  it('totals per group, ungrouped last, void left out', () => {
    const ms = [
      mk({ id: 'a', kind: 'length', pts: [[0, 0], [100, 0]], group: 'Blockwork', depth: 3000 }),
      mk({ id: 'b', n: 2, kind: 'length', pts: [[0, 0], [50, 0]] }),
      mk({ id: 'c', n: 3, kind: 'length', pts: [[0, 0], [200, 0]], group: 'Blockwork' }),
      mk({ id: 'd', n: 4, kind: 'count', pts: [[1, 1], [2, 2]], group: 'Doors' }),
      mk({ id: 'e', n: 5, kind: 'length', pts: [[0, 0], [999, 0]], group: 'Blockwork', status: 'void' }),
    ];
    const rows = takeoff(ms, () => sc);
    expect(rows.map((r) => r.group)).toEqual(['Blockwork', 'Doors', '']);
    expect(rows[0]).toMatchObject({ items: 2, length: 3000, area: 3e6 });
    expect(takeoffSummary(rows[0]!)).toBe('3.00 m · 3.00 m²');
    expect(rows[1]!.count).toBe(2);
    const p = emptyProject('X-DR-1_P01.pdf', [{ w: 1000, h: 1000 }]);
    p.markups = ms; p.scales = { '1': sc };
    const csv = takeoffCsv(p);
    expect(csv).toContain('Blockwork,2,3.00,3.00,,,');
    expect(csv).toContain('Not grouped,1,0.50');
    expect(logCsv(p)).toContain('Blockwork');
    const back = parseProject(JSON.stringify(p), 1);
    expect(back.markups[0]).toMatchObject({ group: 'Blockwork', depth: 3000 });
  });
  it('snaps lines to 45 degree steps', () => {
    expect(snapAngle([0, 0], [100, 4])).toEqual([100.08, 0]);
    const d = snapAngle([0, 0], [50, 46]);
    expect(Math.abs(d[0] - d[1])).toBeLessThan(0.01);
    expect(snapAngle([5, 5], [5, 5])).toEqual([5, 5]);
  });
});
