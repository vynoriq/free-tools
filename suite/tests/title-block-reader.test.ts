import { extract, fromFileName, toLines, type Item } from '../src/tools/title-block-reader/core';

// A made-up title block in the bottom-right of an A1 sheet.
const ti = (str: string, x: number, y: number, w = 0.06): Item => ({ str, x, y, w, h: 0.008 });
const block: Item[] = [
  ti('GENERAL NOTES', 0.05, 0.05, 0.1), ti('1. ALL DIMENSIONS IN MM', 0.05, 0.07, 0.2),
  ti('PROJECT', 0.62, 0.62), ti('SAMPLE TOWER - PRJ01', 0.62, 0.635, 0.2),
  ti('DRAWING TITLE', 0.62, 0.70, 0.1), ti('GROUND FLOOR', 0.62, 0.715, 0.12), ti('GENERAL ARRANGEMENT PLAN', 0.62, 0.73, 0.2),
  ti('SCALE', 0.62, 0.80), ti('1:100 @ A1', 0.70, 0.80, 0.08), ti('DATE', 0.80, 0.80), ti('12/11/2026', 0.86, 0.80, 0.08),
  ti('DRAWING NO.', 0.62, 0.86, 0.08), ti('PRJ01-ABC-ZZ-00-DR-A-1001', 0.62, 0.875, 0.25),
  ti('REV', 0.90, 0.86, 0.03), ti('P02', 0.90, 0.875, 0.03),
];

describe('Title Block Reader', () => {
  it('joins items into lines', () => {
    const l = toLines([ti('SCALE', 0.1, 0.5), ti('1:50', 0.2, 0.501)]);
    expect(l).toHaveLength(1);
    expect(l[0]!.text).toContain('SCALE');
  });
  it('finds the fields', () => {
    const f = extract(block);
    expect(f.number).toBe('PRJ01-ABC-ZZ-00-DR-A-1001');
    expect(f.rev).toBe('P02');
    expect(f.title).toBe('GROUND FLOOR GENERAL ARRANGEMENT PLAN');
    expect(f.scale).toBe('1:100@A1');
    expect(f.date).toBe('12/11/2026');
    expect(f.found).toBe(5);
  });
  it('falls back to the file name', () => {
    expect(fromFileName('PRJ01-ABC-ZZ-00-DR-A-1001_P03 Roof plan.pdf')).toEqual({ number: 'PRJ01-ABC-ZZ-00-DR-A-1001', rev: 'P03', title: 'Roof plan' });
  });
});
