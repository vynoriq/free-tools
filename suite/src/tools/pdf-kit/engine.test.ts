import { PDFDocument } from 'pdf-lib';
import { crc32, crop, merge, pageCount, pageNumbers, parseGroups, parsePages, pick, removePages, rotate, split, watermark, zip } from './engine';

async function makePdf(n: number, size: [number, number] = [595, 842]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < n; i++) d.addPage(size);
  return d.save();
}

describe('page ranges', () => {
  it('parses single pages, ranges and open ends', () => {
    expect(parsePages('1, 3-5, 8-', 9)).toEqual([0, 2, 3, 4, 7, 8]);
    expect(parsePages('3-1', 5)).toEqual([2, 1, 0]);
    expect(parsePages('2, 2, 99', 3)).toEqual([1]);
  });
  it('rejects nonsense', () => { expect(() => parsePages('abc', 3)).toThrow(); });
  it('groups', () => { expect(parseGroups('1-2; 3, 4-5', 5)).toEqual([[0, 1], [2], [3, 4]]); });
});

describe('pdf operations', () => {
  it('merges in order', async () => {
    const out = await merge([await makePdf(2), await makePdf(3)]);
    expect(await pageCount(out)).toBe(5);
  });
  it('needs two files to merge', async () => { await expect(merge([await makePdf(1)])).rejects.toThrow(); });
  it('picks and removes pages', async () => {
    const src = await makePdf(5);
    expect(await pageCount(await pick(src, [4, 0]))).toBe(2);
    expect(await pageCount(await removePages(src, [0, 1]))).toBe(3);
    await expect(removePages(src, [0, 1, 2, 3, 4])).rejects.toThrow();
  });
  it('splits each page, every N and by groups', async () => {
    const src = await makePdf(5);
    expect((await split(src, { mode: 'each' })).length).toBe(5);
    expect((await split(src, { mode: 'every', n: 2 })).length).toBe(3);
    const g = await split(src, { mode: 'groups', text: '1-2, 3-5' });
    expect(await Promise.all(g.map(pageCount))).toEqual([2, 3]);
  });
  it('rotates chosen pages', async () => {
    const out = await rotate(await makePdf(3), 90, [1]);
    const d = await PDFDocument.load(out);
    expect(d.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0]);
  });
  it('adds numbers and a watermark without changing the page count', async () => {
    const src = await makePdf(3);
    expect(await pageCount(await pageNumbers(src, { style: 'n-of-N', start: 1, pos: 'bottom-center', size: 10 }))).toBe(3);
    expect(await pageCount(await watermark(src, { text: 'DRAFT', opacity: 0.3, color: '#cc2233', layout: 'diagonal' }))).toBe(3);
    await expect(watermark(src, { text: '  ', opacity: 0.3, color: '#000000', layout: 'top' })).rejects.toThrow();
  });
  it('crops margins', async () => {
    const out = await crop(await makePdf(1, [600, 800]), { top: 10, right: 10, bottom: 10, left: 10 });
    const box = (await PDFDocument.load(out)).getPage(0).getCropBox();
    expect(Math.round(box.width)).toBe(Math.round(600 - 2 * 10 * 72 / 25.4));
  });
});

describe('zip', () => {
  it('writes a valid stored zip with correct CRC', () => {
    const a = new TextEncoder().encode('hello');
    expect(crc32(a)).toBe(0x3610a686);
    const z = zip([{ name: 'a.txt', bytes: a }, { name: 'b.txt', bytes: a }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(2);
  });
});

import { addBlank, nUp, readMeta, repair, resize, reverse, writeMeta } from './engine';
describe('round 2 tools', () => {
  it('reverses, adds blanks, repairs', async () => {
    const src = await makePdf(3);
    expect(await pageCount(await reverse(src))).toBe(3);
    expect(await pageCount(await addBlank(src, { where: 'end' }))).toBe(4);
    expect(await pageCount(await addBlank(src, { where: 'every' }))).toBe(6);
    expect(await pageCount(await addBlank(src, { where: 'after', after: 2, count: 2 }))).toBe(5);
    expect(await pageCount(await repair(src))).toBe(3);
    await expect(repair(new Uint8Array([1, 2, 3]))).rejects.toThrow('REPAIR_FALLBACK');
  });
  it('resizes to A4 and makes 2-up / 4-up sheets', async () => {
    const src = await makePdf(5, [300, 400]);
    const a4 = await PDFDocument.load(await resize(src, 'a4'));
    expect(Math.round(a4.getPage(0).getWidth())).toBe(595);
    expect(await pageCount(await nUp(src, 2))).toBe(3);
    expect(await pageCount(await nUp(src, 4))).toBe(2);
  });
  it('writes and reads metadata', async () => {
    const out = await writeMeta(await makePdf(1), { title: 'Site report', author: 'Demo', subject: 'Demo', keywords: 'a, b' });
    const m = await readMeta(out);
    expect(m.title).toBe('Site report'); expect(m.author).toBe('Demo');
  });
});
