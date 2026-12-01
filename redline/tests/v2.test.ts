import { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString } from 'pdf-lib';
import { angleAt, feetInches, formatArea, formatLength, quantity, quantityLine, ratioLabel, scaleFromRatio, setUnits, takeoff } from '../src/core/measure';
import { hit, markupBox, shapePath, toSvgD } from '../src/core/geometry';
import { SYMBOLS, symbolSolid, symbolStroke, symbolText } from '../src/core/symbols';
import { BUILTIN_CHEST, chestFile, chestFromMarkup, parseChest } from '../src/core/chest';
import { crc32, xlsx } from '../src/core/xlsx';
import { overlayRgba } from '../src/core/diff';
import { searchItems } from '../src/core/textsearch';
import { emptyProject, hiddenLayers, logCsv, logRows, parseProject, takeoffCsv, takeoffRows, visibleMarkups } from '../src/core/project';
import { ATTACH_MARKUPS, ATTACH_ORIGINAL, exportMarkedPdf, exportSummaryPdf } from '../src/core/exportPdf';
import { samplePdf } from '../src/core/sample';
import type { Markup } from '../src/core/types';

const mk = (o: Partial<Markup>): Markup => ({
  id: Math.random().toString(36).slice(2), n: 1, kind: 'cloud', page: 1, pts: [[100, 100], [200, 160]], note: '', color: '#e5242b',
  status: 'open', author: 'QA', date: '2026-12-01', source: 'manual', rev: 'P01', ...o,
});
const MM = scaleFromRatio(1) * 0 + 1; // 1 mm on site per point, easy numbers

afterEach(() => setUnits('metric'));

describe('2.0 measurements', () => {
  it('measures polylength, perimeter and angle', () => {
    const pl = mk({ kind: 'polylength', pts: [[0, 0], [300, 0], [300, 400]] });
    expect(quantity(pl, MM)!.value).toBeCloseTo(700);
    expect(quantity(pl, MM)!.extra).toBe('2 segments');
    const pe = mk({ kind: 'perimeter', pts: [[0, 0], [1000, 0], [1000, 500], [0, 500]] });
    expect(quantity(pe, MM)!.value).toBeCloseTo(3000);
    expect(quantity(pe, MM)!.extra).toContain('0.50 m²');
    const an = mk({ kind: 'angle', pts: [[100, 0], [0, 0], [0, 100]] });
    expect(quantity(an, MM)!.value).toBeCloseTo(90);
    expect(angleAt([1, 0], [0, 0], [-1, 0])).toBeCloseTo(180);
    expect(quantity(mk({ kind: 'angle', pts: [[0, 0], [1, 1]] }), MM)).toBeNull();
    expect(toSvgD(shapePath(an))).toMatch(/^M100 0 L0 0 L0 100/);
    expect(hit(pl, [300, 200])).toBe(true);
  });

  it('puts polylength and perimeter in the take-off, angles never', () => {
    const rows = takeoff([
      mk({ kind: 'polylength', pts: [[0, 0], [1000, 0]], group: 'Walls', depth: 3000 }),
      mk({ kind: 'perimeter', pts: [[0, 0], [500, 0], [500, 500], [0, 500]], group: 'Walls' }),
      mk({ kind: 'angle', pts: [[1, 0], [0, 0], [0, 1]], group: 'Walls' }),
    ], () => MM);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.items).toBe(2);
    expect(rows[0]!.length).toBeCloseTo(3000);
    expect(rows[0]!.area).toBeCloseTo(3e6); // 1 m wall x 3 m high
  });

  it('shows feet and inches in imperial mode', () => {
    expect(feetInches(304.8)).toBe(`1'-0"`);
    expect(feetInches(3822.7)).toBe(`12'-6 1/2"`);
    expect(feetInches(3.175)).toBe(`0'-0 1/8"`);
    setUnits('imperial');
    expect(formatLength(304.8 * 10)).toBe(`10'-0"`);
    expect(formatArea(92903.04 * 12)).toBe('12.00 ft²');
    expect(ratioLabel(scaleFromRatio(48))).toBe(`1/4" = 1'-0"`);
    expect(ratioLabel(scaleFromRatio(50))).toBe('1:50');
    const wall = mk({ kind: 'length', pts: [[0, 0], [304.8 * 20, 0]], depth: 304.8 * 10 });
    expect(quantityLine(wall, 1)).toBe(`20'-0" x 10'-0" = 200.00 ft2`);
    setUnits('metric');
    expect(ratioLabel(scaleFromRatio(48))).toBe(`1/4" = 1'-0"`); // not a metric ratio, still named
    expect(ratioLabel(scaleFromRatio(100))).toBe('1:100');
  });

  it('writes take-off columns in the chosen units', () => {
    const p = emptyProject('A-101_P01.pdf', [{ w: 1000, h: 800 }]);
    p.scales = { '1': 1 };
    p.markups = [mk({ kind: 'area', pts: [[0, 0], [304.8, 0], [304.8, 304.8], [0, 304.8]], group: 'Tiles' })];
    expect(takeoffRows(p)[0]).toContain('Area (m2)');
    setUnits('imperial');
    expect(takeoffRows(p)[0]).toContain('Area (ft2)');
    expect(takeoffRows(p)[1]![3]).toBe(1);
    expect(takeoffCsv(p)).toContain('Tiles,1,,1.00');
  });
});

describe('2.0 symbols', () => {
  it('has a library of distinct symbols that fit their box', () => {
    expect(SYMBOLS.length).toBeGreaterThanOrEqual(18);
    expect(new Set(SYMBOLS.map((s) => s.id)).size).toBe(SYMBOLS.length);
    for (const d of SYMBOLS) {
      const m = mk({ kind: 'symbol', symbol: d.id, pts: [[100, 100], [148, 148]] });
      const pts = [...symbolStroke(m), ...symbolSolid(m)].flatMap((c) => (c.c === 'Z' ? [] : c.c === 'C' ? [c.k1, c.k2, c.p] : c.c === 'Q' ? [c.k, c.p] : [c.p]));
      expect(pts.length).toBeGreaterThan(1);
      for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(99); expect(x).toBeLessThanOrEqual(149); expect(y).toBeGreaterThanOrEqual(99); expect(y).toBeLessThanOrEqual(149); }
    }
  });

  it('places symbol text and selects by box', () => {
    const m = mk({ kind: 'symbol', symbol: 'grid', pts: [[0, 0], [48, 48]] });
    expect(symbolText(m)).toMatchObject({ x: 24, y: 24, text: 'A' });
    expect(symbolText({ ...m, text: 'B' })!.text).toBe('B');
    expect(symbolText({ ...m, symbol: 'column' })).toBeNull();
    expect(markupBox(m)).toEqual({ x: 0, y: 0, w: 48, h: 48 });
    expect(hit(m, [24, 24])).toBe(true);
  });
});

describe('2.0 Tool Chest', () => {
  it('saves a markup as a tool and reads it back', () => {
    const m = mk({ kind: 'cloud', label: true, text: 'RFI', color: '#7c3aed', w: 2.5, dash: true, opacity: 0.6 });
    const item = chestFromMarkup(m, '  RFI cloud ');
    expect(item.tool).toBe('cloud-plus');
    expect(item.props).toMatchObject({ color: '#7c3aed', w: 2.5, dash: true, opacity: 0.6, text: 'RFI', label: true });
    const back = parseChest(chestFile([item, ...BUILTIN_CHEST]));
    expect(back).toHaveLength(1 + BUILTIN_CHEST.length);
    expect(back[0]!.name).toBe('RFI cloud');
  });

  it('drops unknown tools and bad values', () => {
    const back = parseChest(JSON.stringify([{ name: 'x', tool: 'rm -rf', props: {} }, { name: 'ok', tool: 'count', props: { color: 'red', w: 99, depth: -1, group: ' Doors ' } }]));
    expect(back).toHaveLength(1);
    expect(back[0]!.props).toEqual({ group: 'Doors' });
    expect(() => parseChest('nope')).toThrow(/not a PlanMark Tool Chest/);
  });
});

describe('2.0 project file', () => {
  it('keeps layers, comments, units, bookmarks and new kinds', () => {
    const p = emptyProject('A-101_P01.pdf', [{ w: 1000, h: 800 }, { w: 1000, h: 800 }]);
    p.layers = [{ name: 'MEP', hidden: true }, { name: 'MEP' }, { name: 'Arch', locked: true }];
    p.units = 'imperial';
    p.bookmarks = [{ name: 'Level 2', page: 2 }, { name: 'Gone', page: 9 }];
    p.markups = [
      mk({ n: 1, kind: 'symbol', symbol: 'north', layer: 'MEP', fs: 14, opacity: 0.5, locked: true, replies: [{ author: 'Ali', date: '2026-12-01', text: 'Agreed' }, { author: 'x', date: 'bad', text: ' ' }] }),
      mk({ n: 2, kind: 'symbol', symbol: 'nonsense' }),
      mk({ n: 3, kind: 'angle', pts: [[1, 0], [0, 0], [0, 1]], opacity: 7 }),
    ];
    const back = parseProject(JSON.stringify(p), 2);
    expect(back.layers).toEqual([{ name: 'MEP', hidden: true }, { name: 'Arch', locked: true }]);
    expect(back.units).toBe('imperial');
    expect(back.bookmarks).toEqual([{ name: 'Level 2', page: 2 }]);
    expect(back.markups[0]).toMatchObject({ layer: 'MEP', fs: 14, opacity: 0.5, locked: true, replies: [{ author: 'Ali', text: 'Agreed' }] });
    expect(back.markups[1]!.symbol).toBe('north');
    expect(back.markups[2]!.opacity).toBeUndefined();
    expect([...hiddenLayers(back)]).toEqual(['MEP']);
    expect(visibleMarkups(back).map((m) => m.n)).toEqual([2, 3]);
  });

  it('writes layer and comments into the log', () => {
    const p = emptyProject('A-101_P01.pdf', [{ w: 1000, h: 800 }]);
    p.markups = [mk({ note: 'Move door', layer: 'Arch', replies: [{ author: 'Sara', date: '2026-12-01', text: 'Done on site' }] })];
    expect(logRows(p)[0]).toEqual(expect.arrayContaining(['Layer', 'Comments']));
    expect(logCsv(p)).toContain('Arch,Move door');
    expect(logCsv(p)).toContain('Sara (2026-12-01): Done on site');
  });
});

describe('2.0 Excel workbook', () => {
  it('writes a valid zip with the right parts', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const bytes = xlsx([{ name: 'Markups', rows: [['No', 'Note'], [1, 'A & B <c>'], [2, '']] }, { name: 'Take/off?', rows: [['x']] }]);
    expect(bytes[0]).toBe(0x50); expect(bytes[1]).toBe(0x4b);
    // Walk the local headers (stored entries) and read the parts back.
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dec = new TextDecoder();
    const parts: Record<string, string> = {};
    let o = 0;
    while (dv.getUint32(o, true) === 0x04034b50) {
      const size = dv.getUint32(o + 18, true), nlen = dv.getUint16(o + 26, true);
      const name = dec.decode(bytes.slice(o + 30, o + 30 + nlen));
      const data = bytes.slice(o + 30 + nlen, o + 30 + nlen + size);
      expect(crc32(data)).toBe(dv.getUint32(o + 14, true));
      parts[name] = dec.decode(data);
      o += 30 + nlen + size;
    }
    expect(Object.keys(parts)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/styles.xml']));
    expect(parts['xl/worksheets/sheet1.xml']).toContain('<c r="A2"><v>1</v></c>');
    expect(parts['xl/worksheets/sheet1.xml']).toContain('A &amp; B &lt;c&gt;');
    expect(parts['xl/workbook.xml']).toContain('name="Take off"');
  });
});

describe('2.0 overlay and search', () => {
  it('colours old-only red, new-only blue and shared grey', () => {
    const W = 9, H = 3, old = new Uint8Array(W * H).fill(255), nw = new Uint8Array(W * H).fill(255);
    old[1 * W + 1] = 0; nw[1 * W + 7] = 0; old[1 * W + 4] = 0; nw[1 * W + 4] = 0;
    const px = overlayRgba(old, nw, W, H);
    const at = (x: number, y: number) => [...px.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
    expect(at(1, 1)).toEqual([229, 36, 43]);
    expect(at(7, 1)).toEqual([31, 111, 235]);
    expect(at(4, 1)[0]).toBe(120);
    expect(at(0, 0)).toEqual([255, 255, 255]);
  });

  it('finds words inside PDF text items', () => {
    const hits = searchItems([{ str: 'PUMP ROOM 01 - pump P-2', x: 100, y: 50, w: 230, h: 10 }, { str: 'Door', x: 0, y: 0, w: 40, h: 10 }], 'pump', 3);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ page: 3, x: 100, w: 40 });
    expect(hits[1]!.x).toBeCloseTo(100 + 10 * 15);
    expect(searchItems([], 'x', 1)).toEqual([]);
    expect(searchItems([{ str: 'abc', x: 0, y: 0, w: 3, h: 1 }], '  ', 1)).toEqual([]);
  });
});

describe('2.0 PDF export', () => {
  const base = async () => {
    const bytes = await samplePdf('P01');
    const doc = await PDFDocument.load(bytes);
    const p = emptyProject('DEMO_P01.pdf', doc.getPages().map((pg) => pg.getSize()).map((s) => ({ w: s.width, h: s.height })));
    p.scales = { '1': scaleFromRatio(50) };
    p.layers = [{ name: 'Hidden', hidden: true }];
    p.markups = [
      mk({ n: 1, note: 'Shown cloud', replies: [{ author: 'Ali', date: '2026-12-01', text: 'OK' }] }),
      mk({ n: 2, kind: 'symbol', symbol: 'revision', text: '3', pts: [[300, 300], [330, 330]], note: 'Delta 3' }),
      mk({ n: 3, kind: 'angle', pts: [[500, 300], [450, 300], [450, 250]] }),
      mk({ n: 4, kind: 'polylength', pts: [[100, 500], [300, 500], [300, 600]] }),
      mk({ n: 5, layer: 'Hidden', note: 'Hidden cloud' }),
      mk({ n: 6, kind: 'text', text: 'BIG', fs: 24, opacity: 0.5, pts: [[600, 600]] }),
    ];
    return { bytes, p };
  };

  it('adds comments, skips hidden layers and can stay editable', async () => {
    const { bytes, p } = await base();
    const out = await exportMarkedPdf(bytes, p, { comments: true, editable: true });
    const doc = await PDFDocument.load(out);
    const annots = doc.getPages()[0]!.node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(5); // markup 5 is on a hidden layer
    const names = doc.catalog.lookup(PDFName.of('Names'), PDFDict).lookup(PDFName.of('EmbeddedFiles'), PDFDict).lookup(PDFName.of('Names'), PDFArray);
    const files = Array.from({ length: names.size() / 2 }, (_, i) => (names.lookup(i * 2) as PDFHexString).decodeText());
    expect(files.join(' ')).toContain(ATTACH_ORIGINAL);
    expect(files.join(' ')).toContain(ATTACH_MARKUPS);
    expect(doc.getPageCount()).toBe(2); // sheet + log
  });

  it('makes a plain marked PDF without extras by default', async () => {
    const { bytes, p } = await base();
    const doc = await PDFDocument.load(await exportMarkedPdf(bytes, p));
    const a = doc.getPages()[0]!.node.lookup(PDFName.of('Annots'));
    expect(a === undefined || (a as PDFArray).size() === 0).toBe(true);
    expect(doc.catalog.lookup(PDFName.of('Names'))).toBeUndefined();
  });

  it('makes a summary PDF with the log and take-off page', async () => {
    const { p } = await base();
    p.markups.push(mk({ n: 7, kind: 'area', pts: [[0, 0], [100, 0], [100, 100]], group: 'Slab' }));
    const doc = await PDFDocument.load(await exportSummaryPdf(p));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toContain('Markup summary');
  });
});
