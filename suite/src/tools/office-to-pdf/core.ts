export type Kind = 'docx' | 'sheet' | 'text' | 'image' | 'other';

export function kindOf(name: string, type = ''): Kind {
  if (/\.docx$/i.test(name)) return 'docx';
  if (/\.(xlsx|xlsm|xls|ods|csv)$/i.test(name)) return 'sheet';
  if (/\.(txt|md|log|json)$/i.test(name) || type.startsWith('text/')) return 'text';
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image';
  return 'other';
}

/** Rows of a sheet without the empty rows and columns at the edges (Excel files often carry thousands of blank cells). */
export function trimGrid(rows: unknown[][]): string[][] {
  const g = rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))));
  while (g.length && g[g.length - 1]!.every((c) => !c.trim())) g.pop();
  while (g.length && g[0]!.every((c) => !c.trim())) g.shift();
  let width = 0;
  for (const r of g) for (let i = r.length - 1; i >= 0; i--) if (r[i]!.trim()) { width = Math.max(width, i + 1); break; }
  let left = width;
  for (const r of g) { const i = r.findIndex((c) => c.trim()); if (i >= 0) left = Math.min(left, i); }
  return g.map((r) => Array.from({ length: Math.max(0, width - left) }, (_, i) => r[left + i] ?? ''));
}

/** Landscape for wide tables. */
export const landscapeFor = (cols: number) => cols > 7;

/** Strip anything active from converted HTML: scripts, event handlers and javascript: links. */
export function cleanHtml(html: string): string {
  return html
    .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}
