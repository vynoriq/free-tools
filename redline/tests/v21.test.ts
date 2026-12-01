import { PDFDocument, PDFName, PDFArray, PDFDict, PDFHexString, PDFString } from 'pdf-lib';
import { annotSpecs, importPdfMarkups, parseXfdf, parseXml, readRawAnnots, rawToMarkups, xfdf, type PageMap } from '../src/core/annots';
import { displayToPdf, pdfToDisplay } from '../src/core/geometry';
import { exportMarkedPdf } from '../src/core/exportPdf';
import { emptyProject } from '../src/core/project';
import { samplePdf } from '../src/core/sample';
import type { Markup } from '../src/core/types';

const mk = (o: Partial<Markup>): Markup => ({
  id: Math.random().toString(36).slice(2), n: 1, kind: 'cloud', page: 1, pts: [[100, 100], [200, 160]], note: '', color: '#e5242b',
  status: 'open', author: 'QA', date: '2026-12-01', source: 'manual', rev: 'P01', ...o,
});

describe('2.1 coordinates', () => {
  it('pdfToDisplay undoes displayToPdf for every rotation', () => {
    const box = { x: 10, y: 20, width: 600, height: 400 };
    for (const r of [0, 90, 180, 270]) for (const p of [[0, 0], [123.5, 45], [300, 380]] as const) {
      const back = pdfToDisplay(displayToPdf(p, r, box), r, box);
      expect(back[0]).toBeCloseTo(p[0]); expect(back[1]).toBeCloseTo(p[1]);
    }
  });
});

describe('2.1 PDF annotations', () => {
  const MAP: PageMap = { rotate: 0, box: { x: 0, y: 0, width: 1191, height: 842 } };
  it('maps each kind to a standard annotation', () => {
    const sub = (m: Partial<Markup>) => annotSpecs(mk(m), MAP)[0]!.subtype;
    expect(sub({ kind: 'cloud' })).toBe('Square');
    expect(annotSpecs(mk({ kind: 'cloud' }), MAP)[0]!.cloudy).toBe(true);
    expect(sub({ kind: 'cloud', cloud: 'poly', pts: [[0, 0], [50, 0], [50, 50]] })).toBe('Polygon');
    expect(sub({ kind: 'arrow' })).toBe('Line');
    expect(annotSpecs(mk({ kind: 'arrow' }), MAP)[0]!.le).toEqual(['None', 'OpenArrow']);
    expect(sub({ kind: 'polylength', pts: [[0, 0], [10, 0], [10, 10]] })).toBe('PolyLine');
    expect(sub({ kind: 'pen', pts: [[0, 0], [10, 3], [20, 0]] })).toBe('Ink');
    expect(sub({ kind: 'text', pts: [[10, 20]], text: 'Hi' })).toBe('FreeText');
    expect(sub({ kind: 'symbol', symbol: 'north', pts: [[0, 0], [30, 30]] })).toBe('Stamp');
    const withReply = annotSpecs(mk({ replies: [{ author: 'Ali', date: '2026-12-01', text: 'OK' }] }), MAP);
    expect(withReply[1]).toMatchObject({ subtype: 'Text', irt: withReply[0]!.name, contents: 'OK' });
  });

  it('writes editable annotations and PlanMark reads them back exactly', async () => {
    const bytes = await samplePdf('P01');
    const p = emptyProject('DEMO_P01.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [
      mk({ n: 1, note: 'Cloud note', replies: [{ author: 'Ali', date: '2026-12-01', text: 'Agreed' }] }),
      mk({ n: 2, kind: 'area', pts: [[300, 300], [400, 300], [400, 380]], group: 'Slab', depth: 150 }),
      mk({ n: 3, kind: 'symbol', symbol: 'revision', text: '2', pts: [[500, 500], [530, 530]] }),
    ];
    const out = await exportMarkedPdf(bytes, p, { annotations: true, includeLog: false });
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(1);
    const annots = doc.getPages()[0]!.node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(4); // 3 markups + 1 reply
    const first = annots.lookup(0, PDFDict);
    expect(first.get(PDFName.of('AP'))).toBeDefined();
    const { raws, maps } = readRawAnnots(doc);
    const back = rawToMarkups(raws, maps, 1, 1);
    expect(back.map((m) => m.kind)).toEqual(['cloud', 'area', 'symbol']);
    expect(back[0]!.replies).toEqual([{ author: 'Ali', date: '2026-12-01', text: 'Agreed' }]);
    expect(back[1]).toMatchObject({ group: 'Slab', depth: 150, pts: [[300, 300], [400, 300], [400, 380]] });
    expect(back[2]).toMatchObject({ symbol: 'revision', text: '2' });
  });

  it('reads markups made by other PDF programs', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 400]);
    const add = (o: Record<string, unknown>) => {
      const ref = doc.context.register(doc.context.obj({ Type: 'Annot', F: 4, ...o } as never));
      const a = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (a) a.push(ref); else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
      return ref;
    };
    const cloud = add({ Subtype: 'Square', Rect: [100, 200, 200, 300], C: [0, 0, 1], BE: { S: 'C', I: 1 }, Contents: PDFHexString.fromText('Check this'), T: PDFString.of('Sara'), NM: PDFString.of('c1') });
    add({ Subtype: 'Text', Rect: [100, 300, 116, 316], IRT: cloud, Contents: PDFString.of('Done'), T: PDFString.of('Omar') });
    add({ Subtype: 'Line', Rect: [0, 0, 300, 100], L: [10, 10, 300, 100], LE: ['OpenArrow', 'None'] });
    add({ Subtype: 'Polygon', Rect: [0, 0, 100, 100], Vertices: [0, 0, 100, 0, 100, 100], Subj: PDFString.of('Area Measurement') });
    add({ Subtype: 'Ink', Rect: [0, 0, 50, 50], InkList: [[0, 0, 10, 10, 20, 5]] });
    add({ Subtype: 'FreeText', Rect: [300, 300, 400, 330], Contents: PDFString.of('NOTE A') });
    add({ Subtype: 'Link', Rect: [0, 0, 10, 10] });
    const { markups, found } = await importPdfMarkups(await doc.save(), 5);
    expect(found).toBe(5);
    expect(markups.map((m) => m.kind)).toEqual(['cloud', 'arrow', 'area', 'pen', 'text']);
    expect(markups[0]).toMatchObject({ n: 5, color: '#0000ff', author: 'Sara', note: 'Check this', pts: [[100, 100], [200, 200]], replies: [{ author: 'Omar', text: 'Done' }] });
    expect(markups[1]!.pts).toEqual([[300, 300], [10, 390]]); // arrow head moved to the tip
    expect(markups[4]!.text).toBe('NOTE A');
  });

  it('can replace the annotations it read, so nothing is doubled', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 400]);
    page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [1, 1, 50, 50] } as never)), doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [1, 1, 5, 5] } as never))]));
    const p = emptyProject('x.pdf', [{ w: 600, h: 400 }]);
    const out = await PDFDocument.load(await exportMarkedPdf(await doc.save(), p, { replaceExisting: true, includeLog: false }));
    expect(out.getPages()[0]!.node.lookup(PDFName.of('Annots'), PDFArray).size()).toBe(1); // the link stays
  });
});

describe('2.1 XFDF', () => {
  const maps: PageMap[] = [{ rotate: 0, box: { x: 0, y: 0, width: 1191, height: 842 } }];
  it('round-trips markups through XFDF', () => {
    const p = emptyProject('A-101_P01.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [
      mk({ n: 1, note: 'Wall moved & <checked>', dash: true, replies: [{ author: 'Ali', date: '2026-12-01', text: 'Yes' }] }),
      mk({ n: 2, kind: 'arrow', pts: [[10, 10], [100, 50]] }),
      mk({ n: 3, kind: 'pen', pts: [[0, 0], [5, 5], [10, 0]] }),
      mk({ n: 4, kind: 'text', pts: [[50, 60]], text: 'NOTE' }),
    ];
    const x = xfdf(p, maps);
    expect(x).toContain('<xfdf xmlns="http://ns.adobe.com/xfdf/"');
    expect(x).toContain('style="cloudy"');
    expect(x).toContain('Wall moved &amp; &lt;checked&gt;');
    const back = parseXfdf(x, maps, 1);
    expect(back.map((m) => m.kind)).toEqual(['cloud', 'arrow', 'pen', 'text']);
    expect(back[0]).toMatchObject({ note: 'Wall moved & <checked>', pts: [[100, 100], [200, 160]], replies: [{ author: 'Ali', text: 'Yes' }] });
    expect(back[1]!.pts).toEqual([[10, 10], [100, 50]]);
    expect(back[3]!.text).toBe('NOTE');
  });

  it('reads XML safely and rejects other files', () => {
    const t = parseXml('<?xml version="1.0"?><a x="1 &amp; 2"><b>hi &lt;there&gt;</b><c/></a>');
    expect(t.kids[0]!.attrs.x).toBe('1 & 2');
    expect(t.kids[0]!.kids[0]!.text).toBe('hi <there>');
    expect(() => parseXfdf('<html></html>', maps, 1)).toThrow(/not an XFDF/);
  });
});

import { appendPdfs, extractPages, parseRange, stampAll } from '../src/core/sets';
import { quantity, rowCost, setUnits } from '../src/core/measure';
import { logRows, parseProject, takeoffRows } from '../src/core/project';
import { move, scale, shapePath, toSvgD } from '../src/core/geometry';

describe('2.1 drawing sets', () => {
  it('reads sheet ranges', () => {
    expect(parseRange('1-3, 5', 10)).toEqual([1, 2, 3, 5]);
    expect(parseRange('8-', 10)).toEqual([8, 9, 10]);
    expect(parseRange('-2 12 0 4,4', 10)).toEqual([1, 2, 4]);
    expect(parseRange('abc', 3)).toEqual([]);
  });

  it('joins PDFs and takes sheets out', async () => {
    const one = async (n: number) => { const d = await PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([400 + i, 300]); return d.save(); };
    const { bytes, added } = await appendPdfs(await one(2), [{ name: 'B.pdf', bytes: await one(3) }]);
    expect(added).toEqual([{ name: 'B.pdf', pages: 3 }]);
    const set = await PDFDocument.load(bytes);
    expect(set.getPageCount()).toBe(5);
    const part = await PDFDocument.load(await extractPages(bytes, [2, 5]));
    expect(part.getPages().map((p) => p.getWidth())).toEqual([401, 402]);
  });

  it('stamps every sheet inside the chosen corner', () => {
    const p = emptyProject('A.pdf', [{ w: 1000, h: 700 }, { w: 600, h: 400 }]);
    p.markups = [mk({ n: 4 })];
    const add = stampAll(p, 'APPROVED', 'br', { author: 'QA', color: '#0e9f6e' });
    expect(add.map((m) => [m.page, m.n, m.kind])).toEqual([[1, 5, 'stamp'], [2, 6, 'stamp']]);
    expect(add[1]!.pts[0]![0]).toBeLessThan(600);
    expect(add[1]!.pts[0]![1]).toBeGreaterThan(200);
    expect(add[0]!.text).toMatch(/^APPROVED\n\d{4}-\d{2}-\d{2} · QA$/);
  });
});

describe('2.1 cutouts, rates, columns, links', () => {
  afterEach(() => setUnits('metric'));
  const slab = () => mk({ kind: 'area', pts: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], holes: [[[100, 100], [300, 100], [300, 300], [100, 300]]], group: 'Slab', depth: 200 });

  it('takes cutouts off the area and keeps them with the shape', () => {
    const q = quantity(slab(), 1)!;
    expect(q.value).toBeCloseTo(1e6 - 4e4);
    expect(q.extra).toContain('1 cutout');
    expect(toSvgD(shapePath(slab())).match(/Z/g)!.length).toBe(2);
    expect(move(slab(), 10, 0).holes![0]![0]).toEqual([110, 100]);
    expect(scale(slab(), 2, 2).holes![0]![2]).toEqual([600, 600]);
  });

  it('prices take-off groups and adds custom columns and links', () => {
    const p = emptyProject('A.pdf', [{ w: 1000, h: 1000 }, { w: 1000, h: 1000 }]);
    p.scales = { '1': 1 };
    p.markups = [slab(), mk({ n: 2, note: 'x', fields: { Trade: 'MEP' }, link: 2 })];
    p.rates = { Slab: { rate: 100, basis: 'area' } }; p.currency = 'AED'; p.columns = ['Trade'];
    const rows = takeoffRows(p);
    expect(rows[0]).toEqual(expect.arrayContaining(['Rate (AED)', 'Cost (AED)']));
    expect(rows[1]!.slice(-3)).toEqual([100, 'area', 96]); // 0.96 m2 x 100
    expect(rows[rows.length - 1]![9]).toBe(96);
    expect(rowCost({ length: 0, area: 0, volume: 192e6, count: 0 }, { rate: 10, basis: 'volume' })).toBeCloseTo(1.92);
    expect(logRows(p)[0]!.at(-1)).toBe('Trade');
    expect(logRows(p)[2]!.at(-1)).toBe('MEP');
    const back = parseProject(JSON.stringify(p), 2);
    expect(back.markups[0]!.holes).toHaveLength(1);
    expect(back.markups[1]).toMatchObject({ fields: { Trade: 'MEP' }, link: 2 });
    expect(back).toMatchObject({ rates: { Slab: { rate: 100, basis: 'area' } }, currency: 'AED', columns: ['Trade'] });
    expect(parseProject(JSON.stringify({ ...p, markups: [mk({ link: 9 })] }), 2).markups[0]!.link).toBeUndefined();
  });
});

import { needsShaping, exportSummaryPdf } from '../src/core/exportPdf';

describe('2.1 Arabic text', () => {
  // 1 x 1 transparent PNG
  const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
  it('knows which text needs the browser to draw it', () => {
    expect(needsShaping('Wall 600 mm – “ok”')).toBe(false);
    expect(needsShaping('جدار الطابق الأرضي')).toBe(true);
    expect(needsShaping('دیوار')).toBe(true);
  });

  it('draws Arabic through the browser raster and still works without it', async () => {
    const bytes = await samplePdf('P01');
    const p = emptyProject('A.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [
      mk({ n: 1, kind: 'text', pts: [[100, 100]], text: 'ملاحظة: الجدار\nWall' }),
      mk({ n: 2, kind: 'stamp', pts: [[300, 300]], text: 'معتمد\n2026-12-01' }),
      mk({ n: 3, note: 'تم نقل الجدار ٦٠٠ مم', author: 'أحمد' }),
    ];
    const calls: string[] = [];
    const raster = async (t: string) => { calls.push(t); return { png: PNG, w: 40, h: 14, base: 11 }; };
    const out = await PDFDocument.load(await exportMarkedPdf(bytes, p, { raster }));
    expect(out.getPageCount()).toBe(2);
    expect(calls).toEqual(expect.arrayContaining(['ملاحظة: الجدار', 'معتمد', 'تم نقل الجدار ٦٠٠ مم', 'أحمد']));
    expect(calls).not.toContain('Wall');
    // No raster (e.g. a server): falls back without failing.
    expect((await PDFDocument.load(await exportMarkedPdf(bytes, p))).getPageCount()).toBe(2);
    expect((await PDFDocument.load(await exportSummaryPdf(p, { raster }))).getPageCount()).toBe(1);
  });
});

import { visualOrder } from '../src/core/exportPdf';
describe('2.1 selectable Arabic', () => {
  it('stores right-to-left text in drawing order', () => {
    expect(visualOrder('Wall 600 mm')).toBe('Wall 600 mm');
    expect(visualOrder('سلام')).toBe('مالس');
    expect(visualOrder('نقل 600 مم')).toBe('مم 600 لقن');
  });
  it('adds an invisible Unicode text layer over Arabic pictures', async () => {
    const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
    const p = emptyProject('A.pdf', [{ w: 1191, h: 842 }]);
    p.markups = [mk({ kind: 'text', pts: [[100, 100]], text: 'سلام' })];
    const out = await exportMarkedPdf(await samplePdf('P01'), p, { raster: async () => ({ png: PNG, w: 30, h: 14, base: 11 }), includeLog: false });
    const doc = await PDFDocument.load(out);
    const fonts = doc.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o instanceof PDFDict && o.get(PDFName.of('BaseFont'))?.toString() === '/PlanMarkUnicode') as PDFDict[];
    expect(fonts.some((f) => f.get(PDFName.of('Subtype'))?.toString() === '/Type0' && f.get(PDFName.of('ToUnicode')))).toBe(true);
  });
});
describe('2.1 Arabic marks', () => {
  it('keeps marks with their letter', () => { expect(visualOrder('شرقاً')).toBe('اًقرش'); });
});
