/* Tiny DOM helpers. Text always goes in as text nodes; there is no innerHTML anywhere. */
export type Kid = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | number | undefined> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function on<T extends EventTarget>(el: T, ev: string, fn: (e: Event) => void, opts?: AddEventListenerOptions): T {
  el.addEventListener(ev, fn, opts);
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: (SVGElement | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of kids) el.append(c);
  return el;
}

/** Icons are drawn on a 24px grid with a 1.7px stroke; "|" separates sub-paths. */
export const I = {
  select: 'M6 3.5l12 7.2-5.2 1.3 3 5.6-2.3 1.2-3-5.6L6.8 17z',
  pan: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11|M11 10V4a1.5 1.5 0 0 1 3 0v6|M14 10V5.5a1.5 1.5 0 0 1 3 0V12|M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.6-2.2L4 15.2a1.6 1.6 0 0 1 2.4-2.1L8 14.5',
  cloud: 'M6.5 8.5a2.3 2.3 0 0 1 3.6-2 2.3 2.3 0 0 1 3.8 0 2.3 2.3 0 0 1 3.6 2 2.3 2.3 0 0 1 0 4 2.3 2.3 0 0 1-1.6 3.4 2.3 2.3 0 0 1-3.9 1.1 2.3 2.3 0 0 1-3.9-1.1 2.3 2.3 0 0 1-1.6-3.4 2.3 2.3 0 0 1 0-4z',
  rect: 'M4.5 6.5h15v11h-15z',
  arrow: 'M5 19L18.5 5.5|M10.5 5.5h8v8',
  line: 'M5 19L19 5',
  pen: 'M15.5 4.5l4 4L9 19H5v-4z|M13 7l4 4',
  text: 'M5 7V5h14v2|M12 5v14|M9 19h6',
  stamp: 'M4.5 20.5h15|M6 17h12v-2.5a2 2 0 0 0-2-2h-2.2V9.3a2.8 2.8 0 1 0-3.6 0v3.2H8a2 2 0 0 0-2 2z',
  length: 'M3.5 15.5l12-12 5 5-12 12z|M7.5 11.5l2 2|M10.5 8.5l2 2|M13.5 5.5l2 2',
  area: 'M5 6.5l9-2.5 6 6-3 10H6.5z|M9 12h6|M9 15.5h4',
  count: 'M7 7.5m-2.3 0a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0|M17 7.5m-2.3 0a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0|M7 16.5m-2.3 0a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0|M15.5 16.5l1.3 1.3 2.7-2.8',
  calibrate: 'M4 18h16|M4 15v6|M20 15v6|M12 3v9|M9 9l3 3 3-3',
  undo: 'M9 14L4 9l5-5|M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5|M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  minus: 'M5 12h14', plus: 'M12 5v14|M5 12h14',
  fit: 'M4 9V4h5|M20 9V4h-5|M4 15v5h5|M20 15v5h-5',
  compare: 'M8 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h3|M16 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3|M12 3v18',
  download: 'M12 4v11|M7 10l5 5 5-5|M5 20h14',
  folder: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z|M14 3v5h5',
  trash: 'M4 7h16|M9 7V4.5h6V7|M6 7l1 13h10l1-13',
  copy: 'M8 8h11v12H8z|M5 16V4h11',
  prev: 'M15 6l-6 6 6 6', next: 'M9 6l6 6-6 6',
  close: 'M6 6l12 12|M18 6L6 18',
  list: 'M9 6h11|M9 12h11|M9 18h11|M4.5 6h.01|M4.5 12h.01|M4.5 18h.01',
  sheets: 'M7 3.5h10a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z|M9 21h9a2 2 0 0 0 2-2V7',
  chevron: 'M6 9l6 6 6-6',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z|M20 20l-4.8-4.8',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  keyboard: 'M3.5 6.5h17v11h-17z|M7 10h.01|M10.5 10h.01|M14 10h.01|M17 10h.01|M8 14h8',
  callout: 'M4.5 4.5h15v10h-8l-4.5 4.5v-4.5h-2.5z|M8 8.5h8|M8 11.5h5',
  ellipse: 'M12 5.5c4.7 0 8.5 2.9 8.5 6.5s-3.8 6.5-8.5 6.5S3.5 15.6 3.5 12 7.3 5.5 12 5.5z',
  polygon: 'M12 3.5l8 6-3 10.5H7L4 9.5z',
  polyline: 'M3.5 17l5-8 5 5 7-9',
  highlight: 'M14.5 4.5l5 5-7.5 7.5h-5v-5z|M4 20.5h16',
  fill: 'M5 5h14v14H5z|M5 13l8-8|M5 19L19 5|M11 19l8-8',
  cloudOval: 'M21 12 Q22.83 15.07 19.28 15.53 Q18.33 19.31 14.78 17.71 Q12 20.7 9.22 17.71 Q5.67 19.31 4.72 15.53 Q1.17 15.07 3 12 Q1.17 8.93 4.72 8.47 Q5.67 4.69 9.22 6.29 Q12 3.3 14.78 6.29 Q18.33 4.69 19.28 8.47 Q22.83 8.93 21 12 Z',
  cloudFree: 'M4 10 Q4.21 6.11 8 7 Q8.21 3.11 12 4 Q15.58 2.71 16 6.5 Q19.58 5.21 20 9 Q22.11 12.36 18.5 14 Q20.61 17.36 17 19 Q13.98 21.73 11.5 18.5 Q8.48 21.23 6 18 Q2.6 16.73 5 14 Q1.6 12.73 4 10 Z',
  cloudPlus: 'M3 11 Q4.83 8.14 6.67 11 Q8.5 8.14 10.33 11 Q12.17 8.14 14 11 Q16.86 13 14 15 Q16.86 17 14 19 Q12.17 21.86 10.33 19 Q8.5 21.86 6.67 19 Q4.83 21.86 3 19 Q0.14 17 3 15 Q0.14 13 3 11 Z|M15.5 9.5l2.5-3|M16 3h6v4.5h-6z',
  dash: 'M3 12h3|M10 12h4|M18 12h3',
  /* 2.0 */
  chest: 'M3.5 9.5h17v10h-17z|M5 9.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2.5|M10 13h4|M3.5 13h17',
  layers: 'M12 3.5l8.5 4.5L12 12.5 3.5 8z|M3.5 12L12 16.5l8.5-4.5|M3.5 16L12 20.5l8.5-4.5',
  polylength: 'M3.5 18l5-9 6 5 6-9|M3.5 15.5v5|M20.5 2.5v5',
  perimeter: 'M5 5h14v14H5z|M5 9V5h4|M15 5h4v4|M19 15v4h-4|M9 19H5v-4',
  angle: 'M4 19.5h16|M4 19.5L15.5 5|M10.5 19.5a6.5 6.5 0 0 0-2.4-5',
  symbol: 'M12 3.5l8.5 15h-17z|M12 10v4|M12 16.5h.01',
  snapshot: 'M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8|M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8|M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16|M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16|M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  comment: 'M4.5 5.5h15v10h-9l-4.5 4v-4h-1.5z|M8 9h8|M8 12h5',
  overlay: 'M4 4h11v11H4z|M9 9h11v11H9z',
  bookmark: 'M6.5 3.5h11v17l-5.5-4-5.5 4z',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z|M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  eyeOff: 'M3 3l18 18|M10.6 6a9 9 0 0 1 1.4-.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.7 3.4|M6.5 7.2C4 8.9 2.5 12 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4.2-1|M9.9 10a2.5 2.5 0 0 0 3.6 3.6',
  lock: 'M6 11h12v9.5H6z|M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9.5H6z|M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  /* view bar: a sheet with an arrow turning over it, so it never looks like undo or redo */
  turnRight: 'M3.5 11h11v9.5h-11z|M7 7a7 7 0 0 1 12 4.5v2|M16 11l3 3 3-3',
  turnLeft: 'M9.5 11h11v9.5h-11z|M17 7a7 7 0 0 0-12 4.5v2|M2 11l3 3 3-3',
  fitPage: 'M8 6.5h8v11H8z|M3.5 7.5v-4h4|M16.5 3.5h4v4|M20.5 16.5v4h-4|M7.5 20.5h-4v-4',
  fitWidth: 'M3.5 4v16|M20.5 4v16|M7 12h10|M9.5 9L6.5 12l3 3|M14.5 9l3 3-3 3',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M12 2.5v2|M12 19.5v2|M2.5 12h2|M19.5 12h2|M5.3 5.3l1.4 1.4|M17.3 17.3l1.4 1.4|M5.3 18.7l1.4-1.4|M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6|M12 17h.01',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  upload: 'M12 20V9|M7 14l5-5 5 5|M5 4h14',
  table: 'M3.5 5h17v14h-17z|M3.5 10h17|M3.5 14.5h17|M9.5 10v9',
} as const;
export type IconName = keyof typeof I;

export function icon(name: IconName, size = 20): SVGSVGElement {
  return s('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ico' },
    ...I[name].split('|').map((d) => s('path', { d })));
}

export const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } },
};

/** The same icon as a PNG, for the footer of exported PDFs. Undefined when it cannot be loaded: the export still works. */
export async function appIconPng(): Promise<Uint8Array | undefined> {
  try { const r = await fetch('./app-icon.png'); return r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined; } catch { return undefined; }
}

/** The PlanMark icon, shown beside the name everywhere. */
export function brandMark(size = 36): HTMLElement {
  // one icon everywhere (29 Nov): the PlanMark premium icon from /tools/icons, with the Vynoriq V badge
  return h('span', { class: 'mark vy-icow', style: `width:${size}px;height:${size}px` },
    h('img', { src: '../icons/planmark.webp?v=3', width: size, height: size, alt: '' }));
}
