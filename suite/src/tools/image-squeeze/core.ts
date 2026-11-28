export type Fmt = 'image/jpeg' | 'image/webp' | 'image/png';

/** New size that fits inside maxW × maxH (0 = no limit), never larger than the original. */
export function fitSize(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  let s = 1;
  if (maxW > 0) s = Math.min(s, maxW / w);
  if (maxH > 0) s = Math.min(s, maxH / h);
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

export const EXT: Record<Fmt, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };

/** "Holiday photo.HEIC" → "Holiday photo-small.jpg" */
export function outName(name: string, fmt: Fmt): string {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'image';
  return `${base}-small.${EXT[fmt]}`;
}

export function saving(before: number, after: number): string {
  if (!before) return '';
  const p = Math.round((1 - after / before) * 100);
  return p > 0 ? `${p}% smaller` : p === 0 ? 'same size' : `${-p}% bigger`;
}

/** Presets for common uses. */
export const PRESETS: { id: string; label: string; maxW: number; maxH: number; fmt: Fmt; q: number }[] = [
  { id: 'whatsapp', label: 'WhatsApp / email', maxW: 1600, maxH: 1600, fmt: 'image/jpeg', q: 0.8 },
  { id: 'web', label: 'Website', maxW: 1920, maxH: 0, fmt: 'image/webp', q: 0.8 },
  { id: 'small', label: 'Very small', maxW: 1024, maxH: 1024, fmt: 'image/jpeg', q: 0.65 },
  { id: 'hq', label: 'Keep quality', maxW: 0, maxH: 0, fmt: 'image/jpeg', q: 0.9 },
];
