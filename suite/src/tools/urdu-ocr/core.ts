export const LANGS: { id: string; label: string; rtl: boolean }[] = [
  { id: 'urd', label: 'Urdu', rtl: true },
  { id: 'urd+eng', label: 'Urdu + English', rtl: true },
  { id: 'eng', label: 'English', rtl: false },
  { id: 'ara', label: 'Arabic', rtl: true },
  { id: 'hin', label: 'Hindi', rtl: false },
  { id: 'fas', label: 'Persian', rtl: true },
];

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

/** Tidy OCR output: drop stray symbols, fix spacing around Urdu punctuation, keep paragraphs. */
export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[|¦]+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([،۔؟!:؛])/g, '$1')
    .replace(/([،؛]) ?(?=\S)/g, '$1 ')
    .split('\n').map((l) => l.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Share of letters that are Arabic-script, to guess the reading direction of a result. */
export function rtlShare(text: string): number {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return 0;
  return letters.filter((c) => ARABIC.test(c)).length / letters.length;
}

/** Make a small or blurry scan easier to read: grey, stretch contrast, enlarge small images. Works on RGBA pixels in place. */
export function enhance(px: Uint8ClampedArray): void {
  let lo = 255, hi = 0;
  const g = new Uint8ClampedArray(px.length / 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const y = Math.round(0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!);
    g[j] = y; if (y < lo) lo = y; if (y > hi) hi = y;
  }
  const span = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = Math.round(((g[j]! - lo) / span) * 255);
    px[i] = px[i + 1] = px[i + 2] = v;
  }
}
