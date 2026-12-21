import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PageSize } from '../core/types';
import { toGray } from '../core/diff';

GlobalWorkerOptions.workerSrc = workerUrl;

const asset = (p: string) => new URL(`./pdfjs/${p}/`, document.baseURI).href;

/** Asks the person for the password of a protected PDF. `again` is true after a wrong one; null means they gave up. */
export type AskPassword = (again: boolean) => Promise<string | null>;
let askPassword: AskPassword | null = null;
export function setPasswordAsker(fn: AskPassword) { askPassword = fn; }
export class OpenCancelled extends Error {}

/** A sentence a person can act on, instead of the library's own message. */
export function openProblem(e: unknown): string {
  const n = (e as Error)?.name;
  if (n === 'PasswordException') return 'This PDF needs a password to open.';
  if (n === 'InvalidPDFException' || n === 'FormatError') return 'This file is damaged or is not a real PDF. Ask for it again, or save it again from the program it came from.';
  return 'This PDF could not be opened. Try saving it again as a PDF, then open the new copy.';
}

export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  // pdf.js may transfer the buffer to its worker, so hand it a copy.
  const task = getDocument({
    data: bytes.slice(),
    cMapUrl: asset('cmaps'), cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'),
    wasmUrl: asset('wasm'), iccUrl: asset('iccs'),
  });
  return new Promise<PDFDocumentProxy>((resolve, reject) => {
    if (askPassword) task.onPassword = (use: (pw: string) => void, reason: number) => {
      void askPassword!(reason === 2).then((pw) => { if (pw === null) { reject(new OpenCancelled()); void task.destroy(); } else use(pw); });
    };
    task.promise.then(resolve, reject);
  });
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

const MAX_PX = 16_000_000;
const screenDpr = () => Math.min(window.devicePixelRatio || 1, 2);

export interface Region { x: number; y: number; w: number; h: number }
/** True when the whole-sheet picture had to be drawn below screen sharpness (big sheets, zoomed in). */
export function needsDetail(size: PageSize, zoom: number): boolean {
  const s = zoom * screenDpr();
  return size.w * size.h * s * s > MAX_PX * 1.02;
}
let detailTask: { cancel(): void } | null = null;
/** Draw only the part on screen at full sharpness (page points in, off-screen canvas out; null when cancelled). */
export async function renderRegion(page: PDFPageProxy, r: Region, zoom: number, hideAnnots = false): Promise<{ canvas: HTMLCanvasElement; r: Region } | null> {
  detailTask?.cancel();
  let s = zoom * screenDpr();
  if (r.w * r.h * s * s > MAX_PX) s = Math.sqrt(MAX_PX / (r.w * r.h));
  const px = Math.floor(r.x * s), py = Math.floor(r.y * s), W = Math.ceil(r.w * s), H = Math.ceil(r.h * s);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  c.getContext('2d'); // plain (not LCD) text smoothing: no coloured edges, also when the sheet is turned
  const task = page.render({ canvas: c, viewport: page.getViewport({ scale: s, offsetX: -px, offsetY: -py }), ...(hideAnnots ? { annotationMode: AnnotationMode.DISABLE } : {}) });
  detailTask = task;
  try { await task.promise; return { canvas: c, r: { x: px / s, y: py / s, w: W / s, h: H / s } }; }
  catch (e) { if ((e as Error)?.name !== 'RenderingCancelledException') throw e; return null; }
  finally { if (detailTask === task) detailTask = null; }
}

/** Draw one page into the canvas at `zoom` CSS pixels per point. */
export async function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, zoom: number, hideAnnots = false): Promise<void> {
  current?.cancel();
  const dpr = screenDpr();
  // Keep huge sheets under browser canvas limits (~16M pixels).
  const base = page.getViewport({ scale: 1 });
  let s = zoom * dpr;
  if (base.width * base.height * s * s > MAX_PX) s = Math.sqrt(MAX_PX / (base.width * base.height));
  const vp = page.getViewport({ scale: s });
  // 29 Nov (smoothness): draw into an off-screen canvas and swap it in when finished. Resizing the visible canvas
  // first would wipe it, so every zoom step used to flash white; now the old (stretched) image stays until the sharp one is ready.
  const off = document.createElement('canvas');
  off.width = Math.floor(vp.width);
  off.height = Math.floor(vp.height);
  off.getContext('2d'); // as in renderRegion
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
