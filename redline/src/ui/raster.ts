/**
 * 2.1: draw text the standard PDF fonts cannot show (Arabic, Urdu, any script) with the browser's own text engine,
 * which joins Arabic letters and lays out right-to-left text correctly. The PDF export places the result as a sharp image.
 */
import type { Rasterize } from '../core/exportPdf';

const FONT = "'Noto Naskh Arabic', 'Segoe UI', Tahoma, Arial, sans-serif";
const PX_PER_PT = 5; // ~360 dpi, sharp when printed
let fontReady: Promise<unknown> | null = null;

/** The Arabic font ships with PlanMark (public/fonts, SIL Open Font Licence); make sure it is loaded before drawing. */
export function loadArabicFont(): Promise<unknown> {
  if (!fontReady) fontReady = document.fonts.load(`16px 'Noto Naskh Arabic'`).catch(() => null);
  return fontReady;
}
const isRtl = (s: string) => /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(s) && !/^[\s\x21-\x7e]*[A-Za-z]/.test(s.trim());

export const rasterText: Rasterize = async (text, size, color, bold, maxWidth) => {
  await loadArabicFont();
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `${bold ? 700 : 400} ${size * PX_PER_PT}px ${FONT}`;
  ctx.font = font;
  // Wrap to maxWidth (points) when asked, word by word.
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    if (!maxWidth) { lines.push(para); continue; }
    let line = '';
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width / PX_PER_PT <= maxWidth || !line) line = t; else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  const lh = size * 1.45 * PX_PER_PT, pad = Math.ceil(size * 0.15 * PX_PER_PT);
  const widths = lines.map((l) => ctx.measureText(l).width);
  const W = Math.max(1, Math.ceil(Math.max(...widths, 1) + pad * 2)), H = Math.max(1, Math.ceil(lh * lines.length + pad));
  c.width = W; c.height = H;
  ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'alphabetic';
  const asc = size * 1.05 * PX_PER_PT;
  lines.forEach((l, i) => {
    const rtl = isRtl(l);
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl && maxWidth ? 'right' : 'left';
    const x = rtl && maxWidth ? W - pad : pad;
    ctx.fillText(l, x, asc + i * lh);
  });
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not draw the text.');
  return { png: new Uint8Array(await blob.arrayBuffer()), w: W / PX_PER_PT, h: H / PX_PER_PT, base: asc / PX_PER_PT };
};
