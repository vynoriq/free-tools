import { PDFDocument } from 'pdf-lib';
import { buildPdf, moveItem, parseRanges, pdfFromJpegs, rotateBy, sniffKind, type Source } from '../src/tools/pdf-studio/core';

async function pdf(pages: number, size: [number, number] = [595, 842]): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage(size);
  return d.save();
}
// 1x1 red PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

describe('PDF Studio', () => {
  it('parses page ranges', () => {
    expect(parseRanges('1-3, 5', 10)).toEqual([0, 1, 2, 4]);
    expect(parseRanges('8-', 10)).toEqual([7, 8, 9]);
    expect(parseRanges('3-1', 10)).toEqual([2, 1, 0]);
    expect(parseRanges('', 4)).toEqual([]);
    expect(parseRanges('99', 4)).toEqual([]);
    expect(() => parseRanges('abc', 4)).toThrow();
  });
  it('moves and rotates', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(rotateBy(270, 90)).toBe(0);
    expect(rotateBy(0, -90)).toBe(270);
  });
  it('sniffs file types', () => {
    expect(sniffKind('x', new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe('pdf');
    expect(sniffKind('x', PNG)).toBe('png');
    expect(sniffKind('x', new Uint8Array([0xff, 0xd8, 0xff]))).toBe('jpg');
    expect(sniffKind('notes.txt', new Uint8Array([1, 2]))).toBe('other');
  });
  it('merges, reorders, rotates, numbers and watermarks', async () => {
    const a: Source = { id: 'a', name: 'a.pdf', kind: 'pdf', bytes: await pdf(3), pages: 3 };
    const b: Source = { id: 'b', name: 'b.pdf', kind: 'pdf', bytes: await pdf(2, [842, 595]), pages: 2 };
    const img: Source = { id: 'i', name: 'p.png', kind: 'png', bytes: PNG, pages: 1 };
    const src = new Map([[a.id, a], [b.id, b], [img.id, img]]);
    const out = await buildPdf(src, [
      { id: '1', src: 'b', index: 1, rotate: 90 }, { id: '2', src: 'a', index: 0, rotate: 0 }, { id: '3', src: 'i', index: 0, rotate: 0 }, { id: '4', src: 'a', index: 2, rotate: 180 },
    ], { numbers: { style: 'n-of-N', start: 1, pos: 'center' }, watermark: { text: 'DRAFT — v2', opacity: 0.2 } });
    const d = await PDFDocument.load(out, { updateMetadata: false });
    expect(d.getPageCount()).toBe(4);
    expect(d.getPage(0).getRotation().angle).toBe(90);
    expect(d.getPage(0).getSize().width).toBe(842);
    expect(d.getPage(3).getRotation().angle).toBe(180);
    expect(d.getProducer()).toBe('Vynoriq PDF Studio');
    await expect(buildPdf(src, [])).rejects.toThrow();
  });
  it('builds a picture-only PDF', async () => {
    // smallest valid JPEG (1x1)
    const jpg = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='), (c) => c.charCodeAt(0));
    const out = await pdfFromJpegs([{ jpeg: jpg, w: 595, h: 842 }]);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});
