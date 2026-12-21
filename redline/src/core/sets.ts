import { PDFDocument } from 'pdf-lib';
import { stampBox, stampSizeFor } from './geometry';
import { newId, nextNumber, today } from './project';
import type { Markup, PageSize, Project } from './types';

/** 2.1 drawing sets: join PDFs into one set, take sheets out, stamp every sheet. */

/** Append the pages of other PDFs after the current ones (existing sheet numbers and markups stay as they are). */
export async function appendPdfs(base: Uint8Array, more: { name: string; bytes: Uint8Array }[]): Promise<{ bytes: Uint8Array; added: { name: string; pages: number }[] }> {
  const doc = await PDFDocument.load(base, { ignoreEncryption: true, updateMetadata: false });
  if (doc.isEncrypted) throw new Error('This drawing is password-protected, so sheets cannot be added to it.');
  const added: { name: string; pages: number }[] = [];
  for (const f of more) {
    const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true, updateMetadata: false });
    if (src.isEncrypted) throw new Error(`"${f.name}" is password-protected, so its sheets cannot be copied.`);
    const pages = await doc.copyPages(src, src.getPageIndices());
    pages.forEach((pg) => doc.addPage(pg));
    added.push({ name: f.name, pages: pages.length });
  }
  return { bytes: await doc.save(), added };
}

/** "1-3, 5, 8-" style list of sheet numbers (1-based, sorted, unique, within 1..count). */
export function parseRange(s: string, count: number): number[] {
  const out = new Set<number>();
  for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/);
    if (m) {
      const a = m[1] ? Number(m[1]) : 1, b = m[2] ? Number(m[2]) : count;
      for (let i = Math.max(1, Math.min(a, b)); i <= Math.min(count, Math.max(a, b)); i++) out.add(i);
    } else if (/^\d+$/.test(part)) { const n = Number(part); if (n >= 1 && n <= count) out.add(n); }
  }
  return [...out].sort((x, y) => x - y);
}

/** Copy some sheets of a PDF into a new PDF. */
export async function extractPages(bytes: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  if (src.isEncrypted) throw new Error('This drawing is password-protected, so its sheets cannot be copied.');
  const doc = await PDFDocument.create();
  doc.setCreator('Vynoriq PlanMark');
  for (const pg of await doc.copyPages(src, pages.map((n) => n - 1))) doc.addPage(pg);
  return doc.save();
}

export type Corner = 'tr' | 'br' | 'bl' | 'tl';
/** One stamp per sheet, in the chosen corner, inside a margin. */
export function stampAll(p: Project, wording: string, corner: Corner, meta: { author: string; color: string; layer?: string }, pages: PageSize[] = p.pages): Markup[] {
  let n = nextNumber(p.markups);
  const text = `${wording}\n${today()}${meta.author ? ` · ${meta.author}` : ''}`;
  return pages.map((size, i) => {
    const m: Markup = { id: newId(), n: n++, kind: 'stamp', page: i + 1, pts: [[0, 0]], text, fs: stampSizeFor(size), note: `${wording.split('\n')[0]} (all sheets)`, color: meta.color,
      status: 'open', author: meta.author, date: today(), source: 'manual', rev: p.rev, ...(meta.layer ? { layer: meta.layer } : {}) };
    const b = stampBox(m), M = Math.max(24, Math.min(size.w, size.h) * 0.04);
    const x = corner === 'tr' || corner === 'br' ? size.w - M - b.w : M, y = corner === 'bl' || corner === 'br' ? size.h - M - b.h : M + 10;
    return { ...m, pts: [[Math.round(x), Math.round(y)]] };
  });
}
