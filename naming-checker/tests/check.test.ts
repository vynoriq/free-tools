import { checkAll, checkName, splitExtension, toCsv } from '../src/core/check';
import { ISO19650_UK, SIMPLE_GCC } from '../src/core/convention';

const iso = ISO19650_UK;
const codes = (n: string) => checkName(n, iso).issues.map((i) => i.code);

describe('ISO 19650 (UK NA)', () => {
  it('accepts a correct drawing name with and without revision', () => {
    expect(checkName('PRJ01-ABC-ZZ-01-DR-A-0001.pdf', iso).ok).toBe(true);
    expect(checkName('PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf', iso).ok).toBe(true);
    expect(checkName('PRJ01-ABC-ZZ-01-DR-A-0001-C02.pdf', iso).ok).toBe(true);
    const r = checkName('PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf', iso);
    expect(r.parts).toMatchObject({ project: 'PRJ01', type: 'DR', role: 'A', number: '0001' });
    expect(r.suffix).toBe('P01');
  });

  it('reports an unknown type code', () => {
    const r = checkName('PRJ01-ABC-ZZ-01-DW-A-0001.pdf', iso);
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatchObject({ code: 'unknown-code', field: 4, value: 'DW' });
  });

  it('reports wrong length and wrong characters per field', () => {
    expect(codes('PRJ01-ABC-ZZ-01-DR-A-01.pdf')).toContain('length');
    expect(codes('PRJ01-ABC-ZZ-01-DR-A-00A1.pdf')).toContain('charset');
    expect(codes('P-ABC-ZZ-01-DR-A-0001.pdf')).toContain('length');
  });

  it('reports missing and extra fields', () => {
    expect(codes('PRJ01-ABC-DR-A-0001.pdf')).toContain('too-few-fields');
    expect(codes('PRJ01-ABC-ZZ-01-DR-A-0001-X-Y.pdf')).toContain('too-many-fields');
  });

  it('reports spaces, lower case, double separators and illegal characters', () => {
    expect(codes('prj01-abc-zz-01-dr-a-0001.pdf')).toContain('lower-case');
    expect(codes('PRJ01-ABC--01-DR-A-0001.pdf')).toContain('double-separator');
    expect(codes('PRJ01 - ABC - ZZ - 01 - DR - A - 0001.pdf')).toContain('spaces');
    expect(codes('PRJ01-ABC-ZZ-01-DR-A-0001 (copy).pdf')).toContain('illegal-chars');
  });

  it('reports a bad revision suffix', () => {
    expect(codes('PRJ01-ABC-ZZ-01-DR-A-0001_REVB.pdf')).toContain('bad-suffix');
  });

  it('suggests a fixed name when the fix is mechanical', () => {
    expect(checkName('prj01-abc-zz-01-dr-a-0001_p01.pdf', iso).suggestion).toBe('PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf');
    expect(checkName('PRJ01 - ABC - ZZ - 01 - DR - A - 0001.pdf', iso).suggestion).toBe('PRJ01-ABC-ZZ-01-DR-A-0001.pdf');
    expect(checkName('PRJ01-ABC-ZZ-01-DW-A-0001.pdf', iso).suggestion).toBe('');
  });
});

describe('contractor convention', () => {
  it('accepts and rejects as configured', () => {
    expect(checkName('AC652-ST-SD-0123_R01.pdf', SIMPLE_GCC).ok).toBe(true);
    expect(checkName('AC652-ST-SD-0123.pdf', SIMPLE_GCC).ok).toBe(true);
    expect(checkName('AC652-XX-SD-0123.pdf', SIMPLE_GCC).issues[0]?.code).toBe('unknown-code');
  });
});

describe('batch', () => {
  it('flags duplicates only when code and revision are the same', () => {
    const { results, summary } = checkAll(
      ['PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf', 'PRJ01-ABC-ZZ-01-DR-A-0001_P02.pdf', 'PRJ01-ABC-ZZ-01-DR-A-0002_P01.pdf', 'PRJ01-ABC-ZZ-01-DR-A-0002_P01.pdf', ''],
      iso,
    );
    expect(summary.total).toBe(4);
    expect(summary.duplicates).toBe(2);
    expect(results[0]!.ok).toBe(true);
    expect(results[2]!.issues.at(-1)!.code).toBe('duplicate');
  });

  it('exports CSV with a header and one row per file', () => {
    const { results } = checkAll(['PRJ01-ABC-ZZ-01-DR-A-0001.pdf', 'bad name.pdf'], iso);
    const csv = toCsv(results, iso);
    expect(csv.startsWith('﻿"File name","Status","Project"')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('splits extensions sensibly', () => {
    expect(splitExtension('A-B.v2.pdf')).toEqual(['A-B.v2', 'pdf']);
    expect(splitExtension('folder/sub/NAME.DWG')).toEqual(['NAME', 'dwg']);
    expect(splitExtension('NOEXT')).toEqual(['NOEXT', '']);
  });
});
