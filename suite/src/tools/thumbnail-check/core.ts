export interface Check { ok: boolean | 'warn'; label: string; detail: string }

/** Checks against YouTube's custom thumbnail rules and common practice. */
export function checkThumb(w: number, h: number, bytes: number, type: string, title: string): Check[] {
  const ratio = w / h;
  const out: Check[] = [];
  out.push(Math.abs(ratio - 16 / 9) < 0.02
    ? { ok: true, label: 'Shape is 16:9', detail: `${w}×${h}` }
    : { ok: false, label: 'Shape is not 16:9', detail: `${w}×${h} will get black bars or be cropped. Use 1280×720.` });
  out.push(w >= 1280 && h >= 720
    ? { ok: true, label: 'Sharp enough', detail: 'At least 1280×720.' }
    : w >= 640 ? { ok: 'warn', label: 'A bit small', detail: 'YouTube asks for at least 640 px wide; 1280×720 looks sharp on TVs.' }
      : { ok: false, label: 'Too small', detail: 'YouTube needs at least 640 px wide.' });
  out.push(bytes <= 2 * 1024 * 1024
    ? { ok: true, label: 'Under 2 MB', detail: `${(bytes / 1024 / 1024).toFixed(2)} MB` }
    : { ok: false, label: 'Over 2 MB', detail: 'YouTube will refuse it. Save as JPEG or use Image Squeeze.' });
  out.push(/image\/(jpeg|png|gif|bmp)/.test(type)
    ? { ok: true, label: 'File type works', detail: type.replace('image/', '').toUpperCase() }
    : { ok: false, label: 'File type', detail: 'Use JPG, PNG or GIF.' });
  const t = title.trim();
  if (t) {
    out.push(t.length <= 60 ? { ok: true, label: 'Title fits', detail: `${t.length} characters.` }
      : t.length <= 100 ? { ok: 'warn', label: 'Title gets cut', detail: `${t.length} characters. On phones only about the first 60 show.` }
        : { ok: false, label: 'Title too long', detail: 'YouTube allows 100 characters.' });
    const caps = (t.match(/[A-Z]/g)?.length ?? 0) / Math.max(1, (t.match(/[A-Za-z]/g)?.length ?? 0));
    if (t.length > 12 && caps > 0.7) out.push({ ok: 'warn', label: 'Mostly capitals', detail: 'All-caps titles are harder to read and can look like spam.' });
  }
  return out;
}

/** Average brightness 0..255 and a rough "busy-ness" (edge energy) of RGBA pixels. */
export function imageStats(px: Uint8ClampedArray, w: number, h: number): { brightness: number; contrast: number } {
  let sum = 0, sum2 = 0;
  const n = w * h;
  for (let i = 0; i < n; i++) { const y = 0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!; sum += y; sum2 += y * y; }
  const mean = sum / n;
  return { brightness: Math.round(mean), contrast: Math.round(Math.sqrt(Math.max(0, sum2 / n - mean * mean))) };
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`;
}
