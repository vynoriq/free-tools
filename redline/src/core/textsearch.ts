/**
 * 2.0 text search: PDF text items (already in page units, y down) are matched against a query.
 * A match inside a longer item gets a box sized by its share of the characters, which is close
 * enough to find it on the sheet.
 */
export interface TextItem { str: string; x: number; y: number; w: number; h: number }
export interface TextHit { page: number; x: number; y: number; w: number; h: number; context: string }

export function searchItems(items: readonly TextItem[], query: string, page: number, limit = 500): TextHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 1) return [];
  const out: TextHit[] = [];
  for (const it of items) {
    const s = it.str.toLowerCase();
    if (!s) continue;
    let from = 0;
    for (;;) {
      const i = s.indexOf(q, from);
      if (i < 0) break;
      const cw = it.w / Math.max(1, it.str.length);
      const a = Math.max(0, i - 24), b = Math.min(it.str.length, i + q.length + 24);
      out.push({ page, x: it.x + cw * i, y: it.y, w: Math.max(cw * q.length, 4), h: Math.max(it.h, 4),
        context: `${a > 0 ? '…' : ''}${it.str.slice(a, b).trim()}${b < it.str.length ? '…' : ''}` });
      if (out.length >= limit) return out;
      from = i + Math.max(1, q.length);
    }
  }
  return out;
}
