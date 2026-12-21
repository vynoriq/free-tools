import { describe, expect, it } from 'vitest';
import { lineLength, listQuantity, quantity, quantityLine, scaleFromRatio, sheetQuantity, takeoff } from '../src/core/measure';
import { emptyProject, logRows, parseProject, takeoffRows } from '../src/core/project';
import type { Markup } from '../src/core/types';

const mk = (o: Partial<Markup>): Markup => ({ id: 'a', n: 1, kind: 'line', page: 1, pts: [[0, 0], [300, 400]], note: '', color: '#e11d2e', status: 'open', author: '', date: '2026-12-16', source: 'manual', rev: '', ...o });
const sc = scaleFromRatio(100);

describe('length on plain lines', () => {
  it('matches the Length tool for line, arrow and polyline', () => {
    const want = quantity(mk({ kind: 'length' }), sc)!.value;
    for (const kind of ['line', 'arrow', 'polyline'] as const) expect(lineLength(mk({ kind }), sc)!.value).toBeCloseTo(want, 6);
    expect(lineLength(mk({ kind: 'polyline', pts: [[0, 0], [100, 0], [100, 50]] }), 1)!.value).toBeCloseTo(150, 6);
    expect(lineLength(mk({ kind: 'rect' }), sc)).toBeNull();
  });
  it('prints on the sheet only when ticked and scaled', () => {
    expect(sheetQuantity(mk({}), sc)).toBeNull();
    expect(sheetQuantity(mk({ showLen: true }), undefined)).toBeNull();
    expect(sheetQuantity(mk({ showLen: true }), sc)!.text).toBe(quantity(mk({ kind: 'length' }), sc)!.text);
  });
  it('shows in the list and log, blank without a scale', () => {
    expect(listQuantity(mk({}), undefined)).toBeNull();
    expect(quantityLine(mk({}), undefined)).toBe('');
    const p = { ...emptyProject('x.pdf', [{ w: 800, h: 600 }]), markups: [mk({})], scales: { '1': sc } };
    expect(logRows(p)[1]![8]).toBe(quantityLine(mk({ kind: 'length' }), sc));
  });
  it('never counts in the take-off, even with a group or height', () => {
    const ms = [mk({ group: 'Walls', depth: 3000, showLen: true }), mk({ id: 'b', kind: 'arrow' }), mk({ id: 'c', kind: 'polyline' })];
    expect(takeoff(ms, () => sc)).toEqual([]);
    expect(takeoffRows({ ...emptyProject('x.pdf', [{ w: 800, h: 600 }]), markups: ms, scales: { '1': sc } }).length).toBeLessThanOrEqual(2);
  });
  it('keeps the tick when saved and opened again, for lines only', () => {
    const p = { ...emptyProject('x.pdf', [{ w: 800, h: 600 }]), markups: [mk({ showLen: true }), mk({ id: 'b', n: 2, kind: 'rect', showLen: true })] };
    const ms = parseProject(JSON.stringify(p), 1).markups;
    expect(ms[0]!.showLen).toBe(true); expect(ms[1]!.showLen).toBeUndefined();
  });
});
