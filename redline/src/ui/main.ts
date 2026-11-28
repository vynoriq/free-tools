import './styles.css';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ARCS, COLORS, FILLABLE, MEASURE_KINDS, STAMPS, STATUSES, WIDTHS, isMulti, strokeOf, type CloudShape, type Kind, type Markup, type Project, type Pt, type Status } from '../core/types';
import { calibrate, depthLabel, derived, formatArea, formatLength, labelAnchor, pathLength, polygonArea, quantity, quantityPlain, RATIOS, ratioLabel, scaleFromRatio, takeoff } from '../core/measure';
import { boxFrom, handles, noteBox, hit, markupBox, move, setPoint, shapePath, simplify, snapAngle, stampBox, stampLines, tagCenter, toSvgD, TAG_R, TEXT_SIZE } from '../core/geometry';
import { carryOver, describe, emptyProject, guessFromName, KIND_LABEL, logCsv, newId, nextNumber, parseProject, STATUS_LABEL, takeoffCsv, takeoffSummary, today } from '../core/project';
import { findChanges } from '../core/diff';
import { exportMarkedPdf } from '../core/exportPdf';
import { samplePdf, SAMPLE_NAME } from '../core/sample';
import { grayPage, openPdf, pageSizes, renderPage } from './pdf';
import { brandMark, h, icon, on, s, store, type IconName } from './dom';

export const APP = 'Vynoriq PlanMark';
export const VERSION = '0.4';

/* ---------- state ---------- */
type CloudTool = 'cloud-oval' | 'cloud-free' | 'cloud-plus';
type Tool = 'select' | 'pan' | 'calibrate' | CloudTool | Kind;
const CLOUD_TOOLS: Record<string, CloudShape> = { cloud: 'rect', 'cloud-oval': 'ellipse', 'cloud-free': 'poly', 'cloud-plus': 'rect' };
const toolKind = (t: Tool): Kind => (t in CLOUD_TOOLS ? 'cloud' : t === 'calibrate' ? 'length' : (t as Kind));
type SortKey = 'n' | 'kind' | 'page' | 'note' | 'qty' | 'status' | 'author' | 'date';
interface State {
  pdf: PDFDocumentProxy | null;
  bytes: Uint8Array | null;
  project: Project | null;
  page: number;
  zoom: number;
  fit: boolean;
  tool: Tool;
  color: string;
  width: number | undefined;
  cloudShape: CloudShape;
  arc: number;
  fill: boolean;
  dash: boolean;
  selected: string | null;
  author: string;
  filter: 'all' | 'open' | 'page';
  query: string;
  sort: { key: SortKey; dir: 1 | -1 };
  dock: boolean;
  /** Phone layout: which bottom sheet is open. */
  sheet: 'none' | 'dock' | 'panel';
  busy: string | null;
}
const st: State = {
  pdf: null, bytes: null, project: null, page: 1, zoom: 1, fit: true, tool: 'cloud', color: COLORS[0], width: undefined,
  cloudShape: 'rect', arc: 9, fill: false, dash: false,
  selected: null, author: store.get('ink_author') ?? store.get('rl_author') ?? '', filter: 'all', query: '',
  sort: { key: 'n', dir: 1 }, dock: store.get('ink_dock') !== '0', sheet: 'none', busy: null,
};
const undo: Markup[][] = [], redo: Markup[][] = [];
let clip: Markup | null = null;

interface ToolDef { t: Tool; label: string; key: string; icon: IconName }
const TOOL_GROUPS: { name: string; tools: ToolDef[] }[] = [
  { name: 'Navigate', tools: [{ t: 'select', label: 'Select', key: 'V', icon: 'select' }, { t: 'pan', label: 'Pan', key: 'H', icon: 'pan' }] },
  { name: 'Markup', tools: [
    { t: 'cloud', label: 'Cloud', key: 'C', icon: 'cloud' }, { t: 'cloud-oval', label: 'Oval cloud', key: 'O', icon: 'cloudOval' },
    { t: 'cloud-free', label: 'Free cloud', key: 'F', icon: 'cloudFree' }, { t: 'cloud-plus', label: 'Cloud + note', key: 'J', icon: 'cloudPlus' },
    { t: 'callout', label: 'Callout', key: 'Q', icon: 'callout' },
    { t: 'rect', label: 'Box', key: 'R', icon: 'rect' }, { t: 'ellipse', label: 'Ellipse', key: 'E', icon: 'ellipse' },
    { t: 'polygon', label: 'Polygon', key: 'Y', icon: 'polygon' }, { t: 'arrow', label: 'Arrow', key: 'A', icon: 'arrow' },
    { t: 'line', label: 'Line', key: 'L', icon: 'line' }, { t: 'polyline', label: 'Polyline', key: 'U', icon: 'polyline' },
    { t: 'pen', label: 'Pen', key: 'P', icon: 'pen' }, { t: 'highlight', label: 'Highlight', key: 'I', icon: 'highlight' },
    { t: 'text', label: 'Text', key: 'T', icon: 'text' }, { t: 'stamp', label: 'Stamp', key: 'S', icon: 'stamp' },
  ] },
  { name: 'Measure', tools: [
    { t: 'length', label: 'Length', key: 'M', icon: 'length' }, { t: 'area', label: 'Area', key: 'G', icon: 'area' },
    { t: 'count', label: 'Count', key: 'N', icon: 'count' }, { t: 'calibrate', label: 'Calibrate', key: 'K', icon: 'calibrate' },
  ] },
];
const ALL_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);
const toolDef = (t: Tool) => ALL_TOOLS.find((x) => x.t === t)!;
const HINTS: Record<Tool, string> = {
  select: 'Click a markup to edit it. Drag to move, drag a handle to reshape.',
  pan: 'Drag to move around the sheet. Hold Space with any tool to pan.',
  cloud: 'Drag a box cloud round the part that changed.', rect: 'Drag to draw a box.',
  'cloud-oval': 'Drag an oval cloud round the part that changed.',
  'cloud-free': 'Click round the area, corner by corner. Double-click or Enter to finish.',
  'cloud-plus': 'Drag a cloud, then type the note. Drag the note box handle to move it.',
  callout: 'Drag from the point you are calling out to where the note goes, then type the note.',
  ellipse: 'Drag to draw an ellipse.', polygon: 'Click each corner. Double-click or Enter to finish.',
  polyline: 'Click each point. Double-click or Enter to finish.', highlight: 'Drag over the area to highlight.', arrow: 'Drag from the note to the point.',
  line: 'Drag to draw a line. Hold Shift to keep it straight.', pen: 'Draw freehand.', text: 'Click where the text goes, then type it in Properties.',
  stamp: 'Click where the stamp goes. Pick the wording in Properties.',
  length: 'Drag along what you want to measure. Hold Shift for straight lines.',
  area: 'Click each corner. Double-click, press Enter or click the first point to finish.',
  count: 'Click each item to count it. Double-click or press Enter to finish.',
  calibrate: 'Drag along a dimension you know, then enter its real length.',
};

/* ---------- persistence ---------- */
function saveKey(p: Project) { return `rl_proj_${p.fileName}_${p.pages.length}`; }
let saveTimer = 0;
function persist() {
  const p = st.project; if (!p) return;
  p.updated = new Date().toISOString();
  setSaved('saving');
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { store.set(saveKey(p), JSON.stringify(p)); setSaved('saved'); }, 300);
}
function commit(next: Markup[]) {
  const p = st.project; if (!p) return;
  undo.push(p.markups); if (undo.length > 100) undo.shift();
  redo.length = 0;
  p.markups = next;
  persist();
}
function doUndo() { const p = st.project; const prev = undo.pop(); if (!p || !prev) return; redo.push(p.markups); p.markups = prev; persist(); if (st.selected && !prev.some((m) => m.id === st.selected)) st.selected = null; drawAll(); }
function doRedo() { const p = st.project; const nxt = redo.pop(); if (!p || !nxt) return; undo.push(p.markups); p.markups = nxt; persist(); drawAll(); }

/* ---------- toast ---------- */
const toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
function toast(msg: string, kind: 'ok' | 'bad' = 'ok') {
  const t = h('div', { class: `toast ${kind}` }, icon(kind === 'ok' ? 'check' : 'close', 18), h('span', {}, msg));
  toastBox.append(t);
  setTimeout(() => t.classList.add('out'), 4200);
  setTimeout(() => t.remove(), 4700);
}

/* ---------- files ---------- */
function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function pickFile(accept: string): Promise<File | null> {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, class: 'sr' });
    on(i, 'change', () => { res(i.files?.[0] ?? null); i.remove(); });
    document.body.append(i); i.click();
  });
}
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const baseName = () => { const p = st.project!; return `${p.drawing || 'drawing'}${p.rev ? `_${p.rev}` : ''}`; };

async function loadPdf(bytes: Uint8Array, fileName: string) {
  setBusy('Opening drawing…');
  try {
    const pdf = await openPdf(bytes);
    const pages = await pageSizes(pdf);
    void st.pdf?.loadingTask.destroy();
    st.pdf = pdf; st.bytes = bytes; st.page = 1; st.selected = null; st.fit = true;
    undo.length = 0; redo.length = 0;
    let p = emptyProject(fileName, pages);
    const saved = store.get(saveKey(p));
    if (saved) {
      try {
        const back = parseProject(saved, pages.length);
        if (back.markups.length) { p = { ...back, pages, fileName }; toast(`Restored ${back.markups.length} markup${back.markups.length === 1 ? '' : 's'} from your last session on this file.`); }
      } catch { /* ignore broken autosave */ }
    }
    st.project = p;
    renderApp();
  } catch (e) {
    console.error(e);
    toast(`Could not open this PDF. ${(e as Error).message ?? ''}`.trim(), 'bad');
  } finally { setBusy(null); }
}

async function openFile(f: File | null) {
  if (!f) return;
  if (!isPdf(f)) { toast('Please choose a PDF drawing.', 'bad'); return; }
  await loadPdf(new Uint8Array(await f.arrayBuffer()), f.name);
}

async function openSample() {
  const bytes = await samplePdf('P01');
  await loadPdf(bytes, SAMPLE_NAME('P01'));
  const p = st.project;
  if (p && p.markups.length === 0) {
    const base = { color: COLORS[0], status: 'open' as Status, author: st.author || 'Site engineer', date: today(), source: 'manual' as const, rev: p.rev };
    p.markups = [
      { ...base, id: newId(), n: 1, kind: 'cloud', page: 1, pts: [[420, 120], [560, 560]], note: 'Internal wall built 600 mm east of design to clear the column footing.' },
      { ...base, id: newId(), n: 2, kind: 'arrow', page: 1, pts: [[700, 128], [600, 188]], note: 'Header installed at +2.85, not +3.10, to pass under the beam.' },
      { ...base, id: newId(), n: 3, kind: 'text', page: 1, pts: [[712, 126]], text: 'HEADER AT +2.85', note: 'Level noted on drawing.' },
      { ...base, id: newId(), n: 4, kind: 'area', page: 1, color: COLORS[1], pts: [[560, 572], [760, 572], [760, 682], [560, 682]], note: 'Break tank plinth area for the as-built quantity.' },
      { ...base, id: newId(), n: 5, kind: 'length', page: 1, color: COLORS[1], pts: [[102, 735], [450, 735]], note: 'Pump room wall, grid 1 to the internal wall.' },
      { ...base, id: newId(), n: 6, kind: 'count', page: 1, color: COLORS[3], pts: [[195, 255], [195, 378]], note: 'Pumps installed.', status: 'incorporated' },
      { ...base, id: newId(), n: 7, kind: 'stamp', page: 1, color: COLORS[2], pts: [[905, 470]], text: `AS BUILT\n${today()}${st.author ? ` · ${st.author}` : ''}`, note: 'Sheet marked as built.' },
    ];
    p.scales = { '1': scaleFromRatio(50) };
    persist(); drawAll(); drawPage();
  }
}

/* ---------- Find changes / new revision ---------- */
async function openRevision() {
  const p = st.project, oldPdf = st.pdf;
  if (!p || !oldPdf) return;
  const f = await pickFile('application/pdf,.pdf');
  if (!f) return;
  if (!isPdf(f)) { toast('Please choose a PDF drawing.', 'bad'); return; }
  const bytes = new Uint8Array(await f.arrayBuffer());
  const choice = await revisionDialog(f.name, p);
  if (!choice) return;
  await applyRevision(bytes, f.name, choice);
}

async function applyRevision(bytes: Uint8Array, name: string, choice: { carry: boolean; find: boolean }) {
  const p = st.project!, oldPdf = st.pdf!;
  setBusy('Comparing revisions…');
  try {
    const newPdf = await openPdf(bytes);
    const newPages = await pageSizes(newPdf);
    const g = guessFromName(name);
    const newRev = g.rev || 'NEW';
    const { kept, dropped } = choice.carry ? carryOver(p.markups, p.pages, newPages) : { kept: [], dropped: [] };
    const auto: Markup[] = [];
    if (choice.find) {
      const pages = Math.min(oldPdf.numPages, newPdf.numPages);
      let n = nextNumber(kept);
      for (let i = 1; i <= pages; i++) {
        setBusy(`Comparing sheet ${i} of ${pages}…`);
        const o = p.pages[i - 1]!, nw = newPages[i - 1]!;
        if (Math.abs(o.w / o.h - nw.w / nw.h) > 0.01) continue; // different sheet shape: skip
        const px = Math.min(2400, Math.round(nw.w * 2));
        const [A, B] = await Promise.all([grayPage(await oldPdf.getPage(i), px), grayPage(await newPdf.getPage(i), px)]);
        if (A.w !== B.w || A.h !== B.h) continue;
        const regions = findChanges(A.g, B.g, A.w, A.h, { cell: Math.max(6, Math.round(px / 300)), margin: Math.round(px / 200) });
        for (const r of regions) {
          const pad = 6;
          const a: Pt = [r.x / B.scale - pad, r.y / B.scale - pad], b: Pt = [(r.x + r.w) / B.scale + pad, (r.y + r.h) / B.scale + pad];
          auto.push({
            id: newId(), n: n++, kind: 'cloud', page: i, pts: [a, b], color: '#d97706', status: 'open',
            note: '',
            author: 'Find changes', date: today(), source: 'auto', rev: newRev,
          });
        }
      }
    }
    void st.pdf?.loadingTask.destroy();
    st.pdf = newPdf; st.bytes = bytes;
    const scales: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.scales ?? {})) {
      const o = p.pages[Number(k) - 1], nw = newPages[Number(k) - 1];
      if (o && nw && Math.abs(o.w - nw.w) < 1 && Math.abs(o.h - nw.h) < 1) scales[k] = v;
    }
    st.project = { ...p, fileName: name, rev: g.rev || p.rev, drawing: p.drawing || g.drawing, pages: newPages, markups: [...kept, ...auto], scales };
    undo.length = 0; redo.length = 0; st.selected = null;
    persist(); renderApp();
    const parts: string[] = [];
    if (choice.carry) parts.push(`Carried ${kept.length} markup${kept.length === 1 ? '' : 's'} to ${newRev}.`);
    if (dropped.length) parts.push(`${dropped.length} were on sheets that no longer exist.`);
    if (choice.find) parts.push(auto.length ? `Found ${auto.length} changed area${auto.length === 1 ? '' : 's'}, clouded in orange.` : 'No changes found between the two revisions.');
    toast(parts.join(' '));
    if (auto[0]) { st.page = auto[0].page; st.selected = auto[0].id; drawAll(); }
  } catch (e) {
    console.error(e);
    toast(`Could not compare: ${(e as Error).message}`, 'bad');
  } finally { setBusy(null); }
}

function revisionDialog(name: string, p: Project): Promise<{ carry: boolean; find: boolean } | null> {
  return new Promise((res) => {
    const carry = h('input', { type: 'checkbox', checked: p.markups.length > 0 });
    const find = h('input', { type: 'checkbox', checked: true });
    const g = guessFromName(name);
    const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t' }, 'Open new revision'),
      h('p', { class: 'muted' }, `${p.drawing}${p.rev ? ` ${p.rev}` : ''} → ${g.rev ? `${g.drawing} ${g.rev}` : name}`),
      h('label', { class: 'opt' }, carry, h('span', {}, h('b', {}, 'Carry my markups over'), h('small', {}, `${p.markups.length} markup${p.markups.length === 1 ? '' : 's'} move to the same place on the new sheet.`))),
      h('label', { class: 'opt' }, find, h('span', {}, h('b', {}, 'Find what changed'), h('small', {}, 'Compares the two sheets and puts an orange cloud on every area that is different.'))),
      h('div', { class: 'dlg-actions' },
        on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => { dlg.close(); res(null); }),
        on(h('button', { class: 'btn primary', type: 'button' }, 'Open revision'), 'click', () => { dlg.close(); res({ carry: carry.checked, find: find.checked }); }),
      ));
    on(dlg, 'cancel', () => res(null));
    on(dlg, 'close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  });
}

/* ---------- export ---------- */
async function exportPdf() {
  const p = st.project; if (!p || !st.bytes) return;
  setBusy('Making the marked PDF…');
  try {
    const out = await exportMarkedPdf(st.bytes, p);
    download(out as BlobPart, `${baseName()}_MARKED.pdf`, 'application/pdf');
    toast('Marked PDF saved, with the markup log as the last page.');
  } catch (e) {
    console.error(e);
    toast(`Could not make the PDF: ${(e as Error).message}`, 'bad');
  } finally { setBusy(null); }
}
function exportCsv() { const p = st.project; if (p) download(logCsv(p), `${baseName()}_markup-log.csv`, 'text/csv;charset=utf-8'); }
function exportTakeoff() { const p = st.project; if (p) download(takeoffCsv(p), `${baseName()}_take-off.csv`, 'text/csv;charset=utf-8'); }
function exportJson() { const p = st.project; if (p) download(JSON.stringify(p, null, 1), `${baseName()}.planmark.json`, 'application/json'); }
async function importJson() {
  const p = st.project; if (!p) return;
  const f = await pickFile('.json,application/json'); if (!f) return;
  try {
    const back = parseProject(await f.text(), p.pages.length);
    commit(back.markups);
    p.drawing = back.drawing || p.drawing; p.rev = back.rev || p.rev;
    p.scales = { ...p.scales, ...back.scales };
    st.selected = null; renderApp();
    toast(`Loaded ${back.markups.length} markup${back.markups.length === 1 ? '' : 's'}.`);
  } catch (e) { toast((e as Error).message, 'bad'); }
}

/* ---------- busy overlay ---------- */
const busyEl = h('div', { class: 'busy', hidden: true }, h('div', { class: 'spinner' }), h('span', {}));
function setBusy(msg: string | null) {
  st.busy = msg;
  busyEl.hidden = !msg;
  (busyEl.lastChild as HTMLElement).textContent = msg ?? '';
}


/* ---------- app shell ---------- */
const root = document.getElementById('app')!;

function renderApp() {
  cancelMulti();
  root.replaceChildren(st.project ? workspace() : landing(), toastBox, busyEl);
  if (st.project) requestAnimationFrame(() => { if (st.fit) fitWidth(); else void drawPage(); void drawThumbs(); });
}

/* ---------- landing ---------- */
function landing(): HTMLElement {
  const drop = h('div', { class: 'drop', tabindex: 0, role: 'button', 'aria-label': 'Open a PDF drawing' },
    h('span', { class: 'drop-ico' }, icon('file', 28)),
    h('b', {}, 'Open a drawing'),
    h('span', {}, 'Drop a PDF here or click to choose. It never leaves your computer.'));
  on(drop, 'click', () => void pickFile('application/pdf,.pdf').then(openFile));
  on(drop, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') { e.preventDefault(); drop.click(); } });
  for (const ev of ['dragenter', 'dragover']) on(drop, ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) on(drop, ev, () => drop.classList.remove('over'));
  on(drop, 'drop', (e) => { e.preventDefault(); void openFile((e as DragEvent).dataTransfer?.files[0] ?? null); });

  const features: [IconName, string, string][] = [
    ['cloud', 'Mark up', 'Clouds, arrows, text, pen and stamps. Every markup is numbered and logged.'],
    ['area', 'Measure', 'Length, area and count at the sheet scale, or calibrate from any dimension.'],
    ['compare', 'Compare revisions', 'Open the next revision: markups carry over and every change gets clouded.'],
    ['download', 'Hand over', 'Marked PDF with the log page, plus the log for Excel.'],
  ];
  return h('div', { class: 'land' },
    h('header', { class: 'site-top' },
      h('a', { class: 'brand', href: '../' }, brandMark(34), h('span', {}, h('span', { class: 'brand-name' }, 'PlanMark'), h('small', {}, 'Vynoriq Tools'))),
      h('nav', { 'aria-label': 'Vynoriq' }, h('a', { href: '../', class: 'nav-back' }, icon('prev', 16), 'All tools'), h('a', { href: '/', class: 'nav-home' }, 'Vynoriq'), h('a', { href: '/academy/' }, 'Academy'))),
    h('main', { class: 'land-main' },
      h('section', { class: 'land-copy' },
        h('p', { class: 'kicker' }, 'Free · open source · works offline'),
        h('h1', {}, 'Mark up, measure and compare construction drawings.'),
        h('p', { class: 'lead' }, 'Redline shop drawings, take off lengths and areas, stamp sheets, and let PlanMark find what changed between revisions. Everything runs in your browser.'),
        h('div', { class: 'cta' }, drop,
          on(h('button', { class: 'btn ghost wide', type: 'button' }, 'Try it on a sample drawing'), 'click', () => void openSample())),
        h('p', { class: 'small muted' }, 'No account. No upload. Your drawings stay on your device.')),
      h('section', { class: 'preview', 'aria-hidden': 'true' }, previewArt())),
    h('section', { class: 'feat' }, ...features.map(([ic, t, d]) => h('div', { class: 'feat-i' }, h('span', { class: 'feat-ico' }, icon(ic, 22)), h('b', {}, t), h('span', {}, d)))),
    h('footer', { class: 'foot' }, `${APP} ${VERSION} · MIT licence · Vynoriq Tools`));
}

/** A small drawn picture of the workspace for the landing page. */
function previewArt(): SVGSVGElement {
  const g = s('svg', { viewBox: '0 0 520 360', class: 'pv' });
  g.append(
    s('rect', { x: 0, y: 0, width: 520, height: 360, rx: 14, fill: '#14171d', stroke: '#2a2f39' }),
    s('rect', { x: 0, y: 0, width: 520, height: 34, rx: 14, fill: '#1a1e26' }), s('rect', { x: 0, y: 20, width: 520, height: 14, fill: '#1a1e26' }),
    ...[0, 1, 2].map((i) => s('circle', { cx: 18 + i * 14, cy: 17, r: 4, fill: ['#ff5f57', '#febc2e', '#28c840'][i]! })),
    s('rect', { x: 0, y: 34, width: 42, height: 326, fill: '#171a21' }),
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => s('rect', { x: 11, y: 48 + i * 30, width: 20, height: 20, rx: 5, fill: i === 1 ? 'rgba(255,77,94,.22)' : '#232833' })),
    s('rect', { x: 400, y: 34, width: 120, height: 326, fill: '#171a21' }),
    ...[0, 1, 2, 3].map((i) => s('rect', { x: 412, y: 52 + i * 26, width: i % 2 ? 70 : 96, height: 8, rx: 4, fill: '#2a2f39' })),
    s('rect', { x: 412, y: 170, width: 96, height: 44, rx: 8, fill: 'rgba(91,140,255,.14)', stroke: 'rgba(91,140,255,.4)' }),
    s('rect', { x: 422, y: 182, width: 50, height: 10, rx: 4, fill: '#8ab0ff' }),
    s('rect', { x: 56, y: 50, width: 330, height: 236, fill: '#fff' }),
    s('rect', { x: 72, y: 66, width: 230, height: 190, fill: 'none', stroke: '#2a2f39', 'stroke-width': 5 }),
    s('path', { d: 'M180 70v120', stroke: '#2a2f39', 'stroke-width': 4 }),
    s('path', { d: 'M90 100h70v50H90z', fill: 'none', stroke: '#2a2f39', 'stroke-width': 1.5 }),
    s('path', { d: 'M110 230h90v-10', fill: 'none', stroke: '#2b67e0', 'stroke-width': 2.5 }),
    s('rect', { x: 215, y: 190, width: 70, height: 45, fill: 'rgba(31,111,235,.15)', stroke: '#1f6feb', 'stroke-width': 1.5 }),
    s('text', { x: 250, y: 216, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#1f6feb', 'font-family': 'Arial' }, '13.75 m²'),
    s('path', { d: toSvgD(shapePath({ id: 'x', n: 1, kind: 'cloud', page: 1, pts: [[160, 74], [200, 200]], note: '', color: '', status: 'open', author: '', date: '', source: 'manual', rev: '' })), fill: 'none', stroke: '#ff4d5e', 'stroke-width': 2 }),
    s('circle', { cx: 152, cy: 66, r: 8, fill: '#ff4d5e' }), s('text', { x: 152, y: 69.5, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: '#fff', 'font-family': 'Arial' }, '1'),
    s('rect', { x: 312, y: 110, width: 62, height: 26, rx: 4, fill: '#fff', stroke: '#0e9f6e', 'stroke-width': 2 }),
    s('text', { x: 343, y: 127, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 700, fill: '#0e9f6e', 'font-family': 'Arial' }, 'AS BUILT'),
    s('rect', { x: 42, y: 296, width: 358, height: 64, fill: '#12151b' }),
    ...[0, 1, 2].map((i) => s('rect', { x: 56, y: 308 + i * 15, width: 330, height: 9, rx: 3, fill: i === 0 ? '#232833' : '#1b1f27' })),
  );
  return g;
}

/* ---------- workspace refs ---------- */
let viewer!: HTMLDivElement, sheet!: HTMLDivElement, canvas!: HTMLCanvasElement, overlay!: SVGSVGElement;
let panel!: HTMLElement, dockEl!: HTMLElement, thumbsEl: HTMLElement | null = null;
let zoomLabel!: HTMLSpanElement, zoomFloatLabel: HTMLButtonElement | null = null, pageLabel: HTMLSpanElement | null = null;
let statusTool!: HTMLSpanElement, statusXY!: HTMLSpanElement, statusScale!: HTMLButtonElement, statusSaved!: HTMLSpanElement, statusZoom!: HTMLSpanElement;
let readout!: HTMLDivElement, hintEl!: HTMLDivElement, propColors!: HTMLElement, propWidth!: HTMLElement, propCloud!: HTMLElement, propStyle!: HTMLElement;

function setSaved(state: 'saving' | 'saved') {
  if (!statusSaved) return;
  statusSaved.textContent = state === 'saving' ? 'Saving…' : 'Saved in this browser';
  statusSaved.classList.toggle('ok', state === 'saved');
}

function toolButton(t: ToolDef): HTMLButtonElement {
  const b = h('button', { class: `tool${st.tool === t.t ? ' on' : ''}`, type: 'button', 'aria-pressed': st.tool === t.t ? 'true' : 'false', 'aria-label': `${t.label} (${t.key})`, 'data-tool': t.t, 'data-tip': `${t.label}  ${t.key}` },
    icon(t.icon, 21), h('span', { class: 'tool-l' }, t.label));
  on(b, 'click', () => setTool(t.t));
  return b;
}
function setTool(t: Tool) {
  cancelMulti();
  if (st.sheet !== 'none' && phone()) setSheet('none');
  st.tool = t;
  // Picking a drawing tool starts something new: the bar then sets up the next markup, not the old one.
  if (t !== 'select' && t !== 'pan' && st.selected) { st.selected = null; drawMarkups(); drawPanel(); drawDock(); }
  document.querySelectorAll<HTMLButtonElement>('.tool').forEach((b) => { const onn = b.dataset.tool === t; b.classList.toggle('on', onn); b.setAttribute('aria-pressed', String(onn)); });
  overlay?.classList.toggle('drawing', t !== 'select' && t !== 'pan');
  overlay?.classList.toggle('panning', t === 'pan');
  showHint();
  if (propColors) fillAppearance();
}
function iconBtn(name: IconName, label: string, fn: () => void, cls = ''): HTMLButtonElement {
  return on(h('button', { class: `ib ${cls}`, type: 'button', 'aria-label': label, 'data-tip': label }, icon(name, 19)), 'click', fn) as HTMLButtonElement;
}

/* ---------- phone layout: bottom sheets ---------- */
const phone = () => window.matchMedia('(max-width: 900px)').matches;
let appEl: HTMLElement | null = null, dockBtn: HTMLButtonElement | null = null, panelBtn: HTMLButtonElement | null = null;
function setSheet(which: 'none' | 'dock' | 'panel') {
  st.sheet = which;
  appEl?.classList.toggle('sheet-dock', which === 'dock');
  appEl?.classList.toggle('sheet-panel', which === 'panel');
  panelBtn?.classList.toggle('on', which === 'panel');
  panelBtn?.setAttribute('aria-pressed', String(which === 'panel'));
  if (phone() && dockBtn) { dockBtn.classList.toggle('on', which === 'dock'); dockBtn.setAttribute('aria-pressed', String(which === 'dock')); }
}
function sheetTop(title: string, which: 'dock' | 'panel'): HTMLElement {
  return h('div', { class: 'sheet-top' }, h('b', {}, title), iconBtn('close', 'Close', () => { if (st.sheet === which) setSheet('none'); }));
}

/* ---------- touch: two fingers pinch to zoom and drag to pan ---------- */
let pinching = false;
let abortDraft: () => void = () => {};
function bindPinch() {
  let g: { d: number; z: number; px: number; py: number } | null = null;
  const mid = (t: TouchList) => ({ x: (t[0]!.clientX + t[1]!.clientX) / 2, y: (t[0]!.clientY + t[1]!.clientY) / 2 });
  const dist = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
  on(viewer, 'touchstart', (ev) => {
    const e = ev as TouchEvent;
    if (e.touches.length !== 2) return;
    e.preventDefault();
    pinching = true; abortDraft(); cancelMulti(); hideReadout();
    const m = mid(e.touches), sr = sheet.getBoundingClientRect();
    g = { d: dist(e.touches) || 1, z: st.zoom, px: (m.x - sr.left) / st.zoom, py: (m.y - sr.top) / st.zoom };
  }, { passive: false });
  on(viewer, 'touchmove', (ev) => {
    const e = ev as TouchEvent;
    if (!g || e.touches.length !== 2) return;
    e.preventDefault();
    const m = mid(e.touches);
    st.zoom = Math.min(8, Math.max(0.1, g.z * (dist(e.touches) / g.d)));
    st.fit = false;
    sizeSheet();
    const nr = sheet.getBoundingClientRect();
    viewer.scrollLeft += nr.left + g.px * st.zoom - m.x;
    viewer.scrollTop += nr.top + g.py * st.zoom - m.y;
  }, { passive: false });
  const end = (ev: Event) => {
    const e = ev as TouchEvent;
    if (g && e.touches.length < 2) { g = null; void drawPage(); }
    if (e.touches.length === 0) setTimeout(() => { pinching = false; }, 60);
  };
  on(viewer, 'touchend', end); on(viewer, 'touchcancel', end);
}

/* ---------- workspace ---------- */
function workspace(): HTMLElement {
  const p = st.project!;
  const multiPage = p.pages.length > 1;

  // Title bar
  const title = h('header', { class: 'titlebar' },
    h('a', { class: 'back', href: '../', 'aria-label': 'Back to all tools', 'data-tip': 'All tools (your markups are saved)' }, icon('prev', 18), h('span', { class: 'hide-s' }, 'Tools')),
    h('a', { class: 'brand sm', href: './', 'aria-label': `${APP} home` }, brandMark(28), h('span', { class: 'brand-name' }, 'PlanMark')),
    h('span', { class: 'tsep', 'aria-hidden': 'true' }),
    h('div', { class: 'docname' }, icon('file', 16), h('b', { title: p.fileName }, p.drawing || p.fileName), p.rev ? h('span', { class: 'rev' }, p.rev) : null),
    h('div', { class: 'grow' }),
    on(h('button', { class: 'btn ghost sm hide-s', type: 'button' }, icon('folder', 17), h('span', {}, 'Open')), 'click', () => void pickFile('application/pdf,.pdf').then(openFile)),
    on(h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'New revision', 'data-tip': 'Open the next revision: carry markups and find changes' }, icon('compare', 17), h('span', { class: 'hide-s' }, 'New revision')), 'click', () => void openRevision()),
    exportMenu());

  // Properties bar (appearance + view)
  propColors = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
  propWidth = h('div', { class: 'weights', role: 'radiogroup', 'aria-label': 'Line weight' });
  propCloud = h('div', { class: 'pgroup cloud-opts' });
  propStyle = h('div', { class: 'pgroup' });
  fillAppearance();
  zoomLabel = h('span', { class: 'zl' }, '100%');
  pageLabel = multiPage ? h('span', { class: 'pl' }, '') : null;
  const propbar = h('div', { class: 'propbar' },
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Colour'), propColors),
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Weight'), propWidth),
    propStyle, propCloud,
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Scale'), scaleControl()),
    h('div', { class: 'pgroup' }, iconBtn('undo', 'Undo  Ctrl+Z', doUndo), iconBtn('redo', 'Redo  Ctrl+Y', doRedo)),
    h('div', { class: 'grow' }),
    multiPage ? h('div', { class: 'pgroup' }, iconBtn('prev', 'Previous sheet  PgUp', () => goPage(st.page - 1)), pageLabel!, iconBtn('next', 'Next sheet  PgDn', () => goPage(st.page + 1))) : null,
    h('div', { class: 'pgroup' }, iconBtn('minus', 'Zoom out  -', () => zoomBy(1 / 1.25)), zoomLabel, iconBtn('plus', 'Zoom in  +', () => zoomBy(1.25)), iconBtn('fit', 'Fit width  0', () => { st.fit = true; fitWidth(); })));

  // Tool rail
  const rail = h('nav', { class: 'rail', 'aria-label': 'Tools' },
    ...TOOL_GROUPS.flatMap((g, i) => [
      ...(i ? [h('span', { class: 'rail-sep', 'aria-hidden': 'true' })] : []),
      h('div', { class: 'rail-g', role: 'toolbar', 'aria-label': g.name }, ...g.tools.map(toolButton)),
    ]));

  // Stage
  canvas = h('canvas', { class: 'pdf', 'aria-hidden': 'true' });
  overlay = s('svg', { class: `ov${st.tool !== 'select' && st.tool !== 'pan' ? ' drawing' : ''}${st.tool === 'pan' ? ' panning' : ''}`, role: 'img', 'aria-label': 'Markups on the drawing' });
  sheet = h('div', { class: 'sheet' }, canvas, overlay as unknown as Node);
  viewer = h('div', { class: 'viewer', tabindex: 0, 'aria-label': 'Drawing' }, sheet);
  readout = h('div', { class: 'readout', hidden: true, 'aria-hidden': 'true' });
  hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  on(viewer, 'wheel', (e) => {
    const w = e as WheelEvent;
    if (w.ctrlKey || w.metaKey) { e.preventDefault(); zoomAt(w.deltaY < 0 ? 1.12 : 1 / 1.12, w.clientX, w.clientY); }
  }, { passive: false });
  bindPinch();
  bindDrawing();
  bindPan();
  // Zoom buttons that stay on the drawing (the bar above scrolls off on phones).
  zoomFloatLabel = on(h('button', { class: 'zf-pct', type: 'button', 'aria-label': 'Fit the sheet to the screen', 'data-tip': 'Fit  0' }, '100%'), 'click', () => { st.fit = true; fitWidth(); }) as HTMLButtonElement;
  const zoomFloat = h('div', { class: 'zoomfloat', role: 'group', 'aria-label': 'Zoom' },
    iconBtn('minus', 'Zoom out', () => zoomBy(1 / 1.25)), zoomFloatLabel, iconBtn('plus', 'Zoom in', () => zoomBy(1.25)),
    h('span', { class: 'zf-sep', 'aria-hidden': 'true' }), iconBtn('fit', 'Fit to screen', () => { st.fit = true; fitWidth(); }));
  const stage = h('div', { class: 'stage' }, viewer, hintEl, readout, zoomFloat);

  thumbsEl = multiPage ? h('aside', { class: 'thumbs', 'aria-label': 'Sheets' }, h('div', { class: 'pane-h' }, icon('sheets', 16), h('b', {}, 'Sheets'), h('span', { class: 'count' }, String(p.pages.length)))) : null;
  panel = h('aside', { class: 'panel', 'aria-label': 'Properties' });
  dockEl = h('section', { class: `dock${st.dock ? '' : ' closed'}`, 'aria-label': 'Markups list' });

  // Status bar
  statusTool = h('span', { class: 'st-tool' });
  statusXY = h('span', { class: 'st-xy' }, '–');
  statusScale = on(h('button', { class: 'st-btn', type: 'button', 'aria-label': 'Change scale' }), 'click', () => scaleSel?.focus()) as HTMLButtonElement;
  statusZoom = h('span', {});
  statusSaved = h('span', { class: 'st-saved ok' }, 'Saved in this browser');
  st.sheet = 'none';
  const dBtn = on(h('button', { class: `st-btn${st.dock && !phone() ? ' on' : ''}`, type: 'button', 'aria-pressed': String(st.dock && !phone()) }, icon('list', 15), h('span', {}, 'Markups')), 'click', () => {
    if (phone()) { setSheet(st.sheet === 'dock' ? 'none' : 'dock'); return; }
    st.dock = !st.dock; store.set('ink_dock', st.dock ? '1' : '0');
    dockEl.classList.toggle('closed', !st.dock); dBtn.classList.toggle('on', st.dock); dBtn.setAttribute('aria-pressed', String(st.dock));
    requestAnimationFrame(() => { if (st.fit) fitWidth(); });
  }) as HTMLButtonElement;
  dockBtn = dBtn;
  panelBtn = on(h('button', { class: 'st-btn mob-only', type: 'button', 'aria-pressed': 'false' }, icon('select', 15), h('span', {}, 'Details')), 'click', () => setSheet(st.sheet === 'panel' ? 'none' : 'panel')) as HTMLButtonElement;
  const status = h('footer', { class: 'statusbar' }, statusTool, h('span', { class: 'grow' }), statusXY, statusScale, statusZoom, statusSaved, panelBtn, dBtn);

  const app = appEl = h('div', { class: `app${multiPage ? ' has-thumbs' : ''}` }, title, propbar,
    h('div', { class: 'main' }, rail, thumbsEl, h('div', { class: 'center' }, stage, dockEl), panel), status);
  drawPanel(); drawDock(); showHint(); updateStatus();
  return app;
}

function exportMenu(): HTMLElement {
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true });
  const item = (ic: IconName, label: string, hint: string, fn: () => void) =>
    on(h('button', { class: 'mi', type: 'button', role: 'menuitem' }, icon(ic, 18), h('span', {}, h('b', {}, label), h('small', {}, hint))), 'click', () => { menu.hidden = true; fn(); });
  menu.append(
    item('file', 'Marked PDF', 'Drawing with markups and the log page', () => void exportPdf()),
    item('list', 'Markup log for Excel', 'CSV, one row per markup', exportCsv),
    item('area', 'Take-off sheet for Excel', 'Totals per group: length, area, volume, count', exportTakeoff),
    item('download', 'Save markups', 'A small file to continue later or share', exportJson),
    item('folder', 'Open saved markups', 'Load a markups file onto this drawing', () => void importJson()));
  const btn = h('button', { class: 'btn primary sm', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Export' }, icon('download', 17), h('span', { class: 'hide-s' }, 'Export'));
  on(btn, 'click', (e) => {
    e.stopPropagation();
    const r = btn.getBoundingClientRect();
    menu.style.top = `${r.bottom + 6}px`; menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  on(document, 'click', (e) => { if (!menu.contains(e.target as Node)) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  return h('div', { class: 'menu-wrap' }, btn, menu);
}

/* ---------- appearance (colour + weight) ---------- */
function fillAppearance() {
  const m = sel();
  const color = m?.color ?? st.color;
  const width = m ? strokeOf(m) : st.width ?? 1.4;
  propColors.replaceChildren(...COLORS.map((c) => {
    const b = h('button', { class: `sw${color === c ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(color === c), 'aria-label': `Colour ${c}`, style: `--c:${c}` });
    on(b, 'click', () => { st.color = c; const x = sel(); if (x) update(x.id, { color: c }); fillAppearance(); drawPanel(); drawDock(); });
    return b;
  }));
  propWidth.replaceChildren(...WIDTHS.map((wd) => {
    const onn = Math.abs(width - wd.v) < 0.3;
    const b = h('button', { class: `wt${onn ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(onn), 'aria-label': wd.label, 'data-tip': wd.label },
      s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' }, s('path', { d: 'M4 12h16', stroke: 'currentColor', 'stroke-width': Math.max(1, wd.v * 1.2), 'stroke-linecap': 'round' })));
    on(b, 'click', () => { st.width = wd.v; const x = sel(); if (x) update(x.id, { w: wd.v }); fillAppearance(); });
    return b;
  }));
  propStyle.replaceChildren(h('span', { class: 'plabel' }, 'Style'), ...styleToggles());
  const showCloud = st.tool in CLOUD_TOOLS || sel()?.kind === 'cloud';
  propCloud.hidden = !showCloud;
  propCloud.replaceChildren(h('span', { class: 'plabel' }, 'Arcs'), cloudControls()[1]!);
}

/* Fill + dashed toggles, for the tool being used or the selected markup. */
function styleToggles(): HTMLElement[] {
  const m = sel();
  const fillOn = m ? !!m.fill : st.fill, dashOn = m ? !!m.dash : st.dash;
  const canFill = m ? FILLABLE.includes(m.kind) : true;
  const tog = (ic: IconName, label: string, onn: boolean, dis: boolean, fn: () => void) =>
    on(h('button', { class: `tg${onn ? ' on' : ''}`, type: 'button', 'aria-pressed': String(onn), 'aria-label': label, 'data-tip': label, disabled: dis }, icon(ic, 17)), 'click', fn);
  return [
    tog('fill', 'Tint fill', fillOn, !canFill, () => { const x = sel(); if (x) update(x.id, { fill: !x.fill || undefined }); else st.fill = !st.fill; fillAppearance(); drawPanel(); }),
    tog('dash', 'Dashed line', dashOn, false, () => { const x = sel(); if (x) update(x.id, { dash: !x.dash || undefined }); else st.dash = !st.dash; fillAppearance(); drawPanel(); }),
  ];
}

/* Cloud outline (box, oval, free) and bump size. */
function cloudControls(): HTMLElement[] {
  const m = sel()?.kind === 'cloud' ? sel()! : null;
  const shape: CloudShape = m ? m.cloud ?? 'rect' : st.cloudShape;
  const arc = m ? m.arc ?? 9 : st.arc;
  const shapes: [CloudShape, string, string][] = [['rect', 'Box', 'Box cloud: drag a rectangle'], ['ellipse', 'Oval', 'Oval cloud: drag an ellipse'], ['poly', 'Free', 'Free cloud: click round any shape']];
  const segShape = h('div', { class: 'seg mini', role: 'radiogroup', 'aria-label': 'Cloud shape' }, ...shapes.map(([v, label, tip]) => {
    const onn = shape === v;
    const dis = !!m && (v === 'poly') !== (shape === 'poly');
    return on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(onn), class: `seg-b${onn ? ' on' : ''}`, 'data-tip': tip, disabled: dis }, cloudGlyph(v), label), 'click', () => {
      if (m) update(m.id, { cloud: v }); else { st.cloudShape = v; cancelMulti(); showHint(); }
      fillAppearance(); drawPanel();
    });
  }));
  const segArc = h('div', { class: 'seg mini', role: 'radiogroup', 'aria-label': 'Arc size' }, ...ARCS.map((a) => {
    const onn = Math.abs(arc - a.v) < 0.5;
    return on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(onn), class: `seg-b${onn ? ' on' : ''}`, 'data-tip': `${a.label} arcs` }, a.label[0]!), 'click', () => {
      if (m) update(m.id, { arc: a.v }); else st.arc = a.v;
      fillAppearance(); drawPanel();
    });
  }));
  return [segShape, segArc];
}
function cloudGlyph(v: CloudShape): SVGSVGElement {
  const b = { x: 3, y: 5, w: 18, h: 14 };
  const d = v === 'rect' ? toSvgD(shapePath({ ...GLYPH, kind: 'cloud', cloud: 'rect', arc: 2.6, pts: [[b.x, b.y], [b.x + b.w, b.y + b.h]] }))
    : v === 'ellipse' ? toSvgD(shapePath({ ...GLYPH, kind: 'cloud', cloud: 'ellipse', arc: 2.6, pts: [[b.x, b.y], [b.x + b.w, b.y + b.h]] }))
      : toSvgD(shapePath({ ...GLYPH, kind: 'cloud', cloud: 'poly', arc: 2.6, pts: [[4, 9], [13, 4], [21, 11], [16, 20], [6, 18]] }));
  return s('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true' }, s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4 }));
}
const GLYPH: Markup = { id: 'g', n: 0, kind: 'cloud', page: 1, pts: [], note: '', color: '', status: 'open', author: '', date: '', source: 'manual', rev: '' };

/* ---------- scale ---------- */
let scaleSel: HTMLSelectElement | null = null;
const pageScale = () => st.project?.scales[String(st.page)];
function scaleControl(): HTMLElement {
  scaleSel = h('select', { class: 'scale-sel', 'aria-label': 'Drawing scale for this sheet' });
  fillScale();
  on(scaleSel, 'change', () => {
    const v = scaleSel!.value;
    if (v === 'cal') { setTool('calibrate'); fillScale(); return; }
    setScale(v === '' ? undefined : scaleFromRatio(Number(v)));
  });
  return h('span', { class: 'scale' }, scaleSel, icon('chevron', 14));
}
function fillScale() {
  if (!scaleSel) return;
  const cur = pageScale();
  const label = cur ? ratioLabel(cur) : '';
  const std = RATIOS.find((r) => `1:${r}` === label);
  scaleSel.replaceChildren(
    h('option', { value: '', selected: !cur }, 'Not set'),
    ...(cur && !std ? [h('option', { value: 'custom', selected: true, disabled: true }, `${label} calibrated`)] : []),
    ...RATIOS.map((r) => h('option', { value: String(r), selected: std === r }, `1:${r}`)),
    h('option', { value: 'cal' }, 'Calibrate…'));
  scaleSel.classList.toggle('unset', !cur);
}
function setScale(v: number | undefined, allSheets = false) {
  const p = st.project; if (!p) return;
  const keys = allSheets ? p.pages.map((_, i) => String(i + 1)) : [String(st.page)];
  for (const k of keys) { if (v) p.scales[k] = v; else delete p.scales[k]; }
  persist(); fillScale(); drawAll(); showHint(); updateStatus();
  if (v) toast(`Scale set to ${ratioLabel(v)}${allSheets && p.pages.length > 1 ? ' on all sheets' : ''}.`);
}
function calibrateDialog(a: Pt, b: Pt) {
  const len = h('input', { class: 'in', type: 'number', min: '0', step: 'any', inputmode: 'decimal', id: 'cal-len', required: true, placeholder: 'e.g. 6000' });
  const unit = h('select', { class: 'in', 'aria-label': 'Unit' }, h('option', { value: '1' }, 'mm'), h('option', { value: '1000' }, 'm'));
  const all = h('input', { type: 'checkbox', checked: true });
  const err = h('p', { class: 'err', hidden: true });
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'cal-t' },
    h('div', { class: 'dlg-ico' }, icon('calibrate', 22)),
    h('h2', { id: 'cal-t' }, 'How long is that line on site?'),
    h('p', { class: 'muted' }, 'Use a dimension written on the drawing, like the distance between two grid lines.'),
    h('div', { class: 'cal-row' }, len, unit),
    st.project!.pages.length > 1 ? h('label', { class: 'check' }, all, ' Use this scale on all sheets') : null,
    err,
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Set scale'), 'click', () => {
        try {
          const v = calibrate(a, b, Number(len.value) * Number(unit.value));
          dlg.close(); setScale(v, all.checked); setTool('select');
        } catch (e) { err.textContent = (e as Error).message; err.hidden = false; }
      })));
  on(dlg, 'close', () => { dlg.remove(); drawMarkups(); });
  on(len, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') (dlg.querySelector('.btn.primary') as HTMLButtonElement).click(); });
  document.body.append(dlg); dlg.showModal(); len.focus();
}

/* ---------- hint + status ---------- */
function showHint() {
  if (!hintEl) return;
  const needScale = (st.tool === 'length' || st.tool === 'area') && !pageScale();
  const kids: Node[] = [];
  if (needScale) kids.push(h('span', { class: 'hint-warn' }, 'Scale not set.'), h('span', {}, 'Choose it in the Scale menu or use Calibrate, then measure.'));
  if (multi) {
    kids.push(h('span', {}, multi.kind === 'count' ? `${multi.pts.length} counted` : `${multi.pts.length} point${multi.pts.length === 1 ? '' : 's'}`));
    kids.push(on(h('button', { class: 'btn primary xs', type: 'button' }, 'Finish'), 'click', finishMulti));
    kids.push(on(h('button', { class: 'btn ghost xs', type: 'button' }, 'Cancel'), 'click', () => { cancelMulti(); showHint(); }));
  }
  hintEl.replaceChildren(...kids);
  hintEl.hidden = kids.length === 0;
  hintEl.classList.toggle('warn', needScale);
  if (statusTool) statusTool.replaceChildren(icon(toolDef(st.tool).icon, 15), h('b', {}, toolDef(st.tool).label), h('span', {}, HINTS[st.tool]));
}
function updateStatus() {
  if (!statusScale) return;
  const sc = pageScale();
  statusScale.textContent = sc ? `Scale ${ratioLabel(sc)}` : 'Scale not set';
  statusScale.classList.toggle('warn', !sc);
  statusZoom.textContent = `${Math.round(st.zoom * 100)}%`;
  if (pageLabel) pageLabel.textContent = `${st.page} / ${st.project!.pages.length}`;
}
function fmtCoord(v: number): string {
  const sc = pageScale();
  return sc ? `${((v * sc) / 1000).toFixed(2)} m` : `${Math.round(v)} pt`;
}

/* ---------- click-by-click drawing (area, count) ---------- */
let multi: Markup | null = null;
let hover: Pt | null = null;
function cancelMulti() { if (multi) { multi = null; hover = null; if (overlay) drawMarkups(); hideReadout(); } }
function finishMulti() {
  const p = st.project, m = multi;
  if (!p || !m) return;
  multi = null; hover = null; hideReadout();
  const pts = simplify(m.pts, 2 / st.zoom);
  const need = m.kind === 'count' ? 1 : m.kind === 'polyline' ? 2 : 3;
  if (pts.length < need) {
    drawMarkups(); showHint();
    toast(m.kind === 'count' ? 'Nothing counted.' : m.kind === 'polyline' ? 'A polyline needs at least two points.' : 'This shape needs at least three corners.', 'bad');
    return;
  }
  const done = { ...m, pts };
  commit([...p.markups, done]);
  st.selected = done.id; drawAll(); showHint();
}

/* ---------- copy / paste ---------- */
function pasteCopy(src: Markup, offset = 14) {
  const p = st.project; if (!p) return;
  const m: Markup = { ...src, id: newId(), n: nextNumber(p.markups), page: st.page, date: today(), source: 'manual', rev: p.rev, author: st.author || src.author, pts: move(src, offset, offset).pts };
  commit([...p.markups, m]);
  st.selected = m.id; drawAll();
}

/* ---------- page / zoom ---------- */
function pageSize() { const p = st.project!; return p.pages[st.page - 1] ?? { w: 595, h: 842 }; }
function fitWidth() {
  if (!viewer) return;
  const { w, h: hh } = pageSize();
  const byW = (viewer.clientWidth - 48) / w, byH = (viewer.clientHeight - 48) / hh;
  st.zoom = Math.max(0.1, window.innerWidth < 900 ? byW : Math.min(byW, Math.max(byH, byW * 0.6)));
  void drawPage();
}
function zoomBy(f: number) {
  const r = viewer.getBoundingClientRect();
  zoomAt(f, r.left + r.width / 2, r.top + r.height / 2);
}
function zoomAt(f: number, cx: number, cy: number) {
  const before = st.zoom;
  st.zoom = Math.min(8, Math.max(0.1, st.zoom * f));
  st.fit = false;
  const sr = sheet.getBoundingClientRect();
  const px = (cx - sr.left) / before, py = (cy - sr.top) / before;
  const vr = viewer.getBoundingClientRect();
  void drawPage().then(() => {
    const nr = sheet.getBoundingClientRect();
    viewer.scrollLeft += nr.left + px * st.zoom - cx;
    viewer.scrollTop += nr.top + py * st.zoom - cy;
    void vr;
  });
}
function goPage(n: number) {
  const p = st.project!; if (n < 1 || n > p.pages.length) return;
  cancelMulti();
  st.page = n; st.selected = null;
  if (st.fit) fitWidth(); else void drawPage();
  drawPanel(); drawDock(); markThumb();
}
/** Resize the sheet to the current zoom (the canvas is stretched until it is drawn again). */
function sizeSheet() {
  const { w, h: hh } = pageSize();
  sheet.style.width = `${w * st.zoom}px`; sheet.style.height = `${hh * st.zoom}px`;
  canvas.style.width = `${w * st.zoom}px`; canvas.style.height = `${hh * st.zoom}px`;
  overlay.setAttribute('viewBox', `0 0 ${w} ${hh}`);
  overlay.setAttribute('width', String(w * st.zoom)); overlay.setAttribute('height', String(hh * st.zoom));
  if (zoomLabel) zoomLabel.textContent = `${Math.round(st.zoom * 100)}%`;
  if (zoomFloatLabel) zoomFloatLabel.textContent = `${Math.round(st.zoom * 100)}%`;
}
let drawSeq = 0;
async function drawPage() {
  const pdf = st.pdf; if (!pdf || !sheet) return;
  const seq = ++drawSeq;
  sizeSheet();
  fillScale(); showHint(); updateStatus();
  drawMarkups();
  const page = await pdf.getPage(st.page);
  if (seq !== drawSeq) return;
  try { await renderPage(page, canvas, st.zoom); } catch (e) { console.error(e); }
}
let resizeT = 0;
on(window, 'resize', () => { clearTimeout(resizeT); resizeT = window.setTimeout(() => { if (st.project && st.fit) fitWidth(); }, 150); });

/* ---------- sheet thumbnails ---------- */
async function drawThumbs() {
  const el = thumbsEl, pdf = st.pdf; if (!el || !pdf) return;
  const list = h('ol', { class: 'thumb-list' });
  el.append(list);
  const n = Math.min(pdf.numPages, 200);
  for (let i = 1; i <= n; i++) {
    const c = h('canvas', { class: 'thumb-c' });
    const b = on(h('button', { class: `thumb${i === st.page ? ' on' : ''}`, type: 'button', 'data-page': i, 'aria-label': `Sheet ${i}` }, c, h('span', {}, String(i))), 'click', () => goPage(i));
    list.append(h('li', {}, b));
  }
  for (let i = 1; i <= n; i++) {
    if (st.pdf !== pdf) return;
    const c = list.querySelectorAll('canvas')[i - 1] as HTMLCanvasElement;
    try {
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const sc = 160 / vp.width;
      const v2 = page.getViewport({ scale: sc });
      c.width = Math.round(v2.width); c.height = Math.round(v2.height);
      await page.render({ canvas: c, viewport: v2 }).promise;
    } catch { /* thumbnail is optional */ }
  }
}
function markThumb() {
  thumbsEl?.querySelectorAll<HTMLButtonElement>('.thumb').forEach((b) => b.classList.toggle('on', Number(b.dataset.page) === st.page));
}

/* ---------- markup rendering ---------- */
const sel = () => st.project?.markups.find((m) => m.id === st.selected) ?? null;
const scaleOf = (m: Markup) => st.project?.scales[String(m.page)];

function markupNode(m: Markup, draft = false): SVGGElement {
  const g = s('g', { class: `mk${m.id === st.selected ? ' sel' : ''}${m.status === 'void' ? ' void' : ''}${draft ? ' draft' : ''}`, 'data-id': m.id });
  const w = strokeOf(m);
  if (m.kind === 'stamp') {
    const b = stampBox(m);
    g.append(s('path', { d: toSvgD(shapePath(m)), fill: 'rgba(255,255,255,.88)', stroke: m.color, 'stroke-width': w }));
    let y = b.y + 5;
    for (const l of stampLines(m)) {
      y += l.size * 1.1;
      g.append(s('text', { x: b.x + b.w / 2, y, 'text-anchor': 'middle', fill: m.color, 'font-size': l.size, 'font-weight': l.size > 10 ? 700 : 400, 'font-family': 'Helvetica, Arial, sans-serif' }, l.text || ' '));
      y += l.size * 0.2;
    }
  } else if (m.kind === 'text') {
    const a = m.pts[0]!;
    const t = s('text', { x: a[0], y: a[1], fill: m.color, 'font-size': TEXT_SIZE, 'font-family': 'Helvetica, Arial, sans-serif' });
    (m.text ?? '').split('\n').forEach((line, i) => t.append(s('tspan', { x: a[0], dy: i === 0 ? 0 : TEXT_SIZE * 1.25 }, line || ' ')));
    g.append(t);
  } else if (m.kind === 'highlight') {
    const d = toSvgD(shapePath(m));
    g.append(s('path', { d, fill: m.color, 'fill-opacity': 0.32, stroke: 'none', style: 'mix-blend-mode: multiply' }));
  } else {
    const closed = m.kind === 'area' || m.kind === 'cloud' || m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'polygon';
    const tinted = m.kind === 'area' || m.kind === 'count' || (m.fill && FILLABLE.includes(m.kind));
    const d = toSvgD(shapePath(m));
    const attrs: Record<string, string | number> = { d, fill: m.kind === 'callout' ? '#fff' : tinted ? m.color : 'none', 'fill-opacity': m.kind === 'callout' ? 0.92 : m.kind === 'count' ? 0.35 : 0.14,
      stroke: m.color, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
    if (m.dash) attrs['stroke-dasharray'] = `${w * 4} ${w * 2.6}`;
    g.append(s('path', attrs));
    const nb = noteBox(m);
    if (nb) {
      const b = nb;
      if (m.kind === 'cloud') g.append(s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: '#fff', 'fill-opacity': 0.92, stroke: m.color, 'stroke-width': w }));
      const t = s('text', { x: b.x + 6, y: b.y + 4 + TEXT_SIZE * 0.85, fill: m.color, 'font-size': TEXT_SIZE, 'font-family': 'Helvetica, Arial, sans-serif' });
      (m.text ?? '').split('\n').forEach((line, i) => t.append(s('tspan', { x: b.x + 6, dy: i === 0 ? 0 : TEXT_SIZE * 1.25 }, line || ' ')));
      g.append(t);
    }
    g.append(s('path', { d, class: 'pick', fill: closed || m.kind === 'callout' ? 'transparent' : 'none', stroke: 'transparent', 'stroke-width': 10 }));
  }
  const q = MEASURE_KINDS.includes(m.kind) && (m.kind !== 'area' || m.pts.length > 2) && !draft ? quantity(m, scaleOf(m)) : null;
  if (q) {
    const [x, y] = labelAnchor(m);
    g.append(s('text', { x, y, class: `qty${Number.isNaN(q.value) ? ' none' : ''}`, fill: m.color, 'text-anchor': m.kind === 'count' ? 'start' : 'middle', 'font-size': 9 }, q.text));
  }
  if (!draft) {
    const [cx, cy] = tagCenter(m);
    g.append(s('circle', { cx, cy, r: TAG_R, fill: m.color, class: 'tag' }),
      s('text', { x: cx, y: cy + 3, 'text-anchor': 'middle', class: 'tagn', 'font-size': String(m.n).length > 2 ? 6.5 : 8 }, String(m.n)));
  }
  if (m.id === st.selected && !draft) {
    const b = markupBox(m);
    g.append(s('rect', { x: b.x - 5, y: b.y - 5, width: b.w + 10, height: b.h + 10, class: 'selbox', 'vector-effect': 'non-scaling-stroke' }));
    const r = 4.5 / Math.max(st.zoom, 0.3);
    handles(m).forEach(([x, y]) => g.append(s('circle', { cx: x, cy: y, r, class: 'handle', 'vector-effect': 'non-scaling-stroke' })));
  }
  return g;
}

function drawMarkups(draft?: Markup) {
  if (!overlay || !st.project) return;
  if (!draft && multi) draft = hover && multi.kind !== 'count' ? { ...multi, pts: [...multi.pts, hover] } : multi;
  const ms = st.project.markups.filter((m) => m.page === st.page);
  overlay.replaceChildren(...ms.map((m) => markupNode(m)), ...(draft ? [markupNode(draft, true)] : []));
}
function drawAll() { drawMarkups(); drawPanel(); drawDock(); fillAppearance(); }

/* ---------- live readout next to the cursor ---------- */
function liveText(m: Markup): string {
  if (m.pts.length < 2 && m.kind !== 'count') return '';
  const sc = scaleOf(m);
  const L = (v: number) => (sc ? formatLength(v * sc) : `${Math.round(v)} pt`);
  if (m.kind === 'length' || st.tool === 'calibrate' || m.kind === 'line' || m.kind === 'arrow') return L(pathLength(m.pts));
  if (m.kind === 'polyline') return L(pathLength(m.pts));
  if (m.kind === 'area' || m.kind === 'polygon' || (m.kind === 'cloud' && m.cloud === 'poly')) {
    if (m.pts.length < 3) return `${m.pts.length - 1 > 0 ? L(pathLength(m.pts)) : ''}`;
    return sc ? `${formatArea(polygonArea(m.pts) * sc * sc)}` : `${Math.round(polygonArea(m.pts))} pt²`;
  }
  if (m.kind === 'count') return `${m.pts.length} nr`;
  if (m.kind === 'cloud' || m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'highlight') { const b = boxFrom(m.pts[0]!, m.pts[1]!); return `${L(b.w)} × ${L(b.h)}`; }
  return '';
}
function showReadout(m: Markup, e: PointerEvent) {
  const text = liveText(m);
  if (!text) { hideReadout(); return; }
  const r = (readout.parentElement as HTMLElement).getBoundingClientRect();
  readout.textContent = text;
  readout.style.left = `${e.clientX - r.left + 16}px`;
  readout.style.top = `${e.clientY - r.top + 16}px`;
  readout.hidden = false;
}
function hideReadout() { if (readout) readout.hidden = true; }

/* ---------- drawing interaction ---------- */
function toPage(e: { clientX: number; clientY: number }): Pt {
  const r = overlay.getBoundingClientRect();
  const { w, h: hh } = pageSize();
  return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * hh];
}

let spaceDown = false;
function bindPan() {
  let pan: { x: number; y: number; sl: number; st: number } | null = null;
  on(viewer, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (!(e.button === 1 || st.tool === 'pan' || spaceDown)) return;
    e.preventDefault(); e.stopPropagation();
    pan = { x: e.clientX, y: e.clientY, sl: viewer.scrollLeft, st: viewer.scrollTop };
    viewer.setPointerCapture(e.pointerId); viewer.classList.add('grabbing');
  }, { capture: true });
  on(viewer, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (!pan) return;
    viewer.scrollLeft = pan.sl - (e.clientX - pan.x);
    viewer.scrollTop = pan.st - (e.clientY - pan.y);
  });
  const stop = () => { pan = null; viewer.classList.remove('grabbing'); };
  on(viewer, 'pointerup', stop); on(viewer, 'pointercancel', stop);
}

function bindDrawing() {
  let draft: Markup | null = null;
  let dragging: { id: string; from: Pt; orig: Markup; moved: boolean; handle: number } | null = null;
  const tol = () => 6 / st.zoom + 2;
  abortDraft = () => {
    if (dragging) { const d = dragging, proj = st.project; if (proj && d.moved) proj.markups = proj.markups.map((m) => (m.id === d.id ? d.orig : m)); dragging = null; }
    draft = null; drawMarkups();
  };

  on(overlay, 'dblclick', (e) => { if (multi) { e.preventDefault(); finishMulti(); } });
  on(overlay, 'pointerleave', () => { statusXY.textContent = '–'; if (!draft && !multi) hideReadout(); });

  on(overlay, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (e.button !== 0 || st.tool === 'pan' || spaceDown || pinching) return;
    const p = toPage(e);
    const proj = st.project!;
    if (st.tool === 'select') {
      const cur = sel();
      if (cur && cur.page === st.page) {
        const i = handles(cur).findIndex(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= tol() + 2);
        if (i >= 0) { dragging = { id: cur.id, from: p, orig: cur, moved: false, handle: i }; overlay.setPointerCapture(e.pointerId); return; }
      }
      const target = [...proj.markups].reverse().find((m) => m.page === st.page && hit(m, p, tol()));
      st.selected = target?.id ?? null;
      if (target) { dragging = { id: target.id, from: p, orig: target, moved: false, handle: -1 }; overlay.setPointerCapture(e.pointerId); }
      drawAll();
      return;
    }
    e.preventDefault();
    const kind: Kind = toolKind(st.tool);
    const shape: CloudShape = CLOUD_TOOLS[st.tool] ?? 'rect';
    const base: Markup = {
      id: newId(), n: nextNumber(proj.markups), kind, page: st.page, pts: [p, p], note: '', color: st.color, w: st.width,
      status: 'open', author: st.author, date: today(), source: 'manual', rev: proj.rev,
      ...(kind === 'cloud' ? { cloud: shape, arc: st.arc, ...(st.tool === 'cloud-plus' ? { label: true, text: 'Note' } : {}) } : {}),
      ...(FILLABLE.includes(kind) && st.fill ? { fill: true } : {}),
      ...(st.dash && kind !== 'highlight' && kind !== 'text' && kind !== 'stamp' ? { dash: true } : {}),
    };
    if (isMulti(kind, shape)) {
      if (!multi) multi = { ...base, pts: [p] };
      else {
        const first = multi.pts[0]!;
        if ((multi.kind === 'area' || multi.kind === 'polygon' || multi.kind === 'cloud') && multi.pts.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) <= tol() + 3) { finishMulti(); return; }
        multi = { ...multi, pts: [...multi.pts, e.shiftKey && multi.kind !== 'count' ? snapAngle(multi.pts[multi.pts.length - 1]!, p) : p] };
      }
      showHint(); drawMarkups(); showReadout(multi, e);
      return;
    }
    overlay.setPointerCapture(e.pointerId);
    if (kind === 'callout') { draft = { ...base, text: 'Note' }; drawMarkups(draft); return; }
    if (kind === 'text' || kind === 'stamp') {
      draft = null;
      const by = st.author ? ` · ${st.author}` : '';
      const m: Markup = { ...base, pts: [p], text: kind === 'text' ? 'Text' : `${STAMPS[0]}\n${today()}${by}` };
      commit([...proj.markups, m]);
      st.selected = m.id; drawAll(); focusField('text');
      return;
    }
    draft = kind === 'pen' ? { ...base, pts: [p] } : base;
    drawMarkups(draft);
  });

  on(overlay, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (pinching) return;
    const p = toPage(e);
    statusXY.textContent = `X ${fmtCoord(p[0])}   Y ${fmtCoord(p[1])}`;
    if (multi) { hover = e.shiftKey && multi.kind !== 'count' && multi.pts.length ? snapAngle(multi.pts[multi.pts.length - 1]!, p) : p; drawMarkups(); showReadout(multi.kind !== 'count' ? { ...multi, pts: [...multi.pts, p] } : multi, e); return; }
    if (dragging) {
      const dx = p[0] - dragging.from[0], dy = p[1] - dragging.from[1];
      if (!dragging.moved && Math.hypot(dx, dy) < 2 / st.zoom) return;
      dragging.moved = true;
      const d = dragging, o = d.orig, proj = st.project!;
      const next = d.handle >= 0 ? setPoint(o, d.handle, [o.pts[d.handle]![0] + dx, o.pts[d.handle]![1] + dy]) : move(o, dx, dy);
      proj.markups = proj.markups.map((m) => (m.id === d.id ? next : m));
      drawMarkups();
      if (d.handle >= 0) { refreshDetailQty(); showReadout(next, e); }
      return;
    }
    if (!draft) return;
    const straight = e.shiftKey && (draft.kind === 'line' || draft.kind === 'arrow' || draft.kind === 'length' || draft.kind === 'callout' || st.tool === 'calibrate');
    draft = draft.kind === 'pen' ? { ...draft, pts: [...draft.pts, p] } : { ...draft, pts: [draft.pts[0]!, straight ? snapAngle(draft.pts[0]!, p) : p] };
    drawMarkups(draft);
    showReadout(draft, e);
  });

  const end = () => {
    const proj = st.project; if (!proj || pinching) return;
    if (!multi) hideReadout();
    if (dragging) {
      if (dragging.moved) {
        const now = proj.markups, d = dragging;
        proj.markups = now.map((m) => (m.id === d.id ? d.orig : m));
        commit(now);
      }
      dragging = null; drawAll();
      return;
    }
    if (!draft) return;
    let m = draft; draft = null;
    if (st.tool === 'calibrate') {
      const [a, b] = [m.pts[0]!, m.pts[1]!];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 10 / st.zoom) { drawMarkups(); toast('Drag along a longer dimension to calibrate.', 'bad'); return; }
      drawMarkups(m);
      calibrateDialog(a, b);
      return;
    }
    if (m.kind === 'pen') m = { ...m, pts: simplify(m.pts, 1.2 / st.zoom) };
    const b = m.kind === 'pen' ? markupBox(m) : boxFrom(m.pts[0]!, m.pts[1]!);
    const tooSmall = m.kind === 'pen' ? m.pts.length < 2 : Math.max(b.w, b.h) < 6 / st.zoom;
    if (m.kind === 'callout') {
      if (tooSmall) { const [x, y] = m.pts[0]!; const d = 40 / Math.max(st.zoom, 0.5); m = { ...m, pts: [[x, y], [x + d, y - d]] }; }
      commit([...proj.markups, m]);
      st.selected = m.id; drawAll(); focusField('text');
      return;
    }
    if (tooSmall) {
      if (m.kind === 'pen' || m.kind === 'length') { drawMarkups(); return; }
      const [x, y] = m.pts[0]!; const d = 40 / Math.max(st.zoom, 0.5);
      m = { ...m, pts: m.kind === 'line' || m.kind === 'arrow' ? [[x - d, y + d], [x, y]] : [[x - d, y - d / 2], [x + d, y + d / 2]] };
    }
    if (m.label && m.pts.length === 2) { const c = boxFrom(m.pts[0]!, m.pts[1]!); m = { ...m, pts: [...m.pts, [c.x + c.w + 18, c.y - 34]] }; }
    commit([...proj.markups, m]);
    st.selected = m.id; drawAll();
    if (m.label) focusField('text'); else if (!MEASURE_KINDS.includes(m.kind)) focusField('note');
  };
  on(overlay, 'pointerup', end);
  on(overlay, 'pointercancel', () => { draft = null; dragging = null; hideReadout(); drawAll(); });
}

/* ---------- editing helpers ---------- */
function update(id: string, patch: Partial<Markup>, record = true) {
  const p = st.project; if (!p) return;
  const next = p.markups.map((m) => (m.id === id ? { ...m, ...patch } : m));
  if (record) commit(next); else { p.markups = next; persist(); }
  drawMarkups();
}
function remove(id: string) {
  const p = st.project; if (!p) return;
  commit(p.markups.filter((m) => m.id !== id));
  if (st.selected === id) st.selected = null;
  drawAll();
}
function focusField(which: 'note' | 'text') {
  if (phone()) setSheet('panel');
  requestAnimationFrame(() => { const el = panel.querySelector<HTMLTextAreaElement>(`[data-field="${which}"]`); el?.focus(); el?.select(); });
}
function selectMarkup(m: Markup) {
  st.selected = m.id;
  if (phone() && st.sheet === 'dock') setSheet('none');
  if (m.page !== st.page) { st.page = m.page; markThumb(); if (st.fit) fitWidth(); else void drawPage(); }
  drawAll(); scrollTo(m);
}
function scrollTo(m: Markup) {
  const b = markupBox(m);
  const sr = sheet.getBoundingClientRect(), vr = viewer.getBoundingClientRect();
  const cx = sr.left - vr.left + viewer.scrollLeft + (b.x + b.w / 2) * st.zoom;
  const cy = sr.top - vr.top + viewer.scrollTop + (b.y + b.h / 2) * st.zoom;
  viewer.scrollTo({ left: cx - viewer.clientWidth / 2, top: cy - viewer.clientHeight / 2, behavior: 'smooth' });
}

/* ---------- properties panel ---------- */
function myStamps(): string[] {
  try { const v = JSON.parse(store.get('pm_stamps') ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 12) : []; } catch { return []; }
}
function groupNames(): string[] {
  const seen = new Set<string>();
  for (const m of st.project?.markups ?? []) if (m.group?.trim()) seen.add(m.group.trim());
  return [...seen];
}
function qtyText(m: Markup): { main: string; sub: string; missing: boolean } {
  const q = quantity(m, scaleOf(m));
  if (!q) return { main: '', sub: '', missing: false };
  if (Number.isNaN(q.value)) return { main: 'Scale not set', sub: 'Set the scale for this sheet, or calibrate.', missing: true };
  const d = derived(m, scaleOf(m));
  if (d) return { main: d.text, sub: `${q.text} × ${formatLength(m.depth!)} ${m.kind === 'length' ? 'high' : 'deep'}`, missing: false };
  return { main: q.text, sub: q.extra ?? (m.kind === 'count' ? 'items counted' : `at ${ratioLabel(scaleOf(m)!)}`), missing: false };
}
function refreshDetailQty() {
  const m = sel(); if (!m || !panel) return;
  const t = qtyText(m);
  const a = panel.querySelector('.qty-main'), b = panel.querySelector('.qty-sub');
  if (a) a.textContent = t.main;
  if (b) b.textContent = t.sub;
}
function refreshRow(id: string) {
  const m = st.project?.markups.find((x) => x.id === id); if (!m) return;
  const cell = dockEl?.querySelector<HTMLElement>(`tr[data-id="${id}"] .c-note`);
  if (cell) { cell.textContent = describe(m) || 'No description yet'; cell.classList.toggle('empty', !m.note.trim()); }
}

function section(title: string, ...kids: (Node | null)[]): HTMLElement {
  return h('section', { class: 'psec' }, h('h3', {}, title), ...kids.filter((k): k is Node => !!k));
}

function drawPanel() {
  if (!panel || !st.project) return;
  const m = sel();
  panel.replaceChildren(sheetTop(m ? `${KIND_LABEL[m.kind]} ${m.n}` : 'Drawing details', 'panel'), m ? markupPanel(m) : documentPanel());
}

function markupPanel(m: Markup): HTMLElement {
  const area = (field: 'note' | 'text', label: string, value: string, ph: string) => {
    let before = value;
    const t = h('textarea', { class: 'in', rows: field === 'note' ? 4 : 2, 'data-field': field, placeholder: ph, id: `f-${field}` });
    t.value = value;
    on(t, 'focus', () => { before = t.value; });
    on(t, 'input', () => { update(m.id, { [field]: t.value } as Partial<Markup>, false); refreshRow(m.id); });
    on(t, 'change', () => {
      const p = st.project!; const now = p.markups;
      p.markups = now.map((x) => (x.id === m.id ? { ...x, [field]: before } : x));
      commit(now);
    });
    return h('div', { class: 'fld' }, h('label', { for: `f-${field}` }, label), t);
  };
  const statusSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Status' },
    ...STATUSES.map((x) => on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(m.status === x), class: `seg-b s-${x}${m.status === x ? ' on' : ''}` }, STATUS_LABEL[x]), 'click', () => { update(m.id, { status: x }); drawPanel(); drawDock(); })));
  const by = h('input', { class: 'in', id: 'f-by', value: m.author, placeholder: 'Your name' });
  on(by, 'change', () => { update(m.id, { author: by.value }); st.author = by.value; store.set('ink_author', by.value); drawDock(); });

  let stamp: HTMLElement | null = null;
  if (m.kind === 'stamp') {
    const first = (m.text ?? '').split('\n')[0] ?? '';
    const pick = (x: string) => { const rest = (m.text ?? '').split('\n').slice(1); update(m.id, { text: [x, ...rest].join('\n') }); drawPanel(); drawDock(); };
    const mine = myStamps();
    const add = h('input', { class: 'in', placeholder: 'Your own stamp, e.g. CHECKED BY QA', maxlength: 40, 'aria-label': 'New stamp wording' });
    const save = () => {
      const v = add.value.trim().toUpperCase(); if (!v) return;
      store.set('pm_stamps', JSON.stringify([v, ...mine.filter((x) => x !== v)].slice(0, 12)));
      pick(v);
    };
    on(add, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); save(); } });
    stamp = h('div', { class: 'stamp-wrap' },
      h('div', { class: 'stamp-grid' }, ...[...STAMPS, ...mine].map((x) => on(h('button', { type: 'button', class: `stamp-b${x === first ? ' on' : ''}${mine.includes(x) ? ' mine' : ''}`, style: `--c:${m.color}` }, x), 'click', () => pick(x)))),
      h('div', { class: 'stamp-add' }, add, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('plus', 15), 'Save'), 'click', save)),
      mine.length ? on(h('button', { class: 'linkish', type: 'button' }, 'Clear my stamps'), 'click', () => { store.set('pm_stamps', '[]'); drawPanel(); }) : null);
  }
  let qty: HTMLElement | null = null;
  if (MEASURE_KINDS.includes(m.kind)) {
    const t = qtyText(m);
    qty = h('div', { class: `qty-block${t.missing ? ' missing' : ''}` },
      h('span', { class: 'qty-k' }, KIND_LABEL[m.kind]),
      h('b', { class: 'qty-main' }, t.main), h('span', { class: 'qty-sub' }, t.sub),
      t.missing ? on(h('button', { class: 'btn ghost xs', type: 'button' }, 'Calibrate'), 'click', () => setTool('calibrate')) : null);
  }
  let take: HTMLElement | null = null;
  if (MEASURE_KINDS.includes(m.kind)) {
    const list = h('datalist', { id: 'pm-groups' }, ...groupNames().map((g) => h('option', { value: g })));
    const grp = h('input', { class: 'in', id: 'f-grp', list: 'pm-groups', value: m.group ?? '', placeholder: 'e.g. Blockwork, Floor tiles', maxlength: 60 });
    on(grp, 'change', () => { update(m.id, { group: grp.value.trim() || undefined }); drawPanel(); drawDock(); });
    const dl = depthLabel(m.kind);
    let dep: HTMLElement | null = null;
    if (dl) {
      const inp = h('input', { class: 'in', id: 'f-dep', type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: m.depth ? String(m.depth) : '', placeholder: m.kind === 'length' ? 'e.g. 3000 for a wall' : 'e.g. 150 for a slab' });
      on(inp, 'change', () => { const v = Number(inp.value); update(m.id, { depth: v > 0 ? v : undefined }); drawPanel(); drawDock(); });
      dep = h('div', { class: 'fld' }, h('label', { for: 'f-dep' }, `${dl} (mm)`), inp,
        h('small', { class: 'muted' }, m.kind === 'length' ? 'Length × height gives the wall area.' : 'Area × depth gives the volume, e.g. concrete.'));
    }
    take = section('Take-off', h('div', { class: 'fld' }, h('label', { for: 'f-grp' }, 'Group'), grp, list), dep);
  }
  const def = ALL_TOOLS.find((x) => x.t === m.kind);
  return h('div', { class: 'pwrap' },
    h('div', { class: 'phead' },
      h('span', { class: 'num big', style: `--c:${m.color}` }, String(m.n)),
      h('div', { class: 'phead-t' }, h('b', {}, `${KIND_LABEL[m.kind]} ${m.n}`), h('small', {}, `Sheet ${m.page}${m.rev ? ` · Rev ${m.rev}` : ''} · ${m.date}`)),
      def ? h('span', { class: 'phead-ico', style: `--c:${m.color}` }, icon(def.icon, 18)) : null,
    ),
    h('div', { class: 'pactions' },
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('copy', 15), 'Duplicate'), 'click', () => pasteCopy(m)),
      on(h('button', { class: 'btn ghost xs danger', type: 'button' }, icon('trash', 15), 'Delete'), 'click', () => remove(m.id)),
      h('span', { class: 'grow' }),
      iconBtn('close', 'Deselect  Esc', () => { st.selected = null; drawAll(); })),
    m.source === 'auto' ? h('p', { class: 'note-auto' }, 'Found by Compare. This area is different from the previous revision. Say what changed.') : null,
    qty,
    take,
    stamp ? section('Stamp', stamp) : null,
    m.kind === 'text' || m.kind === 'stamp' || m.kind === 'callout' || m.label ? area('text', m.kind === 'stamp' ? 'Wording on the sheet' : m.kind === 'callout' || m.label ? 'Note on the sheet' : 'Text on the sheet', m.text ?? '', 'What to write on the sheet') : null,
    m.kind === 'cloud' ? section('Cloud', h('div', { class: 'prow' }, ...cloudControls())) : null,
    !['text', 'stamp', 'highlight', 'count'].includes(m.kind) ? section('Style', h('div', { class: 'prow' }, ...styleToggles())) : null,
    area('note', 'Description of change', m.note, m.source === 'auto' ? 'What changed here between the revisions?' : 'e.g. Wall built 600 mm east of design'),
    h('div', { class: 'fld' }, h('label', {}, 'Status'), statusSeg),
    h('div', { class: 'fld' }, h('label', { for: 'f-by' }, 'Marked by'), by));
}

function documentPanel(): HTMLElement {
  const p = st.project!;
  const drawing = h('input', { class: 'in', id: 'f-dwg', value: p.drawing });
  on(drawing, 'change', () => { p.drawing = drawing.value.trim(); persist(); const b = document.querySelector('.docname b'); if (b) b.textContent = p.drawing || p.fileName; });
  const rev = h('input', { class: 'in', id: 'f-rev', value: p.rev });
  on(rev, 'change', () => { p.rev = rev.value.trim(); persist(); });
  const all = p.markups;
  const open = all.filter((m) => m.status === 'open').length;
  const done = all.filter((m) => m.status === 'incorporated').length;
  const todo = all.filter((m) => !m.note.trim() && m.status !== 'void').length;
  const t = totals(all);
  const groups = takeoff(all, scaleOf);
  const stat = (label: string, value: string, cls = '') => h('div', { class: `stat ${cls}` }, h('b', {}, value), h('span', {}, label));
  const kb = (k: string, d: string) => h('li', {}, h('kbd', {}, k), h('span', {}, d));
  return h('div', { class: 'pwrap' },
    section('Drawing',
      h('div', { class: 'fld' }, h('label', { for: 'f-dwg' }, 'Drawing number'), drawing),
      h('div', { class: 'row2' },
        h('div', { class: 'fld' }, h('label', { for: 'f-rev' }, 'Revision'), rev),
        h('div', { class: 'fld' }, h('label', {}, 'Sheets'), h('div', { class: 'ro' }, String(p.pages.length))))),
    section('Markups',
      h('div', { class: 'stats' }, stat('Total', String(all.length)), stat('Open', String(open), open ? 'warn' : ''), stat('Done', String(done), 'good')),
      todo ? h('p', { class: 'warnline' }, `${todo} markup${todo === 1 ? ' needs' : 's need'} a description before hand-over.`) : null),
    section('Quantities',
      h('div', { class: 'qtys' },
        h('div', {}, icon('length', 16), h('span', {}, 'Length'), h('b', {}, t.length)),
        h('div', {}, icon('area', 16), h('span', {}, 'Area'), h('b', {}, t.area)),
        t.volume ? h('div', {}, icon('area', 16), h('span', {}, 'Volume'), h('b', {}, t.volume)) : null,
        h('div', {}, icon('count', 16), h('span', {}, 'Count'), h('b', {}, t.count))),
      t.unscaled ? h('p', { class: 'small muted' }, `${t.unscaled} measurement${t.unscaled === 1 ? ' is' : 's are'} on a sheet without a scale.`) : null),
    groups.some((g) => g.group) ? section('Take-off by group',
      h('div', { class: 'groups' }, ...groups.map((g) => h('div', { class: 'grp' }, h('b', {}, g.group || 'Not grouped'), h('span', {}, `${g.items} item${g.items === 1 ? '' : 's'}`), h('em', {}, takeoffSummary(g))))),
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('download', 15), 'Take-off sheet for Excel'), 'click', exportTakeoff)) : null,
    section('Shortcuts',
      h('ul', { class: 'kbds' }, kb('C', 'Cloud'), kb('M', 'Length'), kb('G', 'Area'), kb('N', 'Count'), kb('S', 'Stamp'), kb('Space', 'Hold to pan'), kb('Ctrl D', 'Duplicate'), kb('Del', 'Delete'), kb('Shift', 'Straight line'), kb('Arrows', 'Nudge'))),
    h('p', { class: 'small muted pnote' }, 'Pick a markup on the sheet or in the list to edit it.'));
}

function totals(ms: readonly Markup[]): { length: string; area: string; volume: string; count: string; unscaled: number } {
  const r = takeoff(ms, scaleOf).reduce((a, x) => ({ length: a.length + x.length, area: a.area + x.area, volume: a.volume + x.volume, count: a.count + x.count, unscaled: a.unscaled + x.unscaled }),
    { length: 0, area: 0, volume: 0, count: 0, unscaled: 0 });
  return { length: formatLength(r.length), area: formatArea(r.area), volume: r.volume ? `${(r.volume / 1e9).toFixed(2)} m³` : '', count: `${r.count} nr`, unscaled: r.unscaled };
}

/* ---------- markups dock (table) ---------- */
function rowsFor(): Markup[] {
  const p = st.project!;
  const q = st.query.trim().toLowerCase();
  const val = (m: Markup): string | number => {
    switch (st.sort.key) {
      case 'n': return m.n; case 'kind': return KIND_LABEL[m.kind]; case 'page': return m.page;
      case 'note': return describe(m).toLowerCase(); case 'status': return STATUSES.indexOf(m.status);
      case 'author': return m.author.toLowerCase(); case 'date': return m.date;
      case 'qty': { const x = quantity(m, scaleOf(m)); return x && !Number.isNaN(x.value) ? x.value : -1; }
    }
  };
  return p.markups
    .filter((m) => st.filter === 'all' || (st.filter === 'open' ? m.status === 'open' : m.page === st.page))
    .filter((m) => !q || `${m.n} ${describe(m)} ${m.author} ${KIND_LABEL[m.kind]} ${m.text ?? ''} ${m.group ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : a.n - b.n) * st.sort.dir; });
}

let searchEl: HTMLInputElement | null = null;
function drawDock() {
  if (!dockEl || !st.project) return;
  const p = st.project;
  const rows = rowsFor();
  const focusSearch = document.activeElement === searchEl;
  searchEl = h('input', { class: 'in search', type: 'search', placeholder: 'Search markups', 'aria-label': 'Search markups', value: st.query });
  on(searchEl, 'input', () => { st.query = searchEl!.value; drawDock(); });
  const filters = h('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Show' },
    ...(['all', 'open', 'page'] as const).map((f) => on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(st.filter === f), class: `seg-b${st.filter === f ? ' on' : ''}` },
      f === 'all' ? `All ${p.markups.length}` : f === 'open' ? `Open ${p.markups.filter((m) => m.status === 'open').length}` : 'This sheet'), 'click', () => { st.filter = f; drawDock(); })));
  const th = (key: SortKey, label: string, cls = '') => {
    const active = st.sort.key === key;
    return h('th', { class: cls, 'aria-sort': active ? (st.sort.dir === 1 ? 'ascending' : 'descending') : 'none' },
      on(h('button', { type: 'button', class: `sort${active ? ' on' : ''}` }, label, active ? h('span', { class: 'dir', 'aria-hidden': 'true' }, st.sort.dir === 1 ? '▲' : '▼') : null), 'click', () => {
        st.sort = { key, dir: active ? (st.sort.dir === 1 ? -1 : 1) : 1 }; drawDock();
      }));
  };
  const body = h('tbody', {}, ...rows.map((m) => {
    const q = quantity(m, scaleOf(m));
    const def = ALL_TOOLS.find((x) => x.t === m.kind)!;
    const tr = h('tr', { 'data-id': m.id, class: `${m.id === st.selected ? 'on' : ''} st-${m.status}`, tabindex: 0 },
      h('td', { class: 'c-n' }, h('span', { class: 'num', style: `--c:${m.color}` }, String(m.n))),
      h('td', { class: 'c-kind' }, h('span', { class: 'kind' }, icon(def.icon, 15), KIND_LABEL[m.kind])),
      h('td', { class: 'c-page' }, String(m.page)),
      h('td', { class: `c-note${m.note.trim() ? '' : ' empty'}` }, describe(m) || 'No description yet'),
      h('td', { class: 'c-qty' }, q ? (derived(m, scaleOf(m))?.text ?? quantityPlain(q).replace(/ m2$/, ' m²')) : '', m.group ? h('small', { class: 'grp-tag' }, m.group) : null),
      h('td', { class: 'c-status' }, h('span', { class: `pill s-${m.status}` }, STATUS_LABEL[m.status])),
      h('td', { class: 'c-by' }, m.author || '–'),
      h('td', { class: 'c-date' }, m.date));
    on(tr, 'click', () => selectMarkup(m));
    on(tr, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') selectMarkup(m); });
    return tr;
  }));
  const t = totals(rows);
  const table = rows.length
    ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, th('n', '#', 'c-n'), th('kind', 'Type', 'c-kind'), th('page', 'Sheet', 'c-page'), th('note', 'Description of change', 'c-note'), th('qty', 'Quantity', 'c-qty'), th('status', 'Status', 'c-status'), th('author', 'By', 'c-by'), th('date', 'Date', 'c-date'))),
      body,
      h('tfoot', {}, h('tr', {}, h('td', { colspan: 4 }, `${rows.length} shown`), h('td', { class: 'c-qty', colspan: 4 }, [t.length, t.area, t.volume, t.count].filter(Boolean).join(' · '))))))
    : h('div', { class: 'tbl-empty' }, icon('cloud', 26), h('b', {}, p.markups.length ? 'No markups match' : 'No markups yet'),
      h('span', {}, p.markups.length ? 'Change the filter or search.' : 'Pick Cloud (C) and drag round the part that changed. Every markup is numbered and listed here.'));
  dockEl.replaceChildren(
    sheetTop('Markups', 'dock'),
    h('div', { class: 'dock-h' }, icon('list', 16), h('b', {}, 'Markups'), filters, h('span', { class: 'grow' }), searchEl,
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('download', 15), h('span', { class: 'hide-s' }, 'Excel')), 'click', exportCsv)),
    table);
  if (focusSearch) { searchEl.focus(); searchEl.setSelectionRange(searchEl.value.length, searchEl.value.length); }
}

/* ---------- keyboard ---------- */
on(document, 'keydown', (ev) => {
  const e = ev as KeyboardEvent;
  if (!st.project || st.busy || document.querySelector('dialog[open]')) return;
  const typing = (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
  if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); doRedo(); return; }
  if (typing) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return; }
  if (e.key === ' ' && !spaceDown) { spaceDown = true; viewer?.classList.add('grab'); e.preventDefault(); return; }
  if (mod && e.key.toLowerCase() === 'c' && sel()) { clip = sel(); toast(`Copied markup ${clip!.n}.`); e.preventDefault(); return; }
  if (mod && e.key.toLowerCase() === 'v' && clip) { e.preventDefault(); pasteCopy(clip); return; }
  if (mod && e.key.toLowerCase() === 'd' && sel()) { e.preventDefault(); pasteCopy(sel()!); return; }
  if (mod || e.altKey) return;
  if (multi && e.key === 'Enter') { e.preventDefault(); finishMulti(); return; }
  if (multi && e.key === 'Escape') { cancelMulti(); showHint(); return; }
  if (multi && e.key === 'Backspace') { e.preventDefault(); multi = { ...multi, pts: multi.pts.slice(0, -1) }; if (!multi.pts.length) cancelMulti(); drawMarkups(); showHint(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected) { e.preventDefault(); remove(st.selected); return; }
  if (e.key === 'Escape') { st.selected = null; if (st.tool === 'calibrate') setTool('select'); drawAll(); return; }
  if (st.selected && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const m = sel(); if (!m) return;
    const step = (e.shiftKey ? 10 : 1) / Math.max(st.zoom, 0.25);
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const p = st.project!;
    commit(p.markups.map((x) => (x.id === m.id ? move(x, dx, dy) : x)));
    drawMarkups();
    return;
  }
  if (e.key === '+' || e.key === '=') { zoomBy(1.25); return; }
  if (e.key === '-') { zoomBy(1 / 1.25); return; }
  if (e.key === '0') { st.fit = true; fitWidth(); return; }
  if (e.key === 'PageDown') { goPage(st.page + 1); return; }
  if (e.key === 'PageUp') { goPage(st.page - 1); return; }
  const t = ALL_TOOLS.find((x) => x.key === e.key.toUpperCase());
  if (t) setTool(t.t);
});
on(document, 'keyup', (ev) => { if ((ev as KeyboardEvent).key === ' ') { spaceDown = false; viewer?.classList.remove('grab'); } });

renderApp();
