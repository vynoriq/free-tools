import type { Channel, Video } from '../core/types';
import { parseDuration } from '../core/text';

/** RFC-4180 style CSV parser (quotes, escaped quotes, CRLF, BOM). Also handles tab-separated files. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/\t/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const COLS: Record<keyof Pick<Video, 'id' | 'title' | 'description' | 'durationSec' | 'publishedAt' | 'views' | 'tags'>, string[]> = {
  id: ['content', 'video id', 'videoid', 'id'],
  title: ['video title', 'title', 'name'],
  description: ['description', 'video description'],
  durationSec: ['duration', 'length', 'duration (seconds)'],
  publishedAt: ['video publish time', 'publish time', 'published', 'published at', 'upload date', 'date'],
  views: ['views', 'view count'],
  tags: ['tags', 'keywords'],
};

function findCol(header: string[], names: string[]): number {
  const h = header.map((x) => x.trim().toLowerCase());
  for (const n of names) {
    const i = h.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

/** YouTube Studio exports dates like "Mar 12, 2026"; Date.parse handles that and ISO. */
function toIso(s: string): string | undefined {
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/**
 * Turns a YouTube Studio export ("Table data.csv" from Analytics → Advanced mode → Export) or any
 * CSV with a title column into a Channel. The "Total" row Studio adds is skipped.
 */
export function channelFromCsv(text: string, name = 'CSV import'): Channel {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('csv-empty');
  const header = rows[0]!;
  const col = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, findCol(header, names)])) as Record<keyof typeof COLS, number>;
  if (col.title < 0) throw new Error('csv-no-title');
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  const videos: Video[] = [];
  rows.slice(1).forEach((r, n) => {
    const title = cell(r, col.title);
    const id = cell(r, col.id) || `row${n + 1}`;
    if (!title || /^total$/i.test(id) || /^total$/i.test(title)) return;
    const tags = cell(r, col.tags);
    videos.push({
      id,
      title,
      description: col.description >= 0 ? cell(r, col.description) : undefined,
      durationSec: parseDuration(cell(r, col.durationSec)),
      publishedAt: toIso(cell(r, col.publishedAt)),
      views: col.views >= 0 && cell(r, col.views) ? Number(cell(r, col.views).replace(/,/g, '')) : undefined,
      tags: tags ? tags.split(/[,|;]/).map((t) => t.trim()).filter(Boolean) : undefined,
    });
  });
  if (videos.length === 0) throw new Error('csv-empty');
  return { name, source: 'csv', videos };
}

/** One title per line; optional "title<TAB>duration<TAB>date". */
export function channelFromList(text: string): Channel {
  const videos: Video[] = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const [title, dur, date] = line.split('\t');
      return { id: `l${i + 1}`, title: title!.trim(), durationSec: parseDuration(dur), publishedAt: date ? toIso(date) : undefined };
    });
  return { name: 'Pasted list', source: 'manual', videos };
}
