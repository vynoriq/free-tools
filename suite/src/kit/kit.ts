/* Shared pieces for every Vynoriq suite tool. Text always goes in as text nodes (no innerHTML). */
import './kit.css';

export type Kid = Node | string | number | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | number | boolean | undefined | null> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  return el;
}

export function on<T extends EventTarget>(el: T, ev: string, fn: (e: Event) => void, opts?: AddEventListenerOptions): T {
  el.addEventListener(ev, fn, opts);
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...kids: (SVGElement | string)[]): SVGElement {
  const el = document.createElementNS(SVGNS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of kids) el.append(c);
  return el;
}

/** Stroke icons on a 24px grid ("|" separates sub-paths). */
const ICONS: Record<string, string> = {
  back: 'M15 6l-6 6 6 6', upload: 'M12 16V4|M7 9l5-5 5 5|M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  download: 'M12 4v12|M7 11l5 5 5-5|M4 20h16', trash: 'M4 7h16|M10 11v6|M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3',
  rotate: 'M20 11a8 8 0 1 0-2.3 5.7|M20 5v6h-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', plus: 'M12 5v14|M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12|M18 6L6 18', lock: 'M6 11h12v9H6z|M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  copy: 'M9 9h11v11H9z|M5 15H4V4h11v1', file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z|M14 3v5h5',
  image: 'M4 5h16v14H4z|M4 16l5-5 4 4 3-3 4 4|M15.5 9h.01', print: 'M7 9V4h10v5|M7 17H4v-7h16v7h-3|M7 14h10v6H7z',
  alert: 'M12 4l9 16H3z|M12 10v4|M12 17h.01', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 7v5l3 2',
  edit: 'M15.5 4.5l4 4L9 19H5v-4z', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
export function icon(name: keyof typeof ICONS | string, size = 18): SVGElement {
  const g = svg('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' });
  for (const d of (ICONS[name] ?? '').split('|')) if (d) g.append(svg('path', { d }));
  return g;
}

export interface ToolMeta { name: string; tagline: string; slug: string; rtl?: boolean }

/** Page frame: back link, logo and name, a hero, the tool body, and the footer. */
export function shell(meta: ToolMeta, hero: { title: string; lead: string } | null, ...body: Kid[]): HTMLElement {
  const back = h('a', { class: 'k-back', href: '../', 'aria-label': 'Back to all tools' }, icon('back', 18), h('span', { class: 'k-back-t' }, 'All tools'));
  const brand = h('a', { class: 'k-brand', href: './' }, h('span', { class: 'k-icow' }, on(h('img', { src: './icon.webp?v=3', width: 40, height: 40, alt: '', class: 'k-ico' }), 'error', (e) => { const i = e.target as HTMLImageElement; if (!i.src.includes('logo.svg')) i.src = './logo.svg?v=1'; })),
    h('span', {}, h('b', {}, meta.name), h('small', {}, meta.tagline)));
  return h('div', { class: 'k-page' },
    // 29 Nov: the full site menu bar and footer are added around every tool page by assemble.py,
    // so the page keeps only the tool's own bar here (back link, icon, name + a "files stay private" note).
    h('header', { class: 'k-top' }, h('div', { class: 'k-top-l' }, back, brand),
      h('span', { class: 'k-safe' }, icon('lock', 15), 'Files never leave your device')),
    h('main', { class: 'k-main' },
      hero ? h('section', { class: 'k-hero' },
        h('div', { class: 'k-hero-t' }, h('span', { class: 'k-kick' }, 'Free · No sign-up · Runs in your browser'), h('h1', {}, hero.title), h('p', { class: 'k-lead' }, hero.lead)),
        // the tool's photo (brand/photos via make_brand.py); hidden if the file is missing
        h('figure', { class: 'k-art', 'aria-hidden': 'true' }, on(h('img', { src: './shot.webp?v=3', alt: '', width: 1280, height: 720, decoding: 'async' }), 'error', (e) => ((e.target as HTMLElement).parentElement!.remove())))) : null,
      ...body));
}

export function mount(el: HTMLElement) {
  document.getElementById('app')!.replaceChildren(el, toastBox);
}

/* ---------- toast ---------- */
const toastBox = h('div', { class: 'k-toasts', role: 'status', 'aria-live': 'polite' });
export function toast(msg: string, kind: 'ok' | 'bad' = 'ok') {
  const t = h('div', { class: `k-toast ${kind}` }, icon(kind === 'ok' ? 'check' : 'alert', 17), h('span', {}, msg));
  toastBox.append(t);
  setTimeout(() => t.classList.add('out'), 3800);
  setTimeout(() => t.remove(), 4300);
}

/* ---------- files ---------- */
export function download(data: BlobPart | Blob, name: string, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, multiple, class: 'k-sr' });
    on(i, 'change', () => { res([...(i.files ?? [])]); i.remove(); });
    document.body.append(i); i.click();
  });
}

/** A big drop area that also opens the file picker. */
export function dropZone(opts: { accept: string; multiple?: boolean; title: string; hint: string; onFiles: (f: File[]) => void; icon?: string }): HTMLElement {
  const z = h('div', { class: 'k-drop', tabindex: 0, role: 'button', 'aria-label': opts.title },
    h('span', { class: 'k-drop-ico' }, icon(opts.icon ?? 'upload', 26)), h('b', {}, opts.title), h('span', {}, opts.hint));
  const pick = () => void pickFiles(opts.accept, opts.multiple ?? true).then((f) => f.length && opts.onFiles(f));
  on(z, 'click', pick);
  on(z, 'keydown', (e) => { const k = (e as KeyboardEvent).key; if (k === 'Enter' || k === ' ') { e.preventDefault(); pick(); } });
  for (const ev of ['dragenter', 'dragover']) on(z, ev, (e) => { e.preventDefault(); z.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) on(z, ev, () => z.classList.remove('over'));
  on(z, 'drop', (e) => { e.preventDefault(); const f = [...((e as DragEvent).dataTransfer?.files ?? [])]; if (f.length) opts.onFiles(opts.multiple === false ? f.slice(0, 1) : f); });
  return z;
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function btn(label: Kid | Kid[], fn: () => void, cls = '', attrs: Record<string, string | boolean | undefined> = {}): HTMLButtonElement {
  return on(h('button', { type: 'button', class: `k-btn ${cls}`, ...attrs }, ...(Array.isArray(label) ? label : [label])), 'click', fn) as HTMLButtonElement;
}

export function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  if (!input.id) input.id = `f-${Math.random().toString(36).slice(2, 8)}`;
  return h('div', { class: 'k-field' }, h('label', { for: input.id }, label), input, hint ? h('small', {}, hint) : null);
}

/* ---------- storage that never throws ---------- */
export const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  json<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
};

/** Excel-friendly CSV (BOM + CRLF). */
export function csv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => { const s = String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This image could not be opened.')); i.src = src; });
}

/* Fonts live in /tools/fonts/ (shared with the hub), so resolve them from the page address. */
(() => {
  const u = (f: string) => new URL(`../fonts/${f}`, document.baseURI).href;
  const st = document.createElement('style');
  st.textContent = `@font-face{font-family:'Schibsted';src:url('${u('SchibstedGrotesk.woff2')}') format('woff2');font-weight:400 900;font-display:swap}`
    + `@font-face{font-family:'Atkinson';src:url('${u('AtkinsonHyperlegibleNext.woff2')}') format('woff2');font-weight:200 800;font-display:swap}`
    + `@font-face{font-family:'Nastaliq';src:url('${u('NotoNastaliqUrdu-400.woff2')}') format('woff2');font-weight:400;font-display:swap}`
    + `@font-face{font-family:'Nastaliq';src:url('${u('NotoNastaliqUrdu-700.woff2')}') format('woff2');font-weight:700;font-display:swap}`;
  document.head.append(st);
})();

/** Today's date in the user's own time zone (yyyy-mm-dd). */
export function localToday(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
