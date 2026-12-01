import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PageSize } from '../core/types';
import { toGray } from '../core/diff';

GlobalWorkerOptions.workerSrc = workerUrl;

const asset = (p: string) => new URL(`./pdfjs/${p}/`, document.baseURI).href;

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  // pdf.js may transfer the buffer to its worker, so hand it a copy.
  return getDocument({
    data: bytes.slice(),
    cMapUrl: asset('cmaps'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'),
    wasmUrl: asset('wasm'), iccUrl: asset('iccs'),
  }).promise;
}

export async function pageSizes(doc: PDFDocumentProxy): Promise<PageSize[]> {
  const out: PageSize[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
    out.push({ w: vp.width, h: vp.height });
  }
  return out;
}

let current: { cancel(): void } | null = null;

/** Draw one page into the canvas at `zoom` CSS pixels per point. */
export async function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, zoom: number, hideAnnots = false): Promise<void> {
  current?.cancel();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Keep huge sheets under browser canvas limits (~16M pixels).
  const base = page.getViewport({ scale: 1 });
  let s = zoom * dpr;
  const max = 16_000_000;
  if (base.width * base.height * s * s > max) s = Math.sqrt(max / (base.width * base.height));
  const vp = page.getViewport({ scale: s });
  // 29 Nov (smoothness): draw into an off-screen canvas and swap it in when finished. Resizing the visible canvas
  // first would wipe it, so every zoom step used to flash white; now the old (stretched) image stays until the sharp one is ready.
  const off = document.createElement('canvas');
  off.width = Math.floor(vp.width);
  off.height = Math.floor(vp.height);
  const task = page.render({ canvas: off, viewport: vp, ...(hideAnnots ? { annotationMode: AnnotationMode.DISABLE } : {}) });
  current = task;
  try {
    await task.promise;
    canvas.width = off.width;
    canvas.height = off.height;
    canvas.getContext('2d')!.drawImage(off, 0, 0);
    canvas.style.width = `${base.width * zoom}px`;
    canvas.style.height = `${base.height * zoom}px`;
  } catch (e) {
    if ((e as Error)?.name !== 'RenderingCancelledException') throw e;
  } finally { if (current === task) current = null; }
}

/** Grayscale render of a page at an exact pixel width (used by Find changes). */
export async function grayPage(page: PDFPageProxy, pxWidth: number): Promise<{ g: Uint8Array; w: number; h: number; scale: number }> {
  const base = page.getViewport({ scale: 1 });
  const scale = pxWidth / base.width;
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  return { g: toGray(img.data, c.width, c.height), w: c.width, h: c.height, scale };
}
