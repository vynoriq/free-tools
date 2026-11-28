/** Text helpers shared by the checks. Language-agnostic: works for English, Roman Urdu and Urdu script. */

const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'my', 'your', 'is', 'this', 'that',
  'ka', 'ki', 'ke', 'ko', 'se', 'aur', 'hai', 'main', 'mein',
]);

/** Lower-case, strip emoji/punctuation, collapse spaces. Keeps letters of any script and digits. */
export function normalize(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function words(s: string): string[] {
  const n = normalize(s);
  return n ? n.split(' ') : [];
}

/** Title "skeleton": numbers become #, so "Episode 12" and "Episode 13" look the same. */
export function skeleton(s: string): string {
  return normalize(s).replace(/\p{N}+/gu, '#');
}

/** Word set without stop words, used for similarity. */
export function contentWords(s: string): Set<string> {
  return new Set(words(skeleton(s)).filter((w) => !STOP.has(w) && w.length > 1));
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Split a description into sentence-like units (lines and sentence ends). */
export function sentences(s: string): string[] {
  return s
    .split(/\n+|(?<=[.!?۔])\s+/u)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s.at(m)! : (s.at(m - 1)! + s.at(m)!) / 2;
}

/** Parse "10:01", "1:02:03" or an ISO-8601 duration "PT10M1S" into seconds. */
export function parseDuration(v: string | number | undefined | null): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const t = v.trim();
  const iso = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(t);
  if (iso && t.length > 1) {
    const [, d, h, m, s] = iso;
    return (Number(d ?? 0) * 86400) + (Number(h ?? 0) * 3600) + (Number(m ?? 0) * 60) + Number(s ?? 0);
  }
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(':').map(Number);
  if (parts.length >= 2 && parts.length <= 3 && parts.every((n) => Number.isFinite(n))) {
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  return undefined;
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
