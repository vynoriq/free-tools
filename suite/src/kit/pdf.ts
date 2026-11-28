import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;
// PlanMark already ships the pdf.js fonts and maps at /tools/planmark/pdfjs/, so every tool shares them.
const asset = (p: string) => new URL(`../planmark/pdfjs/${p}/`, document.baseURI).href;

export function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  return getDocument({
    data: bytes.slice(), cMapUrl: asset('cmaps'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'), wasmUrl: asset('wasm'), iccUrl: asset('iccs'),
  }).promise;
}

/** Render a page to a canvas `width` CSS pixels wide (rotation in degrees is added to the page's own). */
export async function renderTo(page: PDFPageProxy, canvas: HTMLCanvasElement, width: number, rotate = 0): Promise<void> {
  const base = page.getViewport({ scale: 1, rotation: (page.rotate + rotate) % 360 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const vp = page.getViewport({ scale: (width / base.width) * dpr, rotation: (page.rotate + rotate) % 360 });
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  canvas.style.width = `${width}px`; canvas.style.height = `${Math.round(width * base.height / base.width)}px`;
  await page.render({ canvas, viewport: vp, background: '#ffffff' }).promise;
}

export type { PDFDocumentProxy, PDFPageProxy };
