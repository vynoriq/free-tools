import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { addTurn, fromTurned, stampBox, stampSizeFor, toTurned, turnedSize, type Turn } from '../src/core/geometry';
import { emptyProject, parseProject } from '../src/core/project';
import { exportMarkedPdf, exportSummaryPdf } from '../src/core/exportPdf';
import { stampAll } from '../src/core/sets';
import { samplePdf } from '../src/core/sample';
import type { Markup, Pt } from '../src/core/types';

const P = { w: 1191, h: 842 };
const stamp = (fs?: number): Markup => ({ id: 's', n: 1, kind: 'stamp', page: 1, pts: [[100, 100]], text: 'FOR INFORMATION\n2026-12-16', note: '', color: '#e5242b', status: 'open', author: '', date: '2026-12-16', source: 'manual', rev: '', ...(fs ? { fs } : {}) });

describe('view rotation', () => {
  it('turns left and right through full circles', () => {
    let t: Turn = 0; for (let i = 0; i < 4; i++) t = addTurn(t, 90); expect(t).toBe(0);
    expect(addTurn(0, -90)).toBe(270); expect(addTurn(270, 90)).toBe(0);
  });
  it('swaps the sheet size on quarter turns', () => {
    expect(turnedSize(P, 90)).toEqual({ w: 842, h: 1191 }); expect(turnedSize(P, 180)).toEqual(P);
  });
  it('puts the top left corner where a clockwise turn puts it', () => {
    expect(toTurned([0, 0], P, 90)).toEqual([842, 0]);
    expect(toTurned([0, 0], P, 180)).toEqual([1191, 842]);
    expect(toTurned([0, 0], P, 270)).toEqual([0, 1191]);
  });
  it('maps every point back to the same page point', () => {
    for (const t of [0, 90, 180, 270] as Turn[]) for (const p of [[0, 0], [12.5, 700], [1191, 842]] as Pt[]) {
      const d = toTurned(p, P, t), s = turnedSize(P, t), b = fromTurned(d, P, t);
      expect(b[0]).toBeCloseTo(p[0]); expect(b[1]).toBeCloseTo(p[1]);
      expect(d[0]).toBeGreaterThanOrEqual(0); expect(d[0]).toBeLessThanOrEqual(s.w); expect(d[1]).toBeLessThanOrEqual(s.h);
    }
  });
});

describe('stamp size', () => {
  it('keeps old stamps the same and grows new ones with the sheet', () => {
    expect(stampSizeFor(P)).toBeUndefined();
    const a1 = stampSizeFor({ w: 2384, h: 1684 })!; expect(a1).toBe(22);
    const s = stampBox(stamp()), b = stampBox(stamp(a1)); expect(b.w / s.w).toBeCloseTo(2, 1); expect(b.h / s.h).toBeCloseTo(2, 1);
  });
  it('keeps stamps on all sheets inside a big sheet', () => {
    const m = stampAll(emptyProject('a.pdf', [{ w: 2384, h: 1684 }]), 'FOR INFORMATION', 'br', { author: '', color: '#0e9f6e' })[0]!;
    const b = stampBox(m); expect(b.x + b.w).toBeLessThan(2384); expect(b.y + b.h).toBeLessThan(1684);
  });
});

describe('names and messages', () => {
  it('uses the PlanMark name in the PDF and in file errors', async () => {
    expect(() => parseProject('{oops', 1)).toThrow(/PlanMark/); expect(() => parseProject('{oops', 1)).not.toThrow(/JSON|Redline/);
    const p = emptyProject('a.pdf', [P]); p.markups = [stamp()];
    const s = await PDFDocument.load(await exportSummaryPdf(p), { updateMetadata: false });
    expect(s.getCreator()).toBe('Vynoriq PlanMark');
    expect((await PDFDocument.load(await exportMarkedPdf(await samplePdf('P01'), p), { updateMetadata: false })).getPageCount()).toBe(2);
  });
});
