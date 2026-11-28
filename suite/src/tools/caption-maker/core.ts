export interface Word { text: string; start: number; end: number }
export interface Line { start: number; end: number; words: Word[]; text: string }

/** Whisper word chunks → words with clean text and safe times. */
export function toWords(chunks: { text: string; timestamp: [number, number | null] }[]): Word[] {
  const out: Word[] = [];
  for (const c of chunks) {
    const text = c.text.trim();
    if (!text) continue;
    const start = Math.max(0, c.timestamp[0] ?? 0);
    const end = Math.max(start + 0.05, c.timestamp[1] ?? start + 0.4);
    out.push({ text, start, end });
  }
  return out;
}

/** Short caption lines: at most maxWords words or maxDur seconds, and a new line after a pause or sentence end. */
export function groupWords(words: Word[], maxWords = 5, maxDur = 2.6, gap = 0.6): Line[] {
  const lines: Line[] = [];
  let cur: Word[] = [];
  const flush = () => { if (cur.length) lines.push({ start: cur[0]!.start, end: cur[cur.length - 1]!.end, words: cur, text: cur.map((w) => w.text).join(' ') }); cur = []; };
  for (const w of words) {
    const first = cur[0], last = cur[cur.length - 1];
    if (first && (cur.length >= maxWords || w.end - first.start > maxDur || w.start - last!.end > gap)) flush();
    cur.push(w);
    if (/[.!?۔؟।]$/.test(w.text)) flush();
  }
  flush();
  return lines;
}

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
export function stamp(t: number, sep: ',' | '.'): string {
  const ms = Math.round(t * 1000);
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
}
export const srt = (lines: Line[]) => lines.map((l, i) => `${i + 1}\n${stamp(l.start, ',')} --> ${stamp(l.end, ',')}\n${l.text}\n`).join('\n');
export const vtt = (lines: Line[]) => 'WEBVTT\n\n' + lines.map((l) => `${stamp(l.start, '.')} --> ${stamp(l.end, '.')}\n${l.text}\n`).join('\n');

export const isRtl = (s: string) => /[؀-ۿ]/.test(s);

/** The line showing at time t, and which word in it is being spoken. */
export function at(lines: Line[], t: number): { line: Line | null; word: number } {
  const line = lines.find((l) => t >= l.start && t <= l.end + 0.15) ?? null;
  if (!line) return { line: null, word: -1 };
  let word = line.words.findIndex((w) => t >= w.start && t <= w.end);
  if (word < 0) word = line.words.findIndex((w) => t < w.start) - 1;
  return { line, word: word < 0 ? line.words.length - 1 : word };
}

/** When the user edits a line's text, spread the new words over the line's time. */
export function retime(line: Line, text: string): Line {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  const d = (line.end - line.start) / Math.max(1, parts.length);
  return { ...line, text: parts.join(' '), words: parts.map((p, i) => ({ text: p, start: line.start + i * d, end: line.start + (i + 1) * d })) };
}
