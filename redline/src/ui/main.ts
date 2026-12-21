import './styles.css';
import './v2.css';
import './theme.css';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ARCS, COLORS, FILLABLE, LINE_KINDS, MEASURE_KINDS, STAMPS, STATUSES, TEXT_SIZES, WIDTHS, KINDS, isMulti, strokeOf, type CloudShape, type Kind, type Markup, type Project, type Pt, type Status } from '../core/types';
import { rowCost, angleAt, ARCH_SCALES, calibrate, depthLabel, derived, feetInches, formatArea, formatLength, formatVolume, getUnits, labelAnchor, lineLength, listQuantity, pathLength, polygonArea, quantity, quantityPlain, RATIOS, ratioLabel, scaleFromRatio, setUnits, sheetQuantity, takeoff } from '../core/measure';
import { boxFrom, fsOf, handles, noteBox, hit, markupBox, move, setPoint, shapePath, simplify, snapAngle, stampBox, stampLines, stampScale, stampSizeFor, tagCenter, toSvgD, TAG_R, addTurn, fromTurned, toTurned, turnedSize, type Turn } from '../core/geometry';
import { carryOver, DEFAULT_LAYER, describe, emptyProject, guessFromName, hiddenLayers, KIND_LABEL, layerName, lockedLayers, logCsv, logRows, newId, nextNumber, parseProject, STATUS_LABEL, takeoffCsv, takeoffRows, takeoffSummary, today } from '../core/project';
import { findChanges, overlayRgba } from '../core/diff';
import { ATTACH_MARKUPS, ATTACH_ORIGINAL, exportMarkedPdf, exportSummaryPdf, type ExportOptions } from '../core/exportPdf';
import { rasterText, loadArabicFont } from './raster';
import { samplePdf, SAMPLE_NAME } from '../core/sample';
import { SYMBOLS, symbolDef, symbolSolid, symbolText } from '../core/symbols';
import { BUILTIN_CHEST, chestFile, chestFromMarkup, parseChest, type ChestItem, type ChestProps } from '../core/chest';
import { xlsx } from '../core/xlsx';
import { importPdfMarkups, parseXfdf, xfdf, type PageMap } from '../core/annots';
import { appendPdfs, extractPages, parseRange, stampAll, type Corner } from '../core/sets';
import { searchItems, type TextHit, type TextItem } from '../core/textsearch';
import { grayPage, needsDetail, openPdf, openProblem, OpenCancelled, pageSizes, renderPage, renderRegion, setPasswordAsker, type Region } from './pdf';
import { appIconPng, brandMark, h, icon, on, s, store, type IconName } from './dom';

export const APP = 'Vynoriq PlanMark';
export const VERSION = '2.0';
/** What changed from 0.4, shown on the start page and in Help. Keep it true. */
export const NEW_IN_2: [IconName, string, string][] = [
  ['chest', 'Tool Chest and symbols', 'Save any markup as a reusable tool. 20 drafting, services and review symbols, plus ready-made take-off tools.'],
  ['layers', 'Layers', 'Put markups on layers, hide or lock them, and leave hidden layers out of the PDF.'],
  ['polylength', 'More measurements', 'Polylength, perimeter and angle, and feet-and-inches with architectural scales.'],
  ['comment', 'Comments and filters', 'Reply under any markup, filter the list by type, status, layer or author, and change many at once.'],
  ['overlay', 'Overlay compare', 'See two revisions on one sheet: red was removed, blue was added.'],
  ['search', 'Search, bookmarks, snapshots', 'Find words in the drawing, jump with bookmarks, and copy any area as a picture.'],
  ['download', 'Excel, summary and editable PDF', 'Real .xlsx workbook, a summary PDF, comments other PDF readers can list, and PDFs you can reopen and keep editing.'],
  ['comment', 'Works with other PDF programs', 'Save markups as real PDF annotations or .xfdf that Acrobat and other markup tools can edit, and bring their markups in.'],
  ['sheets', 'Drawing sets', 'Join PDFs into one set, save some sheets as a new PDF, stamp every sheet at once, link markups to sheets.'],
  ['text', 'Arabic text', 'Write notes, stamps and comments in Arabic (or Urdu): letters join and read right to left on screen and in the exported PDF.'],
  ['area', 'Cutouts, rates and cost', 'Take openings out of areas, price each take-off group, add your own list columns and a legend on the sheet.'],
];

/* ---------- state ---------- */
type CloudTool = 'cloud-oval' | 'cloud-free' | 'cloud-plus';
type Tool = 'select' | 'pan' | 'calibrate' | 'snapshot' | CloudTool | Kind;
const CLOUD_TOOLS: Record<string, CloudShape> = { cloud: 'rect', 'cloud-oval': 'ellipse', 'cloud-free': 'poly', 'cloud-plus': 'rect' };
const toolKind = (t: Tool): Kind => (t in CLOUD_TOOLS ? 'cloud' : t === 'calibrate' ? 'length' : t === 'snapshot' ? 'rect' : (t as Kind));
type SideTab = 'sheets' | 'chest' | 'layers' | 'bookmarks' | 'search';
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
  sheet: 'none' | 'dock' | 'panel' | 'side';
  busy: string | null;
  /* 2.0 */
  opacity: number;
  fs: number | undefined;
  symbol: string;
  /** Settings from a Tool Chest item, applied to the next markups (until another tool is picked). */
  preset: ChestProps | null;
  presetName: string;
  layer: string;
  side: SideTab;
  sideOpen: boolean;
  checked: Set<string>;
  fKind: string; fLayer: string; fAuthor: string;
  overlay: boolean;
  prevPdf: PDFDocumentProxy | null;
  prevName: string;
  flash: TextHit | null;
  /** How the view fits when `fit` is on, and how each sheet is turned (view only). */
  fitMode: 'page' | 'width';
  turns: Record<number, Turn>;
  /** Properties panel open (desktop). */
  panelOpen: boolean;
  /** Wording for the next stamp. */
  stampText: string;
}
const st: State = {
  pdf: null, bytes: null, project: null, page: 1, zoom: 1, fit: true, tool: 'cloud', color: COLORS[0], width: undefined,
  cloudShape: 'rect', arc: 9, fill: false, dash: false,
  selected: null, author: store.get('ink_author') ?? store.get('rl_author') ?? '', filter: 'all', query: '',
  sort: { key: 'n', dir: 1 }, dock: store.get('ink_dock') ? store.get('ink_dock') === '1' : window.innerHeight >= 1000, sheet: 'none', busy: null,
  opacity: 1, fs: undefined, symbol: 'revision', preset: null, presetName: '', layer: '',
  side: 'sheets', sideOpen: store.get('pm_side') ? store.get('pm_side') === '1' : window.innerWidth >= 1440, checked: new Set(),
  fKind: '', fLayer: '', fAuthor: '', overlay: false, prevPdf: null, prevName: '', flash: null,
  fitMode: window.innerWidth <= 900 ? 'width' : 'page', turns: {}, panelOpen: store.get('pm_panel') !== '0', stampText: 'FOR INFORMATION',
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
    { t: 'symbol', label: 'Symbol', key: 'Z', icon: 'symbol' }, { t: 'snapshot', label: 'Snapshot', key: 'D', icon: 'snapshot' },
  ] },
  { name: 'Measure', tools: [
    { t: 'length', label: 'Length', key: 'M', icon: 'length' }, { t: 'polylength', label: 'Polylength', key: 'W', icon: 'polylength' },
    { t: 'area', label: 'Area', key: 'G', icon: 'area' }, { t: 'perimeter', label: 'Perimeter', key: 'B', icon: 'perimeter' },
    { t: 'count', label: 'Count', key: 'N', icon: 'count' }, { t: 'angle', label: 'Angle', key: 'X', icon: 'angle' },
    { t: 'calibrate', label: 'Calibrate', key: 'K', icon: 'calibrate' },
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
  stamp: 'Choose the wording in Properties, then click where the stamp goes.',
  length: 'Drag along what you want to measure. Hold Shift for straight lines.',
  area: 'Click each corner. Double-click, press Enter or click the first point to finish.',
  count: 'Click each item to count it. Double-click or press Enter to finish.',
  calibrate: 'Drag along a dimension you know, then enter its real length.',
  polylength: 'Click each point along the run. Double-click or Enter to finish.',
  perimeter: 'Click round the shape, corner by corner. Double-click, Enter or click the first point to finish.',
  angle: 'Click the first arm, the corner, then the second arm.',
  symbol: 'Click to place the symbol, or drag to size it. Pick symbols in the Tool Chest.',
  snapshot: 'Drag round an area to copy it as a picture, with its markups.',
};
const isMultiTool = (t: Tool) => t !== 'snapshot' && isMulti(toolKind(t), CLOUD_TOOLS[t]);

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

/** 2.0: a PDF saved by PlanMark as "editable" carries the clean drawing and the markups as attachments. */
async function editableParts(pdf: PDFDocumentProxy): Promise<{ original: Uint8Array; json: string } | null> {
  try {
    const att = await pdf.getAttachments() as Record<string, { filename: string; content: Uint8Array }> | Map<string, { filename: string; content: Uint8Array }> | null;
    if (!att) return null;
    const list = att instanceof Map ? [...att.values()] : Object.values(att);
    const o = list.find((a) => a.filename === ATTACH_ORIGINAL), j = list.find((a) => a.filename === ATTACH_MARKUPS);
    return o && j ? { original: o.content, json: new TextDecoder().decode(j.content) } : null;
  } catch { return null; }
}

async function loadPdf(bytes: Uint8Array, fileName: string) {
  setBusy('Opening drawing…');
  try {
    let pdf = await openPdf(bytes);
    let embedded: string | null = null;
    const parts = await editableParts(pdf);
    if (parts) {
      void pdf.loadingTask.destroy();
      bytes = parts.original; embedded = parts.json;
      pdf = await openPdf(bytes);
    }
    const pages = await pageSizes(pdf);
    void st.pdf?.loadingTask.destroy();
    void st.prevPdf?.loadingTask.destroy();
    st.pdf = pdf; st.bytes = bytes; st.page = 1; st.selected = null; st.fit = true;
    st.prevPdf = null; st.overlay = false; st.checked.clear(); st.flash = null; searchCache.clear();
    undo.length = 0; redo.length = 0;
    let p = emptyProject(fileName.replace(/_MARKED(?=\.pdf$)/i, ''), pages);
    const saved = embedded ?? store.get(saveKey(p));
    if (embedded) {
      try {
        const back = parseProject(embedded, pages.length);
        p = { ...back, pages, fileName: p.fileName };
        toast(`Opened the editable PlanMark PDF: ${back.markups.length} markup${back.markups.length === 1 ? '' : 's'} ready to edit.`);
      } catch { /* fall back to a clean start */ }
    } else if (saved) {
      try {
        const back = parseProject(saved, pages.length);
        if (back.markups.length) { p = { ...back, pages, fileName }; toast(`Restored ${back.markups.length} markup${back.markups.length === 1 ? '' : 's'} from your last session on this file.`); }
      } catch { /* ignore broken autosave */ }
    }
    st.project = p;
    st.turns = loadTurns();
    setUnits(p.units);
    st.layer = '';
    renderApp();
    if (!embedded && !p.imported) void offerPdfMarkups(bytes);
  } catch (e) {
    if (!(e instanceof OpenCancelled)) { console.error(e); toast(openProblem(e), 'bad'); }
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
    void st.prevPdf?.loadingTask.destroy();
    st.prevPdf = oldPdf; st.prevName = p.rev || p.fileName; st.overlay = false; searchCache.clear();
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
function exportPdfDialog() {
  const p = st.project; if (!p || !st.bytes) return;
  const saved = (() => { try { return JSON.parse(store.get('pm_export') ?? '{}') as ExportOptions; } catch { return {}; } })();
  const opt = (k: keyof ExportOptions, label: string, hint: string, def: boolean) => {
    const c = h('input', { type: 'checkbox', checked: (saved[k] as boolean | undefined) ?? def, 'data-k': k });
    return h('label', { class: 'opt' }, c, h('span', {}, h('b', {}, label), h('small', {}, hint)));
  };
  const hid = hiddenLayers(p).size;
  const FLAT_HINT = 'Markups are drawn into the drawing, so every PDF reader shows them the same and nobody can move them.';
  const EDIT_HINT = 'Markups stay separate: other PDF programs can select, move, edit and reply to them, and PlanMark reopens them.';
  const modeHint = h('p', { class: 'muted' }, saved.annotations ? EDIT_HINT : FLAT_HINT);
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'exp-t' },
    h('div', { class: 'dlg-ico' }, icon('file', 22)),
    h('h2', { id: 'exp-t' }, 'Save marked PDF'),
    h('div', { class: 'seg mode', role: 'radiogroup', 'aria-label': 'How markups go into the PDF' }, ...([[false, 'Drawn in (flattened)'], [true, 'Editable markups']] as const).map(([v, l]) => {
      const b = h('button', { type: 'button', role: 'radio', class: `seg-b${(saved.annotations ?? false) === v ? ' on' : ''}`, 'aria-checked': String((saved.annotations ?? false) === v), 'data-mode': String(v) }, l);
      on(b, 'click', () => { dlg.querySelectorAll<HTMLButtonElement>('.mode .seg-b').forEach((x) => { const onn = x === b; x.classList.toggle('on', onn); x.setAttribute('aria-checked', String(onn)); }); modeHint.textContent = v ? EDIT_HINT : FLAT_HINT; });
      return b;
    })),
    modeHint,
    opt('includeLog', 'Add the markup log page', 'One row per markup at the end of the PDF.', true),
    opt('comments', 'Add comments other PDF readers can list', 'A sticky note at each number with the description and replies.', true),
    opt('editable', 'Keep it editable in PlanMark', 'Open this PDF in PlanMark later and every markup can still be changed. The file is about twice as big.', false),
    opt('includeVoid', 'Include void markups', 'Faded, as on screen.', false),
    hid ? opt('visibleOnly', `Leave out hidden layers (${hid})`, 'Markups on layers you switched off are not saved.', true) : null,
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, icon('download', 17), 'Save PDF'), 'click', () => {
        const o: ExportOptions = {};
        dlg.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((c) => { (o as Record<string, boolean>)[c.dataset.k!] = c.checked; });
        o.annotations = dlg.querySelector<HTMLButtonElement>('.mode .seg-b.on')?.dataset.mode === 'true';
        if (o.annotations) o.comments = false;
        o.replaceExisting = !!p.imported;
        store.set('pm_export', JSON.stringify(o));
        dlg.close(); void exportPdf(o);
      })));
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}
async function exportPdf(o: ExportOptions = {}) {
  const p = st.project; if (!p || !st.bytes) return;
  setBusy('Making the marked PDF…');
  try {
    await loadArabicFont();
    const out = await exportMarkedPdf(st.bytes, p, { ...o, raster: rasterText, icon: await appIconPng() });
    download(out as BlobPart, `${baseName()}_MARKED.pdf`, 'application/pdf');
    toast(`Marked PDF saved${o.includeLog !== false ? ', with the markup log as the last page' : ''}${o.editable ? '. Open it in PlanMark to keep editing' : ''}.`);
  } catch (e) {
    console.error(e);
    toast(`Could not make the PDF: ${(e as Error).message}`, 'bad');
  } finally { setBusy(null); }
}
async function exportSummary() {
  const p = st.project; if (!p) return;
  try {
    await loadArabicFont();
    download(await exportSummaryPdf(p, { raster: rasterText, icon: await appIconPng() }) as BlobPart, `${baseName()}_markup-summary.pdf`, 'application/pdf');
    toast('Summary PDF saved: the markups list and the take-off totals.');
  } catch (e) { toast(`Could not make the summary: ${(e as Error).message}`, 'bad'); }
}
/* ---------- 2.1: markups from and for other PDF programs ---------- */
async function pdfMaps(): Promise<PageMap[]> {
  const pdf = st.pdf!; const out: PageMap[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i); const v = pg.view;
    out.push({ rotate: pg.rotate, box: { x: v[0]!, y: v[1]!, width: v[2]! - v[0]!, height: v[3]! - v[1]! } });
  }
  return out;
}
async function exportXfdf() {
  const p = st.project; if (!p || !st.pdf) return;
  download(xfdf(p, await pdfMaps(), p.fileName), `${baseName()}_markups.xfdf`, 'application/vnd.adobe.xfdf');
  toast('Markups saved as XFDF. Import it in your PDF program with "Import comments" or "Import markups".');
}
async function importXfdf(f: File) {
  const p = st.project; if (!p || !st.pdf) return;
  try {
    const add = parseXfdf(await f.text(), await pdfMaps(), nextNumber(p.markups));
    if (!add.length) { toast('No markups found in that XFDF file.', 'bad'); return; }
    commit([...p.markups, ...add]); st.selected = null; drawAll(); drawSide();
    toast(`Added ${add.length} markup${add.length === 1 ? '' : 's'} from ${f.name}.`);
  } catch (e) { toast((e as Error).message, 'bad'); }
}
/** A PDF marked up in another program: offer to bring those markups in, so they can be listed, edited and measured here. */
async function offerPdfMarkups(bytes: Uint8Array) {
  const p = st.project; if (!p) return;
  let res: Awaited<ReturnType<typeof importPdfMarkups>>;
  try { res = await importPdfMarkups(bytes, nextNumber(p.markups)); } catch { return; }
  if (st.project !== p || !res.markups.length) return;
  const take = () => {
    p.markups = [...p.markups, ...res.markups]; p.imported = true; persist();
    st.selected = null; void drawPage(); drawAll(); drawSide();
  };
  if (res.fromPlanMark && p.markups.length) { p.imported = true; persist(); void drawPage(); return; }
  if (res.fromPlanMark) { take(); toast(`Opened ${res.markups.length} PlanMark markup${res.markups.length === 1 ? '' : 's'} saved in this PDF. You can keep editing them.`); return; }
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'im-t' },
    h('div', { class: 'dlg-ico' }, icon('comment', 22)),
    h('h2', { id: 'im-t' }, `This PDF has ${res.markups.length} markup${res.markups.length === 1 ? '' : 's'}`),
    h('p', { class: 'muted' }, 'They were made in another PDF program. Bring them into PlanMark to list, edit, reply to and export them. When you save, they are written back as markups.'),
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Leave them as they are'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Bring them in'), 'click', () => { dlg.close(); take(); toast(`Brought in ${res.markups.length} markup${res.markups.length === 1 ? '' : 's'}.`); })));
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

/* ---------- 2.1: drawing sets ---------- */
async function pickFiles(accept: string): Promise<File[]> {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, class: 'sr', multiple: true });
    on(i, 'change', () => { res([...(i.files ?? [])]); i.remove(); });
    document.body.append(i); i.click();
  });
}
async function addPdfs() {
  const p = st.project; if (!p || !st.bytes) return;
  const files = (await pickFiles('application/pdf,.pdf')).filter(isPdf);
  if (!files.length) return;
  setBusy(`Adding ${files.length} PDF${files.length === 1 ? '' : 's'} to the set…`);
  try {
    const { bytes, added } = await appendPdfs(st.bytes, await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
    const pdf = await openPdf(bytes);
    const pages = await pageSizes(pdf);
    const names = [...(p.sheets ?? p.pages.map(() => guessFromName(p.fileName).drawing))];
    while (names.length < p.pages.length) names.push('');
    for (const a of added) for (let k = 0; k < a.pages; k++) names.push(`${guessFromName(a.name).drawing}${a.pages > 1 ? ` (${k + 1})` : ''}`);
    void st.pdf?.loadingTask.destroy();
    st.pdf = pdf; st.bytes = bytes; searchCache.clear(); ovCache.clear();
    p.pages = pages; p.sheets = names.slice(0, pages.length);
    if (!/_SET\.pdf$/i.test(p.fileName)) p.fileName = p.fileName.replace(/\.pdf$/i, '') + '_SET.pdf';
    persist(); renderApp(); openSide('sheets');
    toast(`Added ${added.reduce((s, a) => s + a.pages, 0)} sheet${added.reduce((s, a) => s + a.pages, 0) === 1 ? '' : 's'}. The set now has ${pages.length}.`);
  } catch (e) { toast(`Could not add: ${(e as Error).message}`, 'bad'); } finally { setBusy(null); }
}
function saveSheetsDialog() {
  const p = st.project; if (!p || !st.bytes) return;
  const range = h('input', { class: 'in', value: String(st.page), placeholder: 'e.g. 1-3, 5', 'aria-label': 'Sheets' });
  const marked = h('input', { type: 'checkbox', checked: true });
  const err = h('p', { class: 'err', hidden: true });
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'ss-t' },
    h('div', { class: 'dlg-ico' }, icon('download', 22)), h('h2', { id: 'ss-t' }, 'Save sheets as a new PDF'),
    h('p', { class: 'muted' }, `Which sheets? This set has ${p.pages.length}. Use commas and dashes, like 1-3, 5.`), range,
    h('label', { class: 'check' }, marked, ' With the markups drawn in'), err,
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Save PDF'), 'click', async () => {
        const pages = parseRange(range.value, p.pages.length);
        if (!pages.length) { err.textContent = 'No sheet numbers found.'; err.hidden = false; return; }
        dlg.close(); setBusy('Saving the sheets…');
        try {
          const src = marked.checked ? await exportMarkedPdf(st.bytes!, p, { includeLog: false, replaceExisting: !!p.imported, raster: rasterText }) : st.bytes!;
          download(await extractPages(src, pages) as BlobPart, `${baseName()}_sheets-${range.value.replace(/[^\d-]+/g, '_')}.pdf`, 'application/pdf');
          toast(`Saved ${pages.length} sheet${pages.length === 1 ? '' : 's'}.`);
        } catch (e) { toast(`Could not save: ${(e as Error).message}`, 'bad'); } finally { setBusy(null); }
      })));
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal(); range.select();
}
function stampAllDialog() {
  const p = st.project; if (!p) return;
  const words = h('select', { class: 'in', 'aria-label': 'Stamp' }, ...[...STAMPS, ...myStamps()].map((x) => h('option', { value: x }, x)));
  const corners: [Corner, string][] = [['tr', 'Top right'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tl', 'Top left']];
  let corner: Corner = 'tr';
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Corner' }, ...corners.map(([c, l]) => on(h('button', { type: 'button', role: 'radio', class: `seg-b${c === corner ? ' on' : ''}` }, l), 'click', (e) => {
    corner = c; seg.querySelectorAll('.seg-b').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
  })));
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'sa-t' },
    h('div', { class: 'dlg-ico' }, icon('stamp', 22)), h('h2', { id: 'sa-t' }, `Stamp all ${p.pages.length} sheet${p.pages.length === 1 ? '' : 's'}`),
    h('p', { class: 'muted' }, 'Adds one stamp to every sheet, with today\'s date and your name. Undo removes them all at once.'),
    h('div', { class: 'fld' }, h('label', {}, 'Wording'), words), h('div', { class: 'fld' }, h('label', {}, 'Corner'), seg),
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Stamp all'), 'click', () => {
        const add = stampAll(p, words.value, corner, { author: st.author, color: st.color === COLORS[0] ? COLORS[2] : st.color, layer: st.layer || undefined });
        commit([...p.markups, ...add]); dlg.close(); drawAll(); drawSide();
        toast(`Stamped ${add.length} sheet${add.length === 1 ? '' : 's'}.`);
      })));
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

function exportXlsx() {
  const p = st.project; if (!p) return;
  const log = logRows(p);
  const sheets = [{ name: 'Markups', rows: log, widths: [6, 22, 7, 7, 11, 16, 12, 48, 22, 13, 16, 12, 12, 40] }];
  if (takeoff(p.markups, scaleOf).length) sheets.push({ name: 'Take-off', rows: takeoffRows(p), widths: [26, 8, 13, 13, 13, 11, 13] });
  download(xlsx(sheets) as BlobPart, `${baseName()}_markups.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  toast(`Excel workbook saved: ${p.markups.length} markup${p.markups.length === 1 ? '' : 's'}${sheets.length > 1 ? ' and the take-off' : ''}.`);
}
function exportCsv() { const p = st.project; if (p) download(logCsv(p), `${baseName()}_markup-log.csv`, 'text/csv;charset=utf-8'); }
function exportTakeoff() { const p = st.project; if (p) download(takeoffCsv(p), `${baseName()}_take-off.csv`, 'text/csv;charset=utf-8'); }
function exportJson() { const p = st.project; if (p) download(JSON.stringify(p, null, 1), `${baseName()}.planmark.json`, 'application/json'); }
async function importJson() {
  const p = st.project; if (!p) return;
  const f = await pickFile('.json,.xfdf,application/json,application/vnd.adobe.xfdf'); if (!f) return;
  if (/\.xfdf$/i.test(f.name) || (await f.slice(0, 200).text()).includes('<xfdf')) { await importXfdf(f); return; }
  try {
    const back = parseProject(await f.text(), p.pages.length);
    commit(back.markups);
    p.drawing = back.drawing || p.drawing; p.rev = back.rev || p.rev;
    p.scales = { ...p.scales, ...back.scales };
    st.selected = null; renderApp();
    toast(`Loaded ${back.markups.length} markup${back.markups.length === 1 ? '' : 's'}.`);
  } catch (e) { toast((e as Error).message, 'bad'); }
}

/* ---------- password-protected drawings ---------- */
setPasswordAsker((again) => new Promise((done) => {
  let pw: string | null = null;
  const inp = h('input', { class: 'in', type: 'password', id: 'pw-in', autocomplete: 'off' });
  const ok = () => { if (!inp.value) { inp.focus(); return; } pw = inp.value; dlg.close(); };
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'pw-t' },
    h('div', { class: 'dlg-ico' }, icon('lock', 22)), h('h2', { id: 'pw-t' }, 'This drawing is locked'),
    h('p', { class: 'muted' }, 'Type its password to open it. The password stays on this device and is not saved.'),
    h('div', { class: 'fld' }, h('label', { for: 'pw-in' }, 'Password'), inp),
    again ? h('p', { class: 'err', role: 'alert' }, 'That password did not work. Check capital letters and try again.') : null,
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Open drawing'), 'click', ok)));
  on(inp, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); ok(); } });
  on(dlg, 'close', () => { dlg.remove(); done(pw); });
  document.body.append(dlg); dlg.showModal(); inp.focus();
}));

/* ---------- light and dark: the same choice as the rest of vynoriq.com ---------- */
const isLight = () => document.documentElement.dataset.theme === 'light';
function themeButton(): HTMLButtonElement {
  const b = iconBtn(isLight() ? 'moon' : 'sun', isLight() ? 'Dark colours' : 'Light colours', () => {
    const next = isLight() ? 'dark' : 'light', root = document.documentElement;
    // The site's own switch does it when it is on the page, so both always agree.
    const site = document.querySelector<HTMLButtonElement>(`.theme button[data-t="${next}"]`);
    if (site) site.click();
    if (root.dataset.theme !== next) { root.dataset.theme = next; root.dataset.pick = next; store.set('vq-theme', next); }
    b.replaceWith(themeButton());
  }, 'hide-s');
  return b;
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
  if (st.project) requestAnimationFrame(() => { if (st.fit) refit(); else void drawPage(); });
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
    ['cloud', 'Mark up', 'Clouds, callouts, shapes, text, stamps and symbols. Every markup is numbered and logged.'],
    ['area', 'Measure', 'Length, polylength, area, perimeter, count and angle, metric or feet and inches.'],
    ['compare', 'Compare revisions', 'Open the next revision: markups carry over and every change gets clouded.'],
    ['download', 'Hand over', 'Marked PDF with the log page, plus the log for Excel.'],
  ];
  return h('div', { class: 'land' },
    h('header', { class: 'site-top' },
      h('a', { class: 'brand', href: '../' }, brandMark(34), h('span', {}, h('span', { class: 'brand-name' }, 'PlanMark'), h('small', {}, 'Vynoriq Tools'))),
      h('nav', { 'aria-label': 'Vynoriq' }, h('a', { href: '../', class: 'nav-back' }, icon('prev', 16), 'All tools'), h('a', { href: '/', class: 'nav-home' }, 'Vynoriq'), h('a', { href: '/academy/' }, 'Academy'))),
    h('main', { class: 'land-main' },
      h('section', { class: 'land-copy' },
        h('p', { class: 'kicker' }, h('span', { class: 'ver-pill' }, `New: PlanMark ${VERSION}`), ' Free · open source · works on phones too'),
        h('h1', {}, 'PlanMark: free PDF measuring tool, markup and revision compare'),
        h('p', { class: 'land-sub' }, 'Mark up, measure and compare construction drawings.'),
        h('p', { class: 'lead' }, 'Clouds, callouts, stamps and symbols. Length, area, perimeter and count take-off. Layers, a Tool Chest, a markups list with comments, and revision compare. Everything runs in your browser.'),
        h('div', { class: 'cta' }, drop,
          on(h('button', { class: 'btn ghost wide', type: 'button' }, 'Try it on a sample drawing'), 'click', () => void openSample())),
        h('p', { class: 'small muted' }, 'No account. No upload. Your drawings stay on your device.')),
      h('section', { class: 'preview' }, ...(['dark', 'light'] as const).map((t) => h('img', { class: `pv pv-${t}`, src: `./app-${t}.webp`, width: 1920, height: 1200, alt: 'PlanMark with a pump room drawing open: a revision cloud, a measured area and length, counted pumps and the markups list', loading: 'lazy', decoding: 'async' })))),
    h('section', { class: 'feat' }, ...features.map(([ic, t, d]) => h('div', { class: 'feat-i' }, h('span', { class: 'feat-ico' }, icon(ic, 22)), h('b', {}, t), h('span', {}, d)))),
    h('section', { class: 'news', 'aria-labelledby': 'news-h' },
      h('div', { class: 'news-head' }, h('h2', { id: 'news-h' }, `New in PlanMark ${VERSION}`),
        h('p', { class: 'muted' }, 'A bigger update to the free markup tool. Everything from 0.4 still works, and your saved markups open as before.')),
      h('div', { class: 'news-grid' }, ...NEW_IN_2.map(([ic, t, d]) => h('div', { class: 'news-i' }, h('span', { class: 'feat-ico' }, icon(ic, 20)), h('b', {}, t), h('span', {}, d))))),
    h('footer', { class: 'foot' }, `${APP} ${VERSION} · MIT licence · Vynoriq Tools`));
}

/* ---------- workspace refs ---------- */
let viewer!: HTMLDivElement, sheet!: HTMLDivElement, canvas!: HTMLCanvasElement, overlay!: SVGSVGElement;
let panel!: HTMLElement, dockEl!: HTMLElement;
let turnEl!: HTMLDivElement, detail!: HTMLCanvasElement, detailAt: Region | null = null;
let zoomSel!: HTMLSelectElement, pageLabel: HTMLSpanElement | null = null, fitBtns: HTMLButtonElement[] = [], turnChip!: HTMLButtonElement;
let statusTool!: HTMLSpanElement, statusXY!: HTMLSpanElement, statusScale!: HTMLButtonElement, statusSaved!: HTMLSpanElement;
let readout!: HTMLDivElement, hintEl!: HTMLDivElement, propColors!: HTMLElement, propWidth!: HTMLElement, propCloud!: HTMLElement, propStyle!: HTMLElement, propText!: HTMLElement;

function setSaved(state: 'saving' | 'saved') {
  if (!statusSaved) return;
  statusSaved.textContent = state === 'saving' ? 'Saving…' : 'Saved in this browser';
  statusSaved.classList.toggle('ok', state === 'saved');
}

function toolButton(t: ToolDef): HTMLButtonElement {
  const b = h('button', { class: `tool${st.tool === t.t ? ' on' : ''}`, type: 'button', 'aria-pressed': st.tool === t.t ? 'true' : 'false', 'aria-label': `${t.label} (${t.key})`, 'data-tool': t.t, 'data-tip': `${t.label}  ${t.key}` },
    icon(t.icon, 18), h('span', { class: 'tool-l' }, t.label), h('kbd', { class: 'tool-k', 'aria-hidden': 'true' }, t.key));
  on(b, 'click', () => setTool(t.t));
  return b;
}
function setTool(t: Tool, keepPreset = false) {
  if (t !== 'area') cutFor = null;
  const wasStamp = st.tool === 'stamp';
  cancelMulti();
  if (st.sheet !== 'none' && phone()) setSheet('none');
  st.tool = t;
  if (!keepPreset && st.preset) { st.preset = null; st.presetName = ''; st.opacity = 1; st.fs = undefined; if (st.side === 'chest') drawSide(); }
  // Picking a drawing tool starts something new: the bar then sets up the next markup, not the old one.
  if (t !== 'select' && t !== 'pan' && st.selected) { st.selected = null; drawMarkups(); drawPanel(); drawDock(); }
  document.querySelectorAll<HTMLButtonElement>('.tool').forEach((b) => { const onn = b.dataset.tool === t; b.classList.toggle('on', onn); b.setAttribute('aria-pressed', String(onn)); });
  overlay?.classList.toggle('drawing', t !== 'select' && t !== 'pan');
  overlay?.classList.toggle('panning', t === 'pan');
  showHint();
  if (panel && (wasStamp || t === 'stamp')) drawPanel();
  if (propColors) fillAppearance();
}
function iconBtn(name: IconName, label: string, fn: () => void, cls = ''): HTMLButtonElement {
  return on(h('button', { class: `ib ${cls}`, type: 'button', 'aria-label': label, 'data-tip': label }, icon(name, 19)), 'click', fn) as HTMLButtonElement;
}

/* ---------- phone layout: bottom sheets ---------- */
const phone = () => window.matchMedia('(max-width: 900px)').matches;
let appEl: HTMLElement | null = null, dockBtn: HTMLButtonElement | null = null, panelBtn: HTMLButtonElement | null = null;
function setSheet(which: 'none' | 'dock' | 'panel' | 'side') {
  st.sheet = which;
  appEl?.classList.toggle('sheet-dock', which === 'dock');
  appEl?.classList.toggle('sheet-panel', which === 'panel');
  appEl?.classList.toggle('sheet-side', which === 'side');
  sideBtn?.classList.toggle('on', which === 'side');
  sideBtn?.setAttribute('aria-pressed', String(which === 'side'));
  if (which === 'side') { sideEl?.querySelectorAll<HTMLButtonElement>('.stab').forEach((b) => b.classList.toggle('on', b.dataset.side === st.side)); drawSide(); }
  panelBtn?.classList.toggle('on', which === 'panel');
  panelBtn?.setAttribute('aria-pressed', String(which === 'panel'));
  if (phone() && dockBtn) { dockBtn.classList.toggle('on', which === 'dock'); dockBtn.setAttribute('aria-pressed', String(which === 'dock')); }
}
function sheetTop(title: string, which: 'dock' | 'panel' | 'side'): HTMLElement {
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
    st.zoom = Math.min(8, Math.max(0.05, g.z * (dist(e.touches) / g.d)));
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
let sideEl!: HTMLElement, sideBody!: HTMLElement, ovCanvas!: HTMLCanvasElement, ovLegend!: HTMLElement, overlayBtn: HTMLButtonElement | null = null;
let unitsBtn!: HTMLButtonElement, sideBtn: HTMLButtonElement | null = null;
function workspace(): HTMLElement {
  const p = st.project!;
  const multiPage = p.pages.length > 1;

  // Title bar
  const title = h('header', { class: 'titlebar' },
    h('a', { class: 'back', href: '../', 'aria-label': 'Back to all tools', 'data-tip': 'All tools (your markups are saved)' }, icon('prev', 18), h('span', { class: 'hide-s' }, 'Tools')),
    h('a', { class: 'brand sm', href: './', 'aria-label': `${APP} home` }, brandMark(28), h('span', { class: 'brand-name' }, 'PlanMark')),
    on(h('button', { class: 'ver', type: 'button', 'aria-label': `PlanMark ${VERSION}: what is new`, 'data-tip': 'What is new' }, VERSION), 'click', helpDialog),
    h('span', { class: 'tsep', 'aria-hidden': 'true' }),
    h('div', { class: 'docname' }, icon('file', 16), h('b', { title: p.fileName }, p.drawing || p.fileName), p.rev ? h('span', { class: 'rev' }, p.rev) : null),
    h('div', { class: 'grow' }),
    h('span', { class: 'pm-pill', title: 'Your drawings are opened in this browser and never uploaded.' }, h('i', {}), 'On this device · no upload'),
    on(h('button', { class: 'btn ghost sm hide-s', type: 'button' }, icon('folder', 17), h('span', {}, 'Open')), 'click', () => void pickFile('application/pdf,.pdf').then(openFile)),
    compareMenu(),
    iconBtn('help', 'Help and shortcuts  ?', helpDialog, 'hide-s'),
    themeButton(),
    exportMenu());

  // Properties bar (appearance + view)
  propColors = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
  propWidth = h('div', { class: 'weights', role: 'radiogroup', 'aria-label': 'Line weight' });
  propCloud = h('div', { class: 'pgroup cloud-opts' });
  propStyle = h('div', { class: 'pgroup' });
  propText = h('div', { class: 'pgroup' });
  fillAppearance();
  overlayBtn = on(h('button', { class: `tg wide${st.overlay ? ' on' : ''}`, type: 'button', 'aria-pressed': String(st.overlay), 'data-tip': 'Overlay the other revision', hidden: !st.prevPdf }, icon('overlay', 17), h('span', {}, 'Overlay')), 'click', () => setOverlay(!st.overlay)) as HTMLButtonElement;
  const propbar = h('div', { class: 'propbar' },
    h('div', { class: 'pgroup undo' }, viewBtn('undo', 'Undo', 'Undo the last change  Ctrl+Z', doUndo), viewBtn('redo', 'Redo', 'Redo  Ctrl+Y', doRedo)),
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Colour'), propColors),
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Weight'), propWidth),
    propStyle, propText, propCloud,
    h('div', { class: 'pgroup' }, h('span', { class: 'plabel' }, 'Scale'), scaleControl()),
    h('div', { class: 'pgroup', hidden: !st.prevPdf }, overlayBtn));

  // Tool rail
  const rail = h('nav', { class: 'rail', 'aria-label': 'Tools' },
    ...TOOL_GROUPS.flatMap((g, i) => [
      ...(i ? [h('span', { class: 'rail-sep', 'aria-hidden': 'true' })] : []),
      h('div', { class: 'rail-g', role: 'toolbar', 'aria-label': g.name }, ...g.tools.map(toolButton)),
    ]));

  // Stage
  canvas = h('canvas', { class: 'pdf', 'aria-hidden': 'true' });
  ovCanvas = h('canvas', { class: 'pdf ovc', 'aria-hidden': 'true', hidden: true });
  overlay = s('svg', { class: `ov${st.tool !== 'select' && st.tool !== 'pan' ? ' drawing' : ''}${st.tool === 'pan' ? ' panning' : ''}`, role: 'img', 'aria-label': 'Markups on the drawing' });
  detail = h('canvas', { class: 'pdf detail', 'aria-hidden': 'true', hidden: true }); detailAt = null;
  turnEl = h('div', { class: 'turn' }, canvas, detail, ovCanvas, overlay as unknown as Node);
  sheet = h('div', { class: 'sheet' }, turnEl);
  viewer = h('div', { class: 'viewer', tabindex: 0, 'aria-label': 'Drawing' }, sheet);
  readout = h('div', { class: 'readout', hidden: true, 'aria-hidden': 'true' });
  hintEl = h('div', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  ovLegend = h('div', { class: 'ov-legend', hidden: true });
  on(viewer, 'wheel', (e) => {
    const w = e as WheelEvent;
    if (w.ctrlKey || w.metaKey) { e.preventDefault(); zoomAt(w.deltaY < 0 ? 1.12 : 1 / 1.12, w.clientX, w.clientY); }
  }, { passive: false });
  on(viewer, 'scroll', () => { clearTimeout(detailT); detailT = window.setTimeout(() => void drawDetail(), 140); }, { passive: true });
  bindPinch();
  bindDrawing();
  bindPan();
  const stage = h('div', { class: 'stage' }, viewer, hintEl, ovLegend, readout);

  sideEl = sidePanel();
  panel = h('aside', { class: 'panel', 'aria-label': 'Properties' });
  dockEl = h('section', { class: `dock${st.dock ? '' : ' closed'}`, 'aria-label': 'Markups list' });

  // Status bar
  statusTool = h('span', { class: 'st-tool' });
  statusXY = h('span', { class: 'st-xy' }, '–');
  statusScale = on(h('button', { class: 'st-btn', type: 'button', 'aria-label': 'Change scale' }), 'click', () => scaleSel?.focus()) as HTMLButtonElement;
  unitsBtn = on(h('button', { class: 'st-btn st-units', type: 'button', 'aria-label': 'Switch units', 'data-tip': 'Switch metric / feet and inches' }), 'click', toggleUnits) as HTMLButtonElement;
  statusSaved = h('span', { class: 'st-saved ok' }, 'Saved in this browser');
  st.sheet = 'none';
  const dBtn = on(h('button', { class: `st-btn${st.dock && !phone() ? ' on' : ''}`, type: 'button', 'aria-pressed': String(st.dock && !phone()) }, icon('list', 15), h('span', {}, 'Markups')), 'click', () => {
    if (phone()) { setSheet(st.sheet === 'dock' ? 'none' : 'dock'); return; }
    showDock(!st.dock);
  }) as HTMLButtonElement;
  dockBtn = dBtn;
  sideBtn = on(h('button', { class: 'st-btn mob-only', type: 'button', 'aria-pressed': 'false' }, icon('chest', 15), h('span', {}, 'Panels')), 'click', () => setSheet(st.sheet === 'side' ? 'none' : 'side')) as HTMLButtonElement;
  panelBtn = on(h('button', { class: 'st-btn mob-only', type: 'button', 'aria-pressed': 'false' }, icon('select', 15), h('span', {}, 'Details')), 'click', () => setSheet(st.sheet === 'panel' ? 'none' : 'panel')) as HTMLButtonElement;
  const status = h('footer', { class: 'statusbar' }, statusTool, h('span', { class: 'grow' }), statusXY, statusScale, unitsBtn, statusSaved,
    h('span', { class: 'st-ver hide-s' }, `PlanMark ${VERSION}`), sideBtn, panelBtn, dBtn);

  status.append(on(h('button', { class: `st-btn desk-only${st.panelOpen ? ' on' : ''}`, type: 'button', 'aria-pressed': String(st.panelOpen), 'data-role': 'panel' }, icon('table', 15), h('span', {}, 'Properties')), 'click', () => showPanel(!st.panelOpen)));
  const app = appEl = h('div', { class: `app${st.sideOpen ? ' side-open' : ''}${st.panelOpen ? '' : ' panel-off'}` }, title, propbar,
    h('div', { class: 'main' }, rail, sideEl, h('div', { class: 'center' }, stage, viewBar(multiPage), dockEl), panel), status);
  drawPanel(); drawDock(); showHint(); updateStatus(); drawSide();
  return app;
}

/* ---------- view bar: sheets, zoom, fit and turn in one place under the drawing ---------- */
function viewBtn(name: IconName, label: string, tip: string, fn: () => void, cls = ''): HTMLButtonElement {
  return on(h('button', { class: `vb ${cls}`, type: 'button', 'aria-label': label, 'data-tip': tip }, icon(name, 19), h('span', { class: 'vb-l' }, label)), 'click', fn) as HTMLButtonElement;
}
const ZOOMS = [25, 50, 75, 100, 150, 200, 300, 400, 800];
function viewBar(multiPage: boolean): HTMLElement {
  pageLabel = multiPage ? h('span', { class: 'pl' }, '') : null;
  zoomSel = h('select', { class: 'zoom-sel', 'aria-label': 'Zoom', 'data-tip': 'Choose a zoom level' });
  on(zoomSel, 'change', () => {
    const v = zoomSel.value;
    if (v === 'page' || v === 'width') setFit(v); else zoomBy(Number(v) / 100 / st.zoom);
  });
  const fp = viewBtn('fitPage', 'Fit page', 'Show the whole sheet  0', () => setFit('page'), 'fit-p');
  const fw = viewBtn('fitWidth', 'Fit width', 'Fill the width  9', () => setFit('width'), 'fit-w');
  fitBtns = [fp, fw];
  turnChip = on(h('button', { class: 'turn-chip', type: 'button', hidden: true, 'data-tip': 'This sheet is turned. Put it back as it was.' }, 'Set upright'), 'click', () => turnView(0)) as HTMLButtonElement;
  return h('div', { class: 'viewbar', role: 'toolbar', 'aria-label': 'View' },
    multiPage ? h('div', { class: 'vg' }, iconBtn('prev', 'Previous sheet  PgUp', () => goPage(st.page - 1), 'pg-prev'), pageLabel!, iconBtn('next', 'Next sheet  PgDn', () => goPage(st.page + 1), 'pg-next')) : null,
    h('div', { class: 'vg' }, iconBtn('minus', 'Zoom out  -', () => zoomBy(1 / 1.25)), zoomSel, iconBtn('plus', 'Zoom in  +', () => zoomBy(1.25))),
    h('div', { class: 'vg' }, fp, fw),
    h('div', { class: 'vg' }, viewBtn('turnLeft', 'Rotate left', 'Turn the view left  [\nThe PDF and markups do not change', () => turnView(-90)), viewBtn('turnRight', 'Rotate right', 'Turn the view right  ]\nThe PDF and markups do not change', () => turnView(90)), turnChip));
}
function showDock(open: boolean) {
  st.dock = open; store.set('ink_dock', open ? '1' : '0');
  dockEl.classList.toggle('closed', !open); dockBtn?.classList.toggle('on', open); dockBtn?.setAttribute('aria-pressed', String(open));
  drawDock();
  requestAnimationFrame(() => { if (st.fit) refit(); });
}
function showPanel(open: boolean) {
  st.panelOpen = open; store.set('pm_panel', open ? '1' : '0');
  appEl?.classList.toggle('panel-off', !open);
  const b = appEl?.querySelector('[data-role="panel"]'); b?.classList.toggle('on', open); b?.setAttribute('aria-pressed', String(open));
  requestAnimationFrame(() => { if (st.fit) refit(); });
}

/* ---------- 2.0 side panel: sheets, Tool Chest, layers, bookmarks, search ---------- */
const SIDE_TABS: [SideTab, IconName, string][] = [['sheets', 'sheets', 'Sheets'], ['chest', 'chest', 'Tool Chest'], ['layers', 'layers', 'Layers'], ['bookmarks', 'bookmark', 'Bookmarks'], ['search', 'search', 'Search']];
function sidePanel(): HTMLElement {
  const tabs = h('div', { class: 'side-tabs', role: 'tablist', 'aria-label': 'Panels', 'aria-orientation': 'vertical' },
    ...SIDE_TABS.map(([t, ic, label]) => on(h('button', { class: `stab${st.side === t && st.sideOpen ? ' on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(st.side === t), 'data-side': t, 'aria-label': label, 'data-tip': label }, icon(ic, 19), h('span', { class: 'stab-l' }, label)), 'click', () => openSide(t, st.side !== t || !st.sideOpen))));
  sideBody = h('div', { class: 'side-body', role: 'tabpanel' });
  return h('aside', { class: 'side', 'aria-label': 'Panels' }, tabs, sideBody);
}
function openSide(t: SideTab, open = true) {
  st.side = t;
  if (!phone()) { st.sideOpen = open; store.set('pm_side', open ? '1' : '0'); appEl?.classList.toggle('side-open', open); requestAnimationFrame(() => { if (st.fit) refit(); }); }
  else if (st.sheet !== 'side') setSheet('side');
  sideEl.querySelectorAll<HTMLButtonElement>('.stab').forEach((b) => { const onn = b.dataset.side === t && (st.sideOpen || phone()); b.classList.toggle('on', onn); b.setAttribute('aria-selected', String(b.dataset.side === t)); });
  drawSide();
  if (t === 'search') requestAnimationFrame(() => sideBody.querySelector<HTMLInputElement>('input[type=search]')?.focus());
}
function drawSide() {
  if (!sideBody || !st.project) return;
  const title = SIDE_TABS.find((x) => x[0] === st.side)![2];
  const body = st.side === 'sheets' ? sheetsPane() : st.side === 'chest' ? chestPane() : st.side === 'layers' ? layersPane() : st.side === 'bookmarks' ? bookmarksPane() : searchPane();
  sideBody.replaceChildren(sheetTop(title, 'side'), h('div', { class: 'pane-h' }, icon(SIDE_TABS.find((x) => x[0] === st.side)![1], 16), h('b', {}, title)), body);
}

/* Sheets */
const thumbCache = new WeakMap<PDFDocumentProxy, Map<number, string>>();
function sheetsPane(): HTMLElement {
  const pdf = st.pdf!, p = st.project!;
  const list = h('ol', { class: 'thumb-list' });
  const cache = thumbCache.get(pdf) ?? new Map<number, string>(); thumbCache.set(pdf, cache);
  const n = Math.min(pdf.numPages, 300);
  const counts = new Map<number, number>(); for (const m of p.markups) counts.set(m.page, (counts.get(m.page) ?? 0) + 1);
  for (let i = 1; i <= n; i++) {
    const img = h('img', { class: 'thumb-c', alt: '', ...(cache.get(i) ? { src: cache.get(i) } : {}) });
    const c = counts.get(i);
    const b = on(h('button', { class: `thumb${i === st.page ? ' on' : ''}`, type: 'button', 'data-page': i, 'aria-label': `Sheet ${i}` }, img,
      h('span', {}, h('i', { class: 'sh-name' }, p.sheets?.[i - 1] ? `${i} · ${p.sheets[i - 1]}` : String(i)), c ? h('em', {}, `${c} markup${c === 1 ? '' : 's'}`) : null)), 'click', () => { goPage(i); if (phone()) setSheet('none'); });
    list.append(h('li', {}, b));
  }
  void (async () => {
    for (let i = 1; i <= n; i++) {
      if (cache.has(i)) continue;
      if (st.pdf !== pdf) return;
      try {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        const v2 = page.getViewport({ scale: 460 / vp.width }); // sharp on 4K screens at 150-200 %
        const c = h('canvas', {}); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
        await page.render({ canvas: c, viewport: v2 }).promise;
        cache.set(i, c.toDataURL('image/jpeg', 0.85));
        const img = list.querySelectorAll<HTMLImageElement>('img')[i - 1]; if (img) img.src = cache.get(i)!;
      } catch { /* thumbnail is optional */ }
    }
  })();
  return h('div', { class: 'side-pane' },
    h('div', { class: 'chest-acts' },
      on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Join more PDFs to this set' }, icon('plus', 15), 'Add PDFs'), 'click', () => void addPdfs()),
      on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Save some sheets as a new PDF' }, icon('download', 15), 'Save sheets'), 'click', saveSheetsDialog),
      on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Put the same stamp on every sheet' }, icon('stamp', 15), 'Stamp all'), 'click', stampAllDialog),
      n > 1 && pageScale() ? on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': `Use ${ratioLabel(pageScale()!)} on every sheet` }, icon('calibrate', 15), 'Scale to all'), 'click', () => setScale(pageScale(), true)) : null),
    n > 1 ? null : h('p', { class: 'small muted pnote' }, 'This drawing has one sheet. Add PDFs to work on a whole set.'), list);
}

/* Tool Chest */
function myChest(): ChestItem[] { try { return parseChest(store.get('pm_chest') ?? '[]'); } catch { return []; } }
function saveChest(items: ChestItem[]) { store.set('pm_chest', JSON.stringify(items)); }
function applyChest(item: ChestItem) {
  const t = item.tool as Tool;
  setTool(t, true);
  const pr = item.props;
  st.preset = pr; st.presetName = item.name;
  if (pr.color) st.color = pr.color;
  st.width = pr.w ?? st.width; st.fill = !!pr.fill; st.dash = !!pr.dash; st.opacity = pr.opacity ?? 1; st.fs = pr.fs;
  if (pr.arc) st.arc = pr.arc;
  if (pr.symbol) st.symbol = pr.symbol;
  fillAppearance(); showHint(); drawSide();
  if (phone()) setSheet('none');
  toast(`Tool ready: ${item.name}. Draw on the sheet.`);
}
function symbolGlyph(id: string, size = 30): SVGSVGElement {
  const m: Markup = { ...GLYPH, kind: 'symbol', symbol: id, pts: [[2, 2], [22, 22]], color: 'currentColor' };
  const g = s('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'sym-g' });
  g.append(s('path', { d: toSvgD(shapePath(m)), fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  const sol = symbolSolid(m); if (sol.length) g.append(s('path', { d: toSvgD(sol), fill: 'currentColor' }));
  const t = symbolText(m); if (t) g.append(s('text', { x: t.x, y: t.y + t.size * 0.35, 'text-anchor': 'middle', 'font-size': t.size, 'font-weight': 700, fill: 'currentColor', 'font-family': 'Arial' }, t.text));
  return g;
}
function chestPane(): HTMLElement {
  const mine = myChest();
  const cur = sel();
  const itemBtn = (it: ChestItem, removable: boolean) => {
    const def = ALL_TOOLS.find((x) => x.t === it.tool);
    const active = st.presetName === it.name && st.tool === it.tool;
    return h('div', { class: `chest-i${active ? ' on' : ''}` },
      on(h('button', { class: 'chest-b', type: 'button', style: `--c:${it.props.color ?? st.color}` },
        it.tool === 'symbol' && it.props.symbol ? symbolGlyph(it.props.symbol, 20) : icon(def?.icon ?? 'star', 18),
        h('span', {}, h('b', {}, it.name), h('small', {}, [def?.label ?? it.tool, it.props.group, it.props.depth ? `${it.props.depth} mm` : ''].filter(Boolean).join(' · ')))), 'click', () => applyChest(it)),
      removable ? iconBtn('close', `Remove ${it.name}`, () => { saveChest(myChest().filter((x) => x.id !== it.id)); drawSide(); }) : null);
  };
  const saveSel = on(h('button', { class: 'btn ghost xs', type: 'button', disabled: !cur, 'data-tip': cur ? 'Save the selected markup as a tool' : 'Select a markup first' }, icon('plus', 15), 'Save selected'), 'click', () => { const m = sel(); if (m) saveToChest(m); });
  const exp = on(h('button', { class: 'btn ghost xs', type: 'button', disabled: !mine.length }, icon('download', 15), 'Export'), 'click', () => download(chestFile(myChest()), 'planmark-tool-chest.json', 'application/json'));
  const imp = on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('upload', 15), 'Import'), 'click', async () => {
    const f = await pickFile('.json,application/json'); if (!f) return;
    try { const add = parseChest(await f.text()); saveChest([...myChest(), ...add.filter((a) => !myChest().some((x) => x.id === a.id))]); drawSide(); toast(`Added ${add.length} tool${add.length === 1 ? '' : 's'} to your Tool Chest.`); }
    catch (e) { toast((e as Error).message, 'bad'); }
  });
  const groups = ['Review', 'Drafting', 'Building services'] as const;
  return h('div', { class: 'side-pane chest' },
    st.preset ? h('div', { class: 'chest-cur' }, h('span', {}, 'Drawing with ', h('b', {}, st.presetName)), on(h('button', { class: 'linkish', type: 'button' }, 'Stop'), 'click', () => { st.preset = null; st.presetName = ''; showHint(); drawSide(); })) : null,
    h('section', { class: 'chest-s' }, h('h3', {}, 'My tools'),
      mine.length ? h('div', { class: 'chest-list' }, ...mine.map((it) => itemBtn(it, true))) : h('p', { class: 'small muted' }, 'Draw a markup the way you like it, select it, then save it here to reuse it.'),
      h('div', { class: 'chest-acts' }, saveSel, imp, exp)),
    h('section', { class: 'chest-s' }, h('h3', {}, 'Take-off and review'), h('div', { class: 'chest-list' }, ...BUILTIN_CHEST.map((it) => itemBtn(it, false)))),
    ...groups.map((g) => h('section', { class: 'chest-s' }, h('h3', {}, `Symbols: ${g.toLowerCase()}`),
      h('div', { class: 'sym-grid' }, ...SYMBOLS.filter((x) => x.group === g).map((x) => on(h('button', { class: `sym-b${st.tool === 'symbol' && st.symbol === x.id ? ' on' : ''}`, type: 'button', 'data-tip': x.label, 'aria-label': x.label, style: `--c:${st.color}` }, symbolGlyph(x.id)), 'click', () => {
        applyChest({ id: `sym-${x.id}`, name: x.label, tool: 'symbol', props: { symbol: x.id } });
      }))))),
    h('section', { class: 'chest-s' }, h('h3', {}, 'Stamps'),
      h('div', { class: 'chest-list' }, ...[...STAMPS, ...myStamps()].map((x) => itemBtn({ id: `st-${x}`, name: x, tool: 'stamp', props: { text: x } }, false)))));
}
function saveToChest(m: Markup) {
  const name = h('input', { class: 'in', value: m.group || (m.kind === 'symbol' ? symbolDef(m.symbol).label : `${KIND_LABEL[m.kind]} ${COLOR_NAME[m.color] ?? ''}`.trim()), maxlength: 60, 'aria-label': 'Tool name' });
  const dlg = h('dialog', { class: 'dlg', 'aria-labelledby': 'ch-t' },
    h('div', { class: 'dlg-ico' }, icon('chest', 22)), h('h2', { id: 'ch-t' }, 'Save to Tool Chest'),
    h('p', { class: 'muted' }, 'Keeps the look, the wording and the take-off group, so the next one is one click.'), name,
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Cancel'), 'click', () => dlg.close()),
      on(h('button', { class: 'btn primary', type: 'button' }, 'Save tool'), 'click', () => {
        saveChest([...myChest(), chestFromMarkup(m, name.value)]); dlg.close(); drawSide(); toast(`Saved "${name.value.trim() || 'My tool'}" to your Tool Chest.`);
      })));
  on(name, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') (dlg.querySelector('.btn.primary') as HTMLButtonElement).click(); });
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal(); name.select();
}
const COLOR_NAME: Record<string, string> = { '#e5242b': 'red', '#1f6feb': 'blue', '#0e9f6e': 'green', '#d97706': 'orange', '#7c3aed': 'purple', '#db2777': 'pink', '#0891b2': 'teal', '#111827': 'black' };

/* Layers */
function layerList(): string[] {
  const p = st.project!;
  return [DEFAULT_LAYER, ...(p.layers ?? []).map((l) => l.name).filter((n) => n !== DEFAULT_LAYER)];
}
function layerInfo(name: string) { return st.project!.layers?.find((l) => l.name === name); }
function patchLayer(name: string, patch: { hidden?: boolean; locked?: boolean }) {
  const p = st.project!;
  const ls = [...(p.layers ?? [])];
  const i = ls.findIndex((l) => l.name === name);
  const next = { ...(i >= 0 ? ls[i]! : { name }), ...patch };
  if (!next.hidden) delete next.hidden; if (!next.locked) delete next.locked;
  if (i >= 0) ls[i] = next; else ls.push(next);
  p.layers = ls; persist();
}
function layersPane(): HTMLElement {
  const p = st.project!;
  const counts = new Map<string, number>(); for (const m of p.markups) counts.set(layerName(m), (counts.get(layerName(m)) ?? 0) + 1);
  const active = st.layer || DEFAULT_LAYER;
  const rows = layerList().map((name) => {
    const info = layerInfo(name);
    const row = h('div', { class: `layer${active === name ? ' on' : ''}${info?.hidden ? ' off' : ''}` },
      on(h('button', { class: 'layer-pick', type: 'button', 'aria-pressed': String(active === name), 'data-tip': 'New markups go on this layer' },
        h('span', { class: 'radio', 'aria-hidden': 'true' }), h('b', {}, name), h('small', {}, String(counts.get(name) ?? 0))), 'click', () => { st.layer = name === DEFAULT_LAYER ? '' : name; drawSide(); }),
      iconBtn(info?.hidden ? 'eyeOff' : 'eye', info?.hidden ? `Show ${name}` : `Hide ${name}`, () => { patchLayer(name, { hidden: !info?.hidden }); if (info?.hidden === undefined && st.selected && layerName(sel()!) === name) st.selected = null; drawAll(); drawSide(); }, info?.hidden ? 'dim' : ''),
      iconBtn(info?.locked ? 'lock' : 'unlock', info?.locked ? `Unlock ${name}` : `Lock ${name}`, () => { patchLayer(name, { locked: !info?.locked }); drawSide(); }, info?.locked ? 'warnc' : 'dim'),
      name !== DEFAULT_LAYER ? iconBtn('trash', `Delete layer ${name} (markups move to Default)`, () => {
        commit(p.markups.map((m) => (layerName(m) === name ? { ...m, layer: undefined } : m)));
        p.layers = (p.layers ?? []).filter((l) => l.name !== name); if (st.layer === name) st.layer = '';
        persist(); drawAll(); drawSide();
      }, 'dim') : h('span', { class: 'ib-sp' }));
    return row;
  });
  const add = h('input', { class: 'in', placeholder: 'New layer name', maxlength: 40, 'aria-label': 'New layer name' });
  const doAdd = () => {
    const v = add.value.trim(); if (!v) return;
    if (layerList().includes(v)) { toast('That layer already exists.', 'bad'); return; }
    p.layers = [...(p.layers ?? []), { name: v }]; st.layer = v; persist(); drawSide();
    toast(`Layer "${v}" added. New markups go on it.`);
  };
  on(add, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') doAdd(); });
  const m = sel();
  return h('div', { class: 'side-pane' },
    h('div', { class: 'layers' }, ...rows),
    h('div', { class: 'stamp-add' }, add, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('plus', 15), 'Add'), 'click', doAdd)),
    m ? on(h('button', { class: 'btn ghost xs', type: 'button' }, `Move markup ${m.n} to ${active}`), 'click', () => { update(m.id, { layer: active === DEFAULT_LAYER ? undefined : active }); drawAll(); drawSide(); }) : null,
    h('p', { class: 'small muted' }, 'Hidden layers are not drawn and are left out of the marked PDF. Locked layers cannot be changed.'));
}

/* Bookmarks */
interface OutlineNode { title: string; page: number | null; kids: OutlineNode[] }
const outlineCache = new WeakMap<PDFDocumentProxy, OutlineNode[]>();
async function loadOutline(pdf: PDFDocumentProxy): Promise<OutlineNode[]> {
  if (outlineCache.has(pdf)) return outlineCache.get(pdf)!;
  type O = { title: string; dest: string | unknown[] | null; items: O[] };
  const raw = (await pdf.getOutline().catch(() => null)) as O[] | null;
  const walk = async (xs: O[], depth: number): Promise<OutlineNode[]> => Promise.all(xs.slice(0, 400).map(async (x) => {
    let page: number | null = null;
    try {
      const dest = typeof x.dest === 'string' ? await pdf.getDestination(x.dest) : x.dest;
      const ref = Array.isArray(dest) ? dest[0] : null;
      if (ref && typeof ref === 'object') page = (await pdf.getPageIndex(ref as never)) + 1;
      else if (typeof ref === 'number') page = ref + 1;
    } catch { /* unresolved destination */ }
    return { title: x.title, page, kids: depth < 4 ? await walk(x.items ?? [], depth + 1) : [] };
  }));
  const out = raw ? await walk(raw, 0) : [];
  outlineCache.set(pdf, out);
  return out;
}
function bookmarksPane(): HTMLElement {
  const p = st.project!, pdf = st.pdf!;
  const outlineBox = h('div', { class: 'outline' }, h('p', { class: 'small muted' }, 'Reading bookmarks…'));
  void loadOutline(pdf).then((nodes) => {
    const tree = (xs: OutlineNode[]): HTMLElement => h('ul', {}, ...xs.map((x) => h('li', {},
      on(h('button', { class: 'bm', type: 'button', disabled: !x.page }, h('span', {}, x.title), x.page ? h('small', {}, String(x.page)) : null), 'click', () => { if (x.page) { goPage(x.page); if (phone()) setSheet('none'); } }),
      x.kids.length ? tree(x.kids) : null)));
    outlineBox.replaceChildren(nodes.length ? tree(nodes) : h('p', { class: 'small muted' }, 'This PDF has no bookmarks of its own.'));
  });
  const mine = p.bookmarks ?? [];
  const name = h('input', { class: 'in', placeholder: `Name, e.g. Sheet ${st.page} – Level 2`, maxlength: 80, 'aria-label': 'Bookmark name' });
  const add = () => { p.bookmarks = [...mine, { name: name.value.trim() || `Sheet ${st.page}`, page: st.page }]; persist(); drawSide(); };
  on(name, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') add(); });
  return h('div', { class: 'side-pane' },
    h('section', { class: 'chest-s' }, h('h3', {}, 'My bookmarks'),
      mine.length ? h('ul', { class: 'outline mine' }, ...mine.map((b, i) => h('li', { class: 'bm-row' },
        on(h('button', { class: 'bm', type: 'button' }, h('span', {}, b.name), h('small', {}, String(b.page))), 'click', () => { goPage(b.page); if (phone()) setSheet('none'); }),
        iconBtn('close', `Remove ${b.name}`, () => { p.bookmarks = mine.filter((_, j) => j !== i); persist(); drawSide(); }, 'dim')))) : null,
      h('div', { class: 'stamp-add' }, name, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('plus', 15), 'Add'), 'click', add))),
    h('section', { class: 'chest-s' }, h('h3', {}, 'In the PDF'), outlineBox));
}

/* Search */
const searchCache = new Map<number, TextItem[]>();
let lastSearch: { q: string; hits: TextHit[] } = { q: '', hits: [] };
async function pageText(i: number): Promise<TextItem[]> {
  if (searchCache.has(i)) return searchCache.get(i)!;
  const page = await st.pdf!.getPage(i);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const items: TextItem[] = [];
  for (const it of tc.items as { str?: string; transform: number[]; width: number; height: number }[]) {
    if (!it.str) continue;
    const t = it.transform, m = vp.transform;
    // viewport.transform x item.transform
    const a = m[0]! * t[0]! + m[2]! * t[1]!, b = m[1]! * t[0]! + m[3]! * t[1]!, c = m[0]! * t[2]! + m[2]! * t[3]!, d = m[1]! * t[2]! + m[3]! * t[3]!;
    const e = m[0]! * t[4]! + m[2]! * t[5]! + m[4]!, f = m[1]! * t[4]! + m[3]! * t[5]! + m[5]!;
    const hgt = Math.hypot(c, d) || it.height || 8;
    const horizontal = Math.abs(b) < Math.abs(a);
    items.push(horizontal ? { str: it.str, x: e, y: f - hgt, w: it.width * Math.sign(a || 1), h: hgt } : { str: it.str, x: e - hgt, y: f - it.width, w: hgt, h: it.width });
  }
  searchCache.set(i, items);
  return items;
}
function searchPane(): HTMLElement {
  const q = h('input', { class: 'in search', type: 'search', placeholder: 'Find words on the drawing', 'aria-label': 'Search the drawing text', value: lastSearch.q });
  const out = h('div', { class: 'results' });
  const show = () => {
    const hits = lastSearch.hits;
    if (!lastSearch.q) { out.replaceChildren(h('p', { class: 'small muted' }, 'Searches the text inside the PDF: room names, tags, notes. Scanned drawings have no text to search.')); return; }
    out.replaceChildren(
      h('div', { class: 'res-h' }, h('b', {}, `${hits.length}${hits.length >= 500 ? '+' : ''} found`),
        hits.length ? on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Add a highlight markup on every result' }, icon('highlight', 15), 'Highlight all'), 'click', () => highlightHits(hits)) : null),
      ...hits.slice(0, 300).map((x) => on(h('button', { class: 'res', type: 'button' }, h('small', {}, `Sheet ${x.page}`), h('span', {}, x.context)), 'click', () => showHit(x))));
  };
  const run = async () => {
    const v = q.value.trim();
    if (!v) { lastSearch = { q: '', hits: [] }; show(); return; }
    out.replaceChildren(h('p', { class: 'small muted' }, 'Searching…'));
    const hits: TextHit[] = [];
    const n = st.pdf!.numPages;
    for (let i = 1; i <= n && hits.length < 500; i++) {
      try { hits.push(...searchItems(await pageText(i), v, i, 500 - hits.length)); } catch { /* page without text */ }
    }
    lastSearch = { q: v, hits }; show();
  };
  let t = 0;
  on(q, 'input', () => { clearTimeout(t); t = window.setTimeout(() => void run(), 280); });
  on(q, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { clearTimeout(t); void run(); } });
  show();
  return h('div', { class: 'side-pane' }, q, out);
}
function showHit(x: TextHit) {
  st.flash = x;
  if (phone()) setSheet('none');
  if (x.page !== st.page) goPage(x.page); else drawMarkups();
  requestAnimationFrame(() => scrollTo({ ...GLYPH, kind: 'rect', pts: [[x.x, x.y], [x.x + x.w, x.y + x.h]] }));
  setTimeout(() => { if (st.flash === x) { st.flash = null; drawMarkups(); } }, 2600);
}
function highlightHits(hits: TextHit[]) {
  const p = st.project!; let n = nextNumber(p.markups);
  const add: Markup[] = hits.map((x) => ({ id: newId(), n: n++, kind: 'highlight', page: x.page, pts: [[x.x - 1, x.y - 1], [x.x + x.w + 1, x.y + x.h + 1]], note: `Search: ${lastSearch.q}`,
    color: '#f5d90a', status: 'open', author: st.author, date: today(), source: 'manual', rev: p.rev, ...(st.layer ? { layer: st.layer } : {}) }));
  commit([...p.markups, ...add]); drawAll(); drawSide();
  toast(`Added ${add.length} highlight${add.length === 1 ? '' : 's'}. Undo with Ctrl+Z.`);
}

/* ---------- 2.0 compare: new revision and overlay ---------- */
function compareMenu(): HTMLElement {
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true });
  const item = (ic: IconName, label: string, hint: string, fn: () => void) =>
    on(h('button', { class: 'mi', type: 'button', role: 'menuitem' }, icon(ic, 18), h('span', {}, h('b', {}, label), h('small', {}, hint))), 'click', () => { menu.hidden = true; fn(); });
  menu.append(
    item('compare', 'Open new revision…', 'Carry markups over and cloud what changed', () => void openRevision()),
    item('overlay', 'Overlay another PDF…', 'Red = only in the other PDF, blue = only in this one', () => void pickOverlay()),
    ...(st.project?.fileName === SAMPLE_NAME('P01') ? [item('star', 'Try it: sample revision P02', 'Carries the markups over and clouds the changes', () => {
      void samplePdf('P02').then((b) => applyRevision(b, SAMPLE_NAME('P02'), { carry: true, find: true })).then(() => setOverlay(true));
    })] : []),
    ...(st.prevPdf ? [item('eye', st.overlay ? 'Hide overlay' : 'Show overlay', `Against ${st.prevName}`, () => setOverlay(!st.overlay))] : []));
  const btn = h('button', { class: 'btn ghost sm', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Compare', 'data-tip': 'Compare revisions' }, icon('compare', 17), h('span', { class: 'hide-s' }, 'Compare'));
  on(btn, 'click', (e) => {
    e.stopPropagation();
    const r = btn.getBoundingClientRect();
    menu.style.top = `${r.bottom + 6}px`; menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  on(document, 'click', (e) => { if (!menu.contains(e.target as Node)) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  return h('div', { class: 'menu-wrap' }, btn, menu);
}
async function pickOverlay() {
  const f = await pickFile('application/pdf,.pdf'); if (!f) return;
  if (!isPdf(f)) { toast('Please choose a PDF drawing.', 'bad'); return; }
  setBusy('Opening the other PDF…');
  try {
    const other = await openPdf(new Uint8Array(await f.arrayBuffer()));
    void st.prevPdf?.loadingTask.destroy();
    st.prevPdf = other; st.prevName = guessFromName(f.name).rev || f.name;
    ovCache.clear();
    renderApp();
    setOverlay(true);
  } catch (e) { if (!(e instanceof OpenCancelled)) toast(openProblem(e), 'bad'); } finally { setBusy(null); }
}
const ovCache = new Map<string, ImageData>();
function setOverlay(v: boolean) {
  st.overlay = v && !!st.prevPdf;
  overlayBtn?.classList.toggle('on', st.overlay); overlayBtn?.setAttribute('aria-pressed', String(st.overlay));
  void drawOverlay();
}
async function drawOverlay() {
  if (!ovCanvas) return;
  const hide = (msg?: string) => { ovCanvas.hidden = true; ovLegend.hidden = !msg; if (msg) ovLegend.replaceChildren(h('span', {}, msg), on(h('button', { class: 'linkish', type: 'button' }, 'Close'), 'click', () => setOverlay(false))); };
  if (!st.overlay || !st.prevPdf || !st.pdf) { hide(); return; }
  const prev = st.prevPdf, cur = st.pdf, pg = st.page;
  if (pg > prev.numPages) { hide(`The other PDF has no sheet ${pg}.`); return; }
  const key = `${pg}`;
  let img = ovCache.get(key);
  if (!img) {
    ovLegend.hidden = false; ovLegend.replaceChildren(h('span', {}, 'Building the overlay…'));
    const [pa, pb] = [await prev.getPage(pg), await cur.getPage(pg)];
    const va = pa.getViewport({ scale: 1 }), vb = pb.getViewport({ scale: 1 });
    if (Math.abs(va.width / va.height - vb.width / vb.height) > 0.01) { hide('The two sheets are different shapes, so they cannot be overlaid.'); return; }
    const px = Math.min(2200, Math.round(vb.width * 2));
    const [A, B] = await Promise.all([grayPage(pa, px), grayPage(pb, px)]);
    if (A.w !== B.w || A.h !== B.h) { hide('The two sheets are different sizes.'); return; }
    img = new ImageData(overlayRgba(A.g, B.g, A.w, A.h), A.w, A.h);
    ovCache.set(key, img);
  }
  if (!st.overlay || st.page !== pg || st.prevPdf !== prev) return;
  ovCanvas.width = img.width; ovCanvas.height = img.height;
  ovCanvas.getContext('2d')!.putImageData(img, 0, 0);
  ovCanvas.hidden = false;
  ovLegend.hidden = false;
  ovLegend.replaceChildren(h('i', { class: 'pm-lg r' }), h('span', {}, `Only in ${st.prevName}`), h('i', { class: 'pm-lg b' }), h('span', {}, 'Only in this revision'), h('i', { class: 'pm-lg g' }), h('span', {}, 'Same'),
    on(h('button', { class: 'linkish', type: 'button' }, 'Close'), 'click', () => setOverlay(false)));
}

/* ---------- 2.0 snapshot ---------- */
const SNAP_CSS = '.tagn{fill:#fff;font:700 8px Helvetica,Arial,sans-serif}.qty{font:700 9px Helvetica,Arial,sans-serif;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}.pick,.selbox,.handle{display:none}';
async function snapshot(b: { x: number; y: number; w: number; h: number }) {
  const pdf = st.pdf, p = st.project; if (!pdf || !p) return;
  setBusy('Taking the snapshot…');
  try {
    const page = await pdf.getPage(st.page);
    let sc = Math.min(4, 2000 / Math.max(b.w, b.h));
    if (b.w * b.h * sc * sc > 12e6) sc = Math.sqrt(12e6 / (b.w * b.h));
    const W = Math.max(1, Math.round(b.w * sc)), H = Math.max(1, Math.round(b.h * sc));
    const c = h('canvas', {}); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const vp = page.getViewport({ scale: sc, offsetX: -b.x * sc, offsetY: -b.y * sc });
    await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise;
    const svg = s('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`, width: W, height: H });
    svg.append(s('style', {}, SNAP_CSS));
    const keep = st.selected; st.selected = null;
    const hid = hiddenLayers(p);
    for (const m of p.markups) if (m.page === st.page && !hid.has(layerName(m))) svg.append(markupNode(m));
    st.selected = keep;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    const img = new Image(); img.src = url; await img.decode();
    ctx.drawImage(img, 0, 0, W, H);
    // The picture is saved the way the sheet is turned on screen.
    const t = turn(), out = turnedSize({ w: W, h: H }, t), oc = h('canvas', {}); oc.width = out.w; oc.height = out.h;
    const o = oc.getContext('2d')!; o.translate(out.w / 2, out.h / 2); o.rotate((t * Math.PI) / 180); o.drawImage(c, -W / 2, -H / 2);
    const blob = await new Promise<Blob | null>((r) => oc.toBlob(r, 'image/png'));
    if (!blob) throw new Error('The browser could not make the picture.');
    snapshotDialog(blob, out.w, out.h);
  } catch (e) { toast(`Snapshot failed: ${(e as Error).message}`, 'bad'); } finally { setBusy(null); drawMarkups(); }
}
function snapshotDialog(blob: Blob, W: number, H: number) {
  const url = URL.createObjectURL(blob);
  const canCopy = 'ClipboardItem' in window && !!navigator.clipboard?.write;
  const dlg = h('dialog', { class: 'dlg wide', 'aria-labelledby': 'sn-t' },
    h('h2', { id: 'sn-t' }, 'Snapshot'),
    h('p', { class: 'muted' }, `${W} × ${H} pixels, with the markups. Paste it into an email, a report or a chat.`),
    h('img', { class: 'snap-img', src: url, alt: 'Snapshot of the selected area' }),
    h('div', { class: 'dlg-actions' },
      on(h('button', { class: 'btn ghost', type: 'button' }, 'Close'), 'click', () => dlg.close()),
      canCopy ? on(h('button', { class: 'btn ghost', type: 'button' }, icon('copy', 16), 'Copy'), 'click', async () => {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Snapshot copied. Paste it anywhere.'); } catch { toast('The browser did not allow copying. Use Save instead.', 'bad'); }
      }) : null,
      on(h('button', { class: 'btn primary', type: 'button' }, icon('download', 16), 'Save PNG'), 'click', () => { download(blob, `${baseName()}_sheet${st.page}_snapshot.png`, 'image/png'); })));
  on(dlg, 'close', () => { dlg.remove(); URL.revokeObjectURL(url); });
  document.body.append(dlg); dlg.showModal();
}

/* ---------- 2.0 help and shortcuts ---------- */
function helpDialog() {
  const kb = (k: string, d: string) => h('li', {}, h('kbd', {}, k), h('span', {}, d));
  const dlg = h('dialog', { class: 'dlg wide help', 'aria-labelledby': 'hp-t' },
    h('div', { class: 'help-head' }, h('div', { class: 'help-name' }, brandMark(44), h('h2', { id: 'hp-t' }, `PlanMark ${VERSION}`)), iconBtn('close', 'Close', () => dlg.close())),
    h('h3', {}, 'New in this version'),
    h('ul', { class: 'news-list' }, ...NEW_IN_2.map(([ic, t, d]) => h('li', {}, icon(ic, 17), h('span', {}, h('b', {}, t), ' ', d)))),
    h('h3', {}, 'Tools'),
    h('ul', { class: 'kbds three' }, ...ALL_TOOLS.map((t) => kb(t.key, t.label))),
    h('h3', {}, 'Editing and view'),
    h('ul', { class: 'kbds three' }, kb('Enter', 'Finish shape'), kb('Esc', 'Cancel / deselect'), kb('Backspace', 'Remove last point'), kb('Del', 'Delete markup'),
      kb('Ctrl Z', 'Undo'), kb('Ctrl Y', 'Redo'), kb('Ctrl C / V', 'Copy / paste'), kb('Ctrl D', 'Duplicate'), kb('Arrows', 'Nudge (Shift = 10)'), kb('Shift', 'Straight / 45°'),
      kb('Space', 'Hold to pan'), kb('Ctrl wheel', 'Zoom at cursor'), kb('+ / -', 'Zoom'), kb('0', 'Fit page'), kb('9', 'Fit width'), kb('[', 'Rotate left'), kb(']', 'Rotate right'), kb('PgUp / PgDn', 'Sheets'), kb('?', 'This help')),
    h('h3', {}, 'On a phone or tablet'),
    h('p', { class: 'muted' }, 'Pinch with two fingers to zoom and move. Tap a tool, then tap or drag on the sheet. Panels, Details and Markups open from the bar at the bottom.'),
    h('p', { class: 'small muted' }, 'Your drawings never leave this device. PlanMark is free and open source (MIT).'));
  on(dlg, 'close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}

/* ---------- 2.0 units ---------- */
function toggleUnits() {
  const p = st.project; if (!p) return;
  p.units = getUnits() === 'imperial' ? undefined : 'imperial';
  setUnits(p.units); persist();
  fillScale(); drawAll(); updateStatus(); showHint(); drawSide();
  toast(p.units === 'imperial' ? 'Showing feet and inches. Architectural scales are in the Scale menu.' : 'Showing metric: mm, m and m².');
}

function exportMenu(): HTMLElement {
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true });
  const item = (ic: IconName, label: string, hint: string, fn: () => void) =>
    on(h('button', { class: 'mi', type: 'button', role: 'menuitem' }, icon(ic, 18), h('span', {}, h('b', {}, label), h('small', {}, hint))), 'click', () => { menu.hidden = true; fn(); });
  menu.append(
    item('file', 'Marked PDF…', 'Flattened markups, log page, comments, or editable', exportPdfDialog),
    item('table', 'Excel workbook (.xlsx)', 'Markups list and take-off on two sheets', exportXlsx),
    item('list', 'Summary PDF', 'Markups list and take-off totals, no drawing', () => void exportSummary()),
    item('list', 'Markup log (CSV)', 'One row per markup, for any spreadsheet', exportCsv),
    item('area', 'Take-off (CSV)', 'Totals per group: length, area, volume, count', exportTakeoff),
    item('download', 'Save markups', 'A small file to continue later or share', exportJson),
    item('comment', 'Markups for other PDF programs (.xfdf)', 'Import them there with Import comments / markups', () => void exportXfdf()),
    item('folder', 'Open saved markups', 'A PlanMark .json file or an .xfdf from another program', () => void importJson()));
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
  const setColor = (c: string) => { st.color = c; const x = sel(); if (x && !isLocked(x)) update(x.id, { color: c }); fillAppearance(); drawPanel(); drawDock(); };
  const custom = !(COLORS as readonly string[]).includes(color);
  const pickIn = h('input', { type: 'color', class: 'sw-in', value: color, 'aria-label': 'Any colour' });
  on(pickIn, 'change', () => setColor(pickIn.value.toLowerCase()));
  const picker = h('label', { class: `sw-pick${custom ? ' on' : ''}`, 'data-tip': 'Any colour', ...(custom ? { style: `--c:${color}` } : {}) }, pickIn);
  propColors.replaceChildren(...COLORS.map((c) => {
    const b = h('button', { class: `sw${color === c ? ' on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(color === c), 'aria-label': `Colour ${COLOR_NAME[c] ?? c}`, style: `--c:${c}` });
    on(b, 'click', () => setColor(c));
    return b;
  }), picker);
  // Opacity and text size (2.0)
  const opa = m ? m.opacity ?? 1 : st.opacity;
  const opSel = h('select', { class: 'mini-sel', 'aria-label': 'Opacity', 'data-tip': 'Opacity' }, ...[1, 0.75, 0.5, 0.25].map((v) => h('option', { value: String(v), selected: Math.abs(opa - v) < 0.06 }, `${Math.round(v * 100)}%`)));
  on(opSel, 'change', () => { const v = Number(opSel.value); const x = sel(); if (x && !isLocked(x)) update(x.id, { opacity: v < 1 ? v : undefined }); else st.opacity = v; drawPanel(); });
  const textKind = m ? (m.kind === 'text' || m.kind === 'callout' || !!m.label) : (st.tool === 'text' || st.tool === 'callout' || st.tool === 'cloud-plus');
  const fsv = m ? fsOf(m) : st.fs ?? 11;
  const fsSel = h('select', { class: 'mini-sel', 'aria-label': 'Text size', 'data-tip': 'Text size' }, ...TEXT_SIZES.map((v) => h('option', { value: String(v), selected: v === fsv }, `${v} pt`)));
  on(fsSel, 'change', () => { const v = Number(fsSel.value); const x = sel(); if (x && !isLocked(x)) update(x.id, { fs: v === 11 ? undefined : v }); else st.fs = v === 11 ? undefined : v; drawPanel(); });
  propText.replaceChildren(h('span', { class: 'plabel' }, 'Opacity'), opSel, ...(textKind ? [h('span', { class: 'plabel' }, 'Text'), fsSel] : []));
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
/** A second scale menu, shown inside the Properties panel when a measurement has no scale yet. */
function scalePicker(): HTMLElement {
  const sel = h('select', { class: 'in', 'aria-label': 'Set the drawing scale' }, ...scaleOptions('Choose scale'));
  on(sel, 'change', () => { if (sel.value === 'cal') setTool('calibrate'); else if (sel.value) setScale(scaleFromRatio(Number(sel.value))); });
  return sel;
}
function fillScale() {
  if (!scaleSel) return;
  scaleSel.replaceChildren(...scaleOptions('Not set'));
  scaleSel.classList.toggle('unset', !pageScale());
}
function scaleOptions(none: string): HTMLElement[] {
  const cur = pageScale();
  const label = cur ? ratioLabel(cur) : '';
  const std = RATIOS.find((r) => `1:${r}` === label);
  const ratio = cur ? cur / scaleFromRatio(1) : 0;
  const arch = ARCH_SCALES.find((a) => Math.abs(a.ratio - ratio) / a.ratio < 0.005);
  const metric = h('optgroup', { label: 'Metric' }, ...RATIOS.map((r) => h('option', { value: String(r), selected: std === r }, `1:${r}`)));
  const imperial = h('optgroup', { label: 'Feet and inches' }, ...ARCH_SCALES.map((a) => h('option', { value: String(a.ratio), selected: arch === a }, a.label)));
  return [
    h('option', { value: '', selected: !cur }, none),
    ...(cur && !std && !arch ? [h('option', { value: 'custom', selected: true, disabled: true }, `${label} calibrated`)] : []),
    ...(getUnits() === 'imperial' ? [imperial, metric] : [metric, imperial]),
    h('option', { value: 'cal' }, 'Calibrate…')];
}
function setScale(v: number | undefined, allSheets = false) {
  const p = st.project; if (!p) return;
  const keys = allSheets ? p.pages.map((_, i) => String(i + 1)) : [String(st.page)];
  for (const k of keys) { if (v) p.scales[k] = v; else delete p.scales[k]; }
  persist(); fillScale(); drawAll(); showHint(); updateStatus();
  if (v) toast(`Scale set to ${ratioLabel(v)}${allSheets && p.pages.length > 1 ? ' on all sheets' : ''}.`);
}
function calibrateDialog(a: Pt, b: Pt) {
  const len = h('input', { class: 'in', type: 'number', min: '0', step: 'any', inputmode: 'decimal', id: 'cal-len', required: true, placeholder: getUnits() === 'imperial' ? 'e.g. 20' : 'e.g. 6000' });
  const imp = getUnits() === 'imperial';
  const unit = h('select', { class: 'in', 'aria-label': 'Unit' }, h('option', { value: '1', selected: !imp }, 'mm'), h('option', { value: '1000' }, 'm'), h('option', { value: '304.8', selected: imp }, 'ft'), h('option', { value: '25.4' }, 'in'));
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
  const needScale = ['length', 'area', 'polylength', 'perimeter'].includes(st.tool) && !pageScale();
  const kids: Node[] = [];
  if (cutFor) kids.push(h('span', { class: 'hint-chip', style: '--c:#d97706' }, 'Cutout'), h('span', {}, 'Click round the part to take out.'));
  if (st.preset && st.presetName) kids.push(h('span', { class: 'hint-chip', style: `--c:${st.color}` }, icon('chest', 14), st.presetName));
  if (st.tool === 'stamp' && !sel()) kids.push(h('span', { class: 'hint-chip', style: `--c:${st.color}` }, icon('stamp', 14), stampWording()), h('span', {}, 'Click where it goes.'),
    on(h('button', { class: 'btn ghost xs', type: 'button' }, 'Change wording'), 'click', () => { if (phone()) setSheet('panel'); else showPanel(true); }));
  if (needScale) kids.push(h('span', { class: 'hint-warn' }, 'Scale not set.'), h('span', {}, 'Choose it in the Scale menu or use Calibrate, then measure.'));
  if (multi) {
    kids.push(h('span', {}, multi.kind === 'count' ? `${multi.pts.length} counted` : multi.kind === 'angle' ? `${multi.pts.length} of 3 points` : `${multi.pts.length} point${multi.pts.length === 1 ? '' : 's'}`));
    kids.push(on(h('button', { class: 'btn primary xs', type: 'button' }, 'Finish'), 'click', finishMulti));
    kids.push(on(h('button', { class: 'btn ghost xs', type: 'button' }, 'Cancel'), 'click', () => { cancelMulti(); showHint(); }));
  }
  hintEl.replaceChildren(...kids);
  hintEl.hidden = kids.length === 0 || (kids.length === 1 && !!st.preset && !multi && phone());
  hintEl.classList.toggle('warn', needScale);
  if (statusTool) statusTool.replaceChildren(icon(toolDef(st.tool).icon, 15), h('b', {}, toolDef(st.tool).label), h('span', {}, HINTS[st.tool]));
}
function updateStatus() {
  if (!statusScale) return;
  const sc = pageScale();
  statusScale.textContent = sc ? `Scale ${ratioLabel(sc)}` : 'Scale not set';
  statusScale.classList.toggle('warn', !sc);
  if (unitsBtn) unitsBtn.textContent = getUnits() === 'imperial' ? 'ft-in' : 'Metric';
  if (pageLabel) {
    const n = st.project!.pages.length;
    pageLabel.replaceChildren(h('span', { class: 'pl-w' }, 'Sheet '), `${st.page} / ${n}`);
    appEl?.querySelectorAll<HTMLButtonElement>('.pg-prev').forEach((b) => { b.disabled = st.page <= 1; });
    appEl?.querySelectorAll<HTMLButtonElement>('.pg-next').forEach((b) => { b.disabled = st.page >= n; });
  }
  updateView();
}
function updateView() {
  if (!zoomSel) return;
  const pc = Math.round(st.zoom * 100);
  zoomSel.replaceChildren(h('option', { value: String(pc), selected: true }, `${pc}%`), h('option', { value: 'page' }, 'Fit page'), h('option', { value: 'width' }, 'Fit width'),
    ...ZOOMS.filter((z) => z !== pc).map((z) => h('option', { value: String(z) }, `${z}%`)));
  fitBtns.forEach((b, i) => { const onn = st.fit && st.fitMode === (i ? 'width' : 'page'); b.classList.toggle('on', onn); b.setAttribute('aria-pressed', String(onn)); });
  turnChip.hidden = !turn();
}
function fmtCoord(v: number): string {
  const sc = pageScale();
  if (!sc) return `${Math.round(v)} pt`;
  return getUnits() === 'imperial' ? feetInches(v * sc) : `${((v * sc) / 1000).toFixed(2)} m`;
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
  const need = m.kind === 'count' ? 1 : m.kind === 'polyline' || m.kind === 'polylength' ? 2 : 3;
  if (pts.length < need) {
    drawMarkups(); showHint();
    toast(m.kind === 'count' ? 'Nothing counted.' : m.kind === 'polyline' || m.kind === 'polylength' ? 'Click at least two points.' : m.kind === 'angle' ? 'An angle needs three points: arm, corner, arm.' : 'This shape needs at least three corners.', 'bad');
    return;
  }
  if (cutFor) {
    const id = cutFor; cutFor = null;
    const target = p.markups.find((x) => x.id === id);
    if (target) { commit(p.markups.map((x) => (x.id === id ? { ...x, holes: [...(x.holes ?? []), pts] } : x))); st.selected = id; setTool('select'); drawAll(); toast('Cutout taken off the area.'); }
    return;
  }
  const done = { ...m, pts: m.kind === 'angle' ? m.pts.slice(0, 3) : pts };
  commit([...p.markups, done]);
  st.selected = done.id; drawAll(); showHint();
}
/** 2.1: id of the area that the next polygon is cut out of. */
let cutFor: string | null = null;
function startCutout(m: Markup) {
  setTool('area'); cutFor = m.id; st.page !== m.page && goPage(m.page);
  showHint(); toast(`Click round the part to take out of area ${m.n}. Double-click or Enter to finish.`);
}

/* ---------- copy / paste ---------- */
function pasteCopy(src: Markup, offset = 14) {
  const p = st.project; if (!p) return;
  const m: Markup = { ...src, id: newId(), n: nextNumber(p.markups), page: st.page, date: today(), source: 'manual', rev: p.rev, author: st.author || src.author, pts: move(src, offset, offset).pts, locked: undefined, replies: undefined };
  commit([...p.markups, m]);
  st.selected = m.id; drawAll();
}

/* ---------- page / zoom ---------- */
function pageSize() { const p = st.project!; return p.pages[st.page - 1] ?? { w: 595, h: 842 }; }
const turn = (): Turn => st.turns[st.page] ?? 0;
/** The sheet as it lies on screen, at 100 %. */
const shownSize = () => turnedSize(pageSize(), turn());
function refit() {
  if (!viewer) return;
  const { w, h: hh } = shownSize(), pad = phone() ? 20 : 48;
  const byW = (viewer.clientWidth - pad) / w, byH = (viewer.clientHeight - pad) / hh;
  st.zoom = Math.max(0.05, st.fitMode === 'width' ? byW : Math.min(byW, byH));
  void drawPage();
}
function setFit(mode: 'page' | 'width') { st.fit = true; st.fitMode = mode; refit(); }
const viewCentre = () => { const r = viewer.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as const; };
function zoomBy(f: number) { const [x, y] = viewCentre(); zoomAt(f, x, y); }
function zoomAt(f: number, cx: number, cy: number) {
  const before = st.zoom;
  st.zoom = Math.min(8, Math.max(0.05, st.zoom * f));
  st.fit = false;
  const sr = sheet.getBoundingClientRect();
  const px = (cx - sr.left) / before, py = (cy - sr.top) / before;
  sizeSheet();
  const nr = sheet.getBoundingClientRect();
  viewer.scrollLeft += nr.left + px * st.zoom - cx;
  viewer.scrollTop += nr.top + py * st.zoom - cy;
  void drawPage();
}
/** Turn the view of this sheet. Only the view: markups, quantities and exports stay as they are. */
function turnView(by: 90 | -90 | 0) {
  const [cx, cy] = viewCentre(), mid = toPage({ clientX: cx, clientY: cy });
  const next = by ? addTurn(turn(), by) : 0;
  if (next) st.turns[st.page] = next; else delete st.turns[st.page];
  store.set(turnKey(), JSON.stringify(st.turns));
  if (st.fit) { refit(); return; }
  sizeSheet(); centreOn(mid); void drawPage();
}
function centreOn(p: Pt, behavior: ScrollBehavior = 'auto') {
  const [x, y] = toTurned(p, pageSize(), turn());
  const sr = sheet.getBoundingClientRect(), vr = viewer.getBoundingClientRect();
  viewer.scrollTo({ left: sr.left - vr.left + viewer.scrollLeft + x * st.zoom - viewer.clientWidth / 2, top: sr.top - vr.top + viewer.scrollTop + y * st.zoom - viewer.clientHeight / 2, behavior });
}
const turnKey = () => `pm_turn_${st.project!.fileName}_${st.project!.pages.length}`;
function loadTurns(): Record<number, Turn> {
  const out: Record<number, Turn> = {};
  try { for (const [k, v] of Object.entries(JSON.parse(store.get(turnKey()) ?? '{}') as Record<string, unknown>)) if (v === 90 || v === 180 || v === 270) out[Number(k)] = v; } catch { /* start upright */ }
  return out;
}
function goPage(n: number) {
  const p = st.project!; if (n < 1 || n > p.pages.length) return;
  cancelMulti();
  st.page = n; st.selected = null; hideDetail();
  if (st.flash && st.flash.page !== n) st.flash = null;
  if (st.fit) refit(); else void drawPage();
  drawPanel(); drawDock(); markThumb();
}
/** Resize the sheet to the current zoom (the canvas is stretched until it is drawn again). */
function sizeSheet() {
  const { w, h: hh } = pageSize();
  const t = turn(), d = shownSize(), W = w * st.zoom, H = hh * st.zoom;
  sheet.style.width = `${d.w * st.zoom}px`; sheet.style.height = `${d.h * st.zoom}px`;
  turnEl.style.width = `${W}px`; turnEl.style.height = `${H}px`;
  turnEl.style.transform = t === 90 ? `translate(${H}px,0) rotate(90deg)` : t === 180 ? `translate(${W}px,${H}px) rotate(180deg)` : t === 270 ? `translate(0,${W}px) rotate(270deg)` : '';
  if (detailAt) placeDetail(detailAt);
  canvas.style.width = `${w * st.zoom}px`; canvas.style.height = `${hh * st.zoom}px`;
  if (ovCanvas) { ovCanvas.style.width = `${w * st.zoom}px`; ovCanvas.style.height = `${hh * st.zoom}px`; }
  overlay.setAttribute('viewBox', `0 0 ${w} ${hh}`);
  overlay.setAttribute('width', String(w * st.zoom)); overlay.setAttribute('height', String(hh * st.zoom));
  updateView();
}
/* Big sheets zoomed in: the whole-sheet picture is limited in size, so the part on screen is drawn again, sharp, on top. */
let detailT = 0, detailSeq = 0;
function hideDetail() { detailSeq++; detailAt = null; if (detail) detail.hidden = true; }
function placeDetail(r: Region) {
  detail.style.left = `${r.x * st.zoom}px`; detail.style.top = `${r.y * st.zoom}px`; detail.style.width = `${r.w * st.zoom}px`; detail.style.height = `${r.h * st.zoom}px`;
}
async function drawDetail() {
  const pdf = st.pdf, p = st.project; if (!pdf || !p || !viewer) return;
  const seq = ++detailSeq, size = pageSize(), pg = st.page, z = st.zoom;
  if (!needsDetail(size, z)) { hideDetail(); return; }
  const v = viewer.getBoundingClientRect(), a = toPage({ clientX: v.left - 60, clientY: v.top - 60 }), b = toPage({ clientX: v.right + 60, clientY: v.bottom + 60 });
  const x = Math.max(0, Math.min(a[0], b[0])), y = Math.max(0, Math.min(a[1], b[1]));
  const r: Region = { x, y, w: Math.min(size.w, Math.max(a[0], b[0])) - x, h: Math.min(size.h, Math.max(a[1], b[1])) - y };
  if (r.w < 1 || r.h < 1) return;
  try {
    const out = await renderRegion(await pdf.getPage(pg), r, z, !!p.imported);
    if (!out || seq !== detailSeq || pg !== st.page || pdf !== st.pdf) return;
    detail.width = out.canvas.width; detail.height = out.canvas.height; detail.getContext('2d')!.drawImage(out.canvas, 0, 0);
    detailAt = out.r; placeDetail(out.r); detail.hidden = false;
  } catch (e) { console.error(e); }
}
let drawSeq = 0;
async function drawPage() {
  const pdf = st.pdf; if (!pdf || !sheet) return;
  const seq = ++drawSeq;
  sizeSheet();
  fillScale(); showHint(); updateStatus();
  drawMarkups();
  // While the user keeps zooming, only stretch the current image (instant); draw the sharp page once they pause.
  await new Promise((r) => setTimeout(r, 90));
  if (seq !== drawSeq) return;
  if (st.overlay) void drawOverlay();
  const page = await pdf.getPage(st.page);
  if (seq !== drawSeq) return;
  void drawDetail();
  try { await renderPage(page, canvas, st.zoom, !!st.project?.imported); } catch (e) { console.error(e); }
}
let resizeT = 0;
on(window, 'resize', () => { clearTimeout(resizeT); resizeT = window.setTimeout(() => { if (st.project && st.fit) refit(); }, 150); });

/* ---------- sheet thumbnails (now in the side panel) ---------- */
function markThumb() {
  sideBody?.querySelectorAll<HTMLButtonElement>('.thumb').forEach((b) => b.classList.toggle('on', Number(b.dataset.page) === st.page));
}

/* ---------- markup rendering ---------- */
const sel = () => st.project?.markups.find((m) => m.id === st.selected) ?? null;
const scaleOf = (m: Markup) => st.project?.scales[String(m.page)];

/** Number tags and quantities stay readable when the view is turned. */
const upright = (x: number, y: number): Record<string, string> => (turn() ? { transform: `rotate(${-turn()} ${x} ${y})` } : {});
function markupNode(m: Markup, draft = false): SVGGElement {
  const g = s('g', { class: `mk${m.id === st.selected ? ' sel' : ''}${m.status === 'void' ? ' void' : ''}${draft ? ' draft' : ''}${isLocked(m) ? ' locked' : ''}`, 'data-id': m.id,
    ...(m.opacity && m.opacity < 1 ? { opacity: m.opacity } : {}) });
  const w = strokeOf(m);
  const FS = fsOf(m);
  if (m.kind === 'symbol') {
    g.append(s('path', { d: toSvgD(shapePath(m)), fill: m.fill ? m.color : 'none', 'fill-opacity': 0.14, stroke: m.color, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    const sol = symbolSolid(m); if (sol.length) g.append(s('path', { d: toSvgD(sol), fill: m.color }));
    const t = symbolText(m);
    if (t) g.append(s('text', { x: t.x, y: t.y + t.size * 0.35, 'text-anchor': 'middle', fill: m.color, 'font-size': t.size, 'font-weight': 700, 'font-family': "Helvetica, Arial, 'Noto Naskh Arabic', sans-serif" }, t.text));
    const b = markupBox(m);
    g.append(s('rect', { x: b.x, y: b.y, width: b.w, height: b.h, class: 'pick', fill: 'transparent', stroke: 'none' }));
  } else if (m.kind === 'stamp') {
    const b = stampBox(m);
    g.append(s('path', { d: toSvgD(shapePath(m)), fill: 'rgba(255,255,255,.88)', stroke: m.color, 'stroke-width': w }));
    let y = b.y + 5 * stampScale(m);
    for (const [i, l] of stampLines(m).entries()) {
      y += l.size * 1.1;
      g.append(s('text', { x: b.x + b.w / 2, y, 'text-anchor': 'middle', fill: m.color, 'font-size': l.size, 'font-weight': i === 0 ? 700 : 400, 'font-family': "Helvetica, Arial, 'Noto Naskh Arabic', sans-serif" }, l.text || ' '));
      y += l.size * 0.2;
    }
  } else if (m.kind === 'text') {
    const a = m.pts[0]!;
    const t = s('text', { x: a[0], y: a[1], fill: m.color, 'font-size': FS, 'font-family': "Helvetica, Arial, 'Noto Naskh Arabic', sans-serif" });
    (m.text ?? '').split('\n').forEach((line, i) => t.append(s('tspan', { x: a[0], dy: i === 0 ? 0 : FS * 1.25 }, line || ' ')));
    g.append(t);
  } else if (m.kind === 'highlight') {
    const d = toSvgD(shapePath(m));
    g.append(s('path', { d, fill: m.color, 'fill-opacity': 0.32, stroke: 'none', style: 'mix-blend-mode: multiply' }));
  } else {
    const closed = m.kind === 'area' || m.kind === 'cloud' || m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'polygon' || m.kind === 'perimeter';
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
      const t = s('text', { x: b.x + 6, y: b.y + 4 + FS * 0.85, fill: m.color, 'font-size': FS, 'font-family': "Helvetica, Arial, 'Noto Naskh Arabic', sans-serif" });
      (m.text ?? '').split('\n').forEach((line, i) => t.append(s('tspan', { x: b.x + 6, dy: i === 0 ? 0 : FS * 1.25 }, line || ' ')));
      g.append(t);
    }
    g.append(s('path', { d, class: 'pick', fill: closed || m.kind === 'callout' ? 'transparent' : 'none', stroke: 'transparent', 'stroke-width': 10 }));
  }
  const q = ((m.kind !== 'area' && m.kind !== 'perimeter') || m.pts.length > 2) && !draft ? sheetQuantity(m, scaleOf(m)) : null;
  if (q) {
    const [x, y] = labelAnchor(m);
    g.append(s('text', { x, y, ...upright(x, y), class: `qty${Number.isNaN(q.value) ? ' none' : ''}`, fill: m.color, 'text-anchor': m.kind === 'count' ? 'start' : 'middle', 'font-size': 9 }, q.text));
  }
  if (!draft) {
    const [cx, cy] = tagCenter(m);
    g.append(s('circle', { cx, cy, r: TAG_R, fill: m.color, class: 'tag' }),
      s('text', { x: cx, y: cy + 3, ...upright(cx, cy), 'text-anchor': 'middle', class: 'tagn', 'font-size': String(m.n).length > 2 ? 6.5 : 8 }, String(m.n)));
  }
  if (m.id === st.selected && !draft) {
    const b = markupBox(m);
    g.append(s('rect', { x: b.x - 5, y: b.y - 5, width: b.w + 10, height: b.h + 10, class: 'selbox', 'vector-effect': 'non-scaling-stroke' }));
    const r = 4.5 / Math.max(st.zoom, 0.3);
    handles(m).forEach(([x, y]) => g.append(s('circle', { cx: x, cy: y, r, class: 'handle', 'vector-effect': 'non-scaling-stroke' })));
  }
  return g;
}

/* 29 Nov (smoothness): pointer moves fire faster than the screen refreshes; redraw at most once per frame. */
let rafDraw = 0, rafDraft: Markup | undefined;
function drawSoon(draft?: Markup) {
  rafDraft = draft;
  if (!rafDraw) rafDraw = requestAnimationFrame(() => { rafDraw = 0; drawMarkups(rafDraft); });
}
function drawMarkups(draft?: Markup) {
  if (rafDraw) { cancelAnimationFrame(rafDraw); rafDraw = 0; }   // a direct redraw replaces any pending frame
  if (!overlay || !st.project) return;
  if (!draft && multi) draft = hover && multi.kind !== 'count' ? { ...multi, pts: [...multi.pts, hover] } : multi;
  const hid = hiddenLayers(st.project);
  const ms = st.project.markups.filter((m) => m.page === st.page && !hid.has(layerName(m)));
  const f = st.flash && st.flash.page === st.page ? st.flash : null;
  overlay.replaceChildren(...ms.map((m) => markupNode(m)), ...(draft ? [markupNode(draft, true)] : []),
    ...(f ? [s('rect', { x: f.x - 3, y: f.y - 3, width: f.w + 6, height: f.h + 6, rx: 2, class: 'flash' })] : []));
}
function drawAll() { drawMarkups(); drawPanel(); drawDock(); fillAppearance(); }

/* ---------- live readout next to the cursor ---------- */
function liveText(m: Markup): string {
  if (m.pts.length < 2 && m.kind !== 'count') return '';
  const sc = scaleOf(m);
  const L = (v: number) => (sc ? formatLength(v * sc) : `${Math.round(v)} pt`);
  if (m.kind === 'length' || st.tool === 'calibrate' || m.kind === 'line' || m.kind === 'arrow') return L(pathLength(m.pts));
  if (m.kind === 'polyline' || m.kind === 'polylength') return L(pathLength(m.pts));
  if (m.kind === 'perimeter') return L(pathLength(m.pts, m.pts.length > 2));
  if (m.kind === 'angle') return m.pts.length >= 3 ? `${angleAt(m.pts[0]!, m.pts[1]!, m.pts[2]!).toFixed(1)}°` : L(pathLength(m.pts));
  if (m.kind === 'area' || m.kind === 'polygon' || (m.kind === 'cloud' && m.cloud === 'poly')) {
    if (m.pts.length < 3) return `${m.pts.length - 1 > 0 ? L(pathLength(m.pts)) : ''}`;
    return sc ? `${formatArea(polygonArea(m.pts) * sc * sc)}` : `${Math.round(polygonArea(m.pts))} pt²`;
  }
  if (m.kind === 'count') return `${m.pts.length} nr`;
  if (m.kind === 'cloud' || m.kind === 'rect' || m.kind === 'ellipse' || m.kind === 'highlight' || st.tool === 'snapshot') { const b = boxFrom(m.pts[0]!, m.pts[1]!); return `${L(b.w)} × ${L(b.h)}`; }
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
  const d = shownSize();
  return fromTurned([((e.clientX - r.left) / r.width) * d.w, ((e.clientY - r.top) / r.height) * d.h], pageSize(), turn());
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

  on(overlay, 'dblclick', (e) => {
    if (multi) { e.preventDefault(); finishMulti(); return; }
    const m = sel();
    if (st.tool === 'select' && m?.link && m.link !== st.page) { const to = m.link; goPage(to); toast(`Jumped to sheet ${to}.`); }
  });
  on(overlay, 'pointerleave', () => { statusXY.textContent = '–'; if (!draft && !multi) hideReadout(); });

  on(overlay, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (e.button !== 0 || st.tool === 'pan' || spaceDown || pinching) return;
    const p = toPage(e);
    const proj = st.project!;
    if (st.tool === 'select') {
      const cur = sel();
      if (cur && cur.page === st.page && !isLocked(cur)) {
        const i = handles(cur).findIndex(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= tol() + 2);
        if (i >= 0) { dragging = { id: cur.id, from: p, orig: cur, moved: false, handle: i }; overlay.setPointerCapture(e.pointerId); return; }
      }
      const hid = hiddenLayers(proj), lockL = lockedLayers(proj);
      const target = [...proj.markups].reverse().find((m) => m.page === st.page && !hid.has(layerName(m)) && !lockL.has(layerName(m)) && hit(m, p, tol()));
      st.selected = target?.id ?? null;
      if (target?.link && target.link !== st.page && (e.ctrlKey || e.metaKey)) { goPage(target.link); toast(`Jumped to sheet ${target.link}.`); return; }
      if (target && !isLocked(target)) { dragging = { id: target.id, from: p, orig: target, moved: false, handle: -1 }; overlay.setPointerCapture(e.pointerId); }
      drawAll();
      if (st.side === 'chest' || st.side === 'layers') drawSide();
      return;
    }
    e.preventDefault();
    if (st.layer && lockedLayers(proj).has(st.layer)) { toast(`Layer "${st.layer}" is locked. Unlock it or pick another layer in Layers.`, 'bad'); return; }
    const kind: Kind = toolKind(st.tool);
    const shape: CloudShape = CLOUD_TOOLS[st.tool] ?? 'rect';
    const pr = st.preset ?? {};
    const base: Markup = {
      id: newId(), n: nextNumber(proj.markups), kind, page: st.page, pts: [p, p], note: '', color: st.color, w: st.width,
      status: 'open', author: st.author, date: today(), source: 'manual', rev: proj.rev,
      ...(kind === 'cloud' ? { cloud: shape, arc: st.arc, ...(st.tool === 'cloud-plus' ? { label: true, text: pr.text ?? 'Note' } : {}) } : {}),
      ...((FILLABLE.includes(kind) || kind === 'symbol') && st.fill ? { fill: true } : {}),
      ...(st.dash && kind !== 'highlight' && kind !== 'text' && kind !== 'stamp' ? { dash: true } : {}),
      ...(st.layer ? { layer: st.layer } : {}),
      ...(st.opacity < 1 ? { opacity: st.opacity } : {}),
      ...(st.fs && (kind === 'text' || kind === 'callout' || st.tool === 'cloud-plus') ? { fs: st.fs } : {}),
      ...(kind === 'symbol' ? { symbol: st.symbol, ...(pr.text ? { text: pr.text } : {}) } : {}),
      ...(MEASURE_KINDS.includes(kind) && pr.group ? { group: pr.group } : {}),
      ...(depthLabel(kind) && pr.depth ? { depth: pr.depth } : {}),
    };
    if (isMultiTool(st.tool)) {
      if (!multi) multi = { ...base, pts: [p] };
      else {
        const first = multi.pts[0]!;
        if ((multi.kind === 'area' || multi.kind === 'polygon' || multi.kind === 'cloud' || multi.kind === 'perimeter') && multi.pts.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) <= tol() + 3) { finishMulti(); return; }
        multi = { ...multi, pts: [...multi.pts, e.shiftKey && multi.kind !== 'count' ? snapAngle(multi.pts[multi.pts.length - 1]!, p) : p] };
        if (multi.kind === 'angle' && multi.pts.length >= 3) { finishMulti(); return; }
      }
      showHint(); drawMarkups(); showReadout(multi, e);
      return;
    }
    overlay.setPointerCapture(e.pointerId);
    if (kind === 'callout') { draft = { ...base, text: pr.text ?? 'Note' }; drawMarkups(draft); return; }
    if (kind === 'text' || kind === 'stamp') {
      draft = null;
      const by = st.author ? ` · ${st.author}` : '';
      const m: Markup = { ...base, pts: [p], text: kind === 'text' ? pr.text ?? 'Text' : `${stampWording()}\n${today()}${by}`, ...(kind === 'stamp' && stampSizeFor(pageSize()) ? { fs: stampSizeFor(pageSize()) } : {}) };
      commit([...proj.markups, m]);
      st.selected = m.id; drawAll(); showHint();
      if (kind === 'text') focusField('text');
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
    if (multi) { hover = e.shiftKey && multi.kind !== 'count' && multi.pts.length ? snapAngle(multi.pts[multi.pts.length - 1]!, p) : p; drawSoon(); showReadout(multi.kind !== 'count' ? { ...multi, pts: [...multi.pts, p] } : multi, e); return; }
    if (dragging) {
      const dx = p[0] - dragging.from[0], dy = p[1] - dragging.from[1];
      if (!dragging.moved && Math.hypot(dx, dy) < 2 / st.zoom) return;
      dragging.moved = true;
      const d = dragging, o = d.orig, proj = st.project!;
      const next = d.handle >= 0 ? setPoint(o, d.handle, [o.pts[d.handle]![0] + dx, o.pts[d.handle]![1] + dy]) : move(o, dx, dy);
      proj.markups = proj.markups.map((m) => (m.id === d.id ? next : m));
      drawSoon();
      if (d.handle >= 0) { refreshDetailQty(); showReadout(next, e); }
      return;
    }
    if (!draft) return;
    const straight = e.shiftKey && (draft.kind === 'line' || draft.kind === 'arrow' || draft.kind === 'length' || draft.kind === 'callout' || st.tool === 'calibrate');
    draft = draft.kind === 'pen' ? { ...draft, pts: [...draft.pts, p] } : { ...draft, pts: [draft.pts[0]!, straight ? snapAngle(draft.pts[0]!, p) : p] };
    drawSoon(draft);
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
    if (st.tool === 'snapshot') {
      const b = boxFrom(m.pts[0]!, m.pts[1]!);
      drawMarkups();
      if (Math.max(b.w, b.h) < 8 / st.zoom) { toast('Drag round the area you want to copy.', 'bad'); return; }
      void snapshot(b);
      return;
    }
    if (m.kind === 'symbol') {
      const b = boxFrom(m.pts[0]!, m.pts[1]!);
      const [x, y] = m.pts[0]!; const d = Math.max(14, 30 / Math.max(st.zoom, 0.5));
      if (Math.max(b.w, b.h) < 6 / st.zoom) m = { ...m, pts: [[x - d / 2, y - d / 2], [x + d / 2, y + d / 2]] };
      else { const side = Math.max(b.w, b.h); const a = m.pts[0]!, z = m.pts[1]!; m = { ...m, pts: [a, [a[0] + Math.sign(z[0] - a[0] || 1) * side, a[1] + Math.sign(z[1] - a[1] || 1) * side]] }; }
      commit([...proj.markups, m]);
      st.selected = m.id; drawAll();
      if (symbolDef(m.symbol).text) focusField('text'); else focusField('note');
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
function isLocked(m: Markup): boolean {
  return !!m.locked || (!!st.project && lockedLayers(st.project).has(layerName(m)));
}
function remove(id: string) {
  const p = st.project; if (!p) return;
  const m = p.markups.find((x) => x.id === id);
  if (m && isLocked(m)) { toast(`Markup ${m.n} is locked. Unlock it first.`, 'bad'); return; }
  st.checked.delete(id);
  commit(p.markups.filter((m) => m.id !== id));
  if (st.selected === id) st.selected = null;
  drawAll();
}
function focusField(which: 'note' | 'text') {
  if (phone()) setSheet('panel');
  else if (!st.panelOpen && which === 'text') showPanel(true);
  requestAnimationFrame(() => { const el = panel.querySelector<HTMLTextAreaElement>(`[data-field="${which}"]`); el?.focus(); el?.select(); });
}
function selectMarkup(m: Markup) {
  st.selected = m.id;
  if (phone() && st.sheet === 'dock') setSheet('none');
  if (m.page !== st.page) { st.page = m.page; hideDetail(); markThumb(); if (st.fit) refit(); else void drawPage(); }
  drawAll(); scrollTo(m);
}
function scrollTo(m: Markup) {
  const b = markupBox(m);
  centreOn([b.x + b.w / 2, b.y + b.h / 2], 'smooth');
}

/* ---------- properties panel ---------- */
function myStamps(): string[] {
  try { const v = JSON.parse(store.get('pm_stamps') ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 12) : []; } catch { return []; }
}
/** What the next stamp says: a Tool Chest stamp, else the wording picked in Properties. */
const stampWording = () => (st.preset?.text ?? st.stampText).split('\n')[0]!;
function stampPicker(current: string, color: string, pick: (x: string) => void): HTMLElement {
  const mine = myStamps();
  const add = h('input', { class: 'in', placeholder: 'Your own wording', maxlength: 40, 'aria-label': 'New stamp wording' });
  const save = () => {
    const v = add.value.trim().toUpperCase(); if (!v) return;
    store.set('pm_stamps', JSON.stringify([v, ...mine.filter((x) => x !== v)].slice(0, 12)));
    pick(v);
  };
  on(add, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); save(); } });
  return h('div', { class: 'stamp-wrap' },
    h('div', { class: 'stamp-grid' }, ...[...STAMPS, ...mine].map((x) => on(h('button', { type: 'button', 'aria-pressed': String(x === current), class: `stamp-b${x === current ? ' on' : ''}${mine.includes(x) ? ' mine' : ''}`, style: `--c:${color}` }, x), 'click', () => pick(x)))),
    h('div', { class: 'stamp-add' }, add, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('plus', 15), 'Save'), 'click', save)),
    mine.length ? on(h('button', { class: 'linkish', type: 'button' }, 'Clear my stamps'), 'click', () => { store.set('pm_stamps', '[]'); drawPanel(); }) : null);
}
/** Shown while the Stamp tool is on, before anything is placed. */
function stampPanel(): HTMLElement {
  const signed = () => `${today()}${st.author ? ` · ${st.author}` : ''}`;
  const line = h('small', {}, signed());
  const name = h('input', { class: 'in', id: 'f-sname', value: st.author, placeholder: 'Your name' });
  on(name, 'input', () => { st.author = name.value.trim(); store.set('ink_author', st.author); line.textContent = signed(); });
  return h('div', { class: 'pwrap' },
    section('Next stamp', h('div', { class: 'stamp-show', style: `--c:${st.color}` }, h('b', {}, stampWording()), line),
      h('p', { class: 'small muted' }, 'Pick the wording, then click on the drawing.'),
      stampPicker(stampWording(), st.color, (x) => { st.stampText = x; st.preset = null; st.presetName = ''; drawPanel(); showHint(); })),
    section('Signed by', h('div', { class: 'fld' }, h('label', { for: 'f-sname' }, 'Name on the stamp'), name)));
}
function groupNames(): string[] {
  const seen = new Set<string>();
  for (const m of st.project?.markups ?? []) if (m.group?.trim()) seen.add(m.group.trim());
  return [...seen];
}
function qtyText(m: Markup): { main: string; sub: string; missing: boolean } {
  const q = quantity(m, scaleOf(m)) ?? lineLength(m, scaleOf(m));
  if (!q) return { main: '', sub: '', missing: false };
  if (Number.isNaN(q.value)) return { main: 'Scale not set', sub: 'Choose the scale of this sheet, or calibrate on a known dimension.', missing: true };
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
  const stamping = !m && st.tool === 'stamp';
  panel.replaceChildren(sheetTop(m ? `${KIND_LABEL[m.kind]} ${m.n}` : stamping ? 'Stamp' : 'Drawing details', 'panel'),
    on(h('button', { class: 'panel-open', type: 'button', 'aria-label': 'Show properties' }, icon('prev', 16), h('span', {}, 'Properties')), 'click', () => showPanel(true)),
    h('div', { class: 'pane-h desk-only' }, h('b', {}, 'Properties'), iconBtn('next', 'Hide this panel', () => showPanel(false), 'tip-l')),
    m ? markupPanel(m) : stamping ? stampPanel() : documentPanel());
}

function markupPanel(m: Markup): HTMLElement {
  const area = (field: 'note' | 'text', label: string, value: string, ph: string) => {
    let before = value;
    const t = h('textarea', { class: 'in', rows: field === 'note' ? 4 : 2, 'data-field': field, placeholder: ph, id: `f-${field}`, readonly: field === 'text' && isLocked(m) });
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
    stamp = stampPicker(first, m.color, (x) => { st.stampText = x; update(m.id, { text: [x, ...(m.text ?? '').split('\n').slice(1)].join('\n') }); drawPanel(); drawDock(); });
  }
  let qty: HTMLElement | null = null;
  const plainLine = LINE_KINDS.includes(m.kind);
  if (MEASURE_KINDS.includes(m.kind) || plainLine) {
    const t = qtyText(m);
    const show = h('input', { type: 'checkbox', checked: !!m.showLen, disabled: isLocked(m) });
    on(show, 'change', () => update(m.id, { showLen: show.checked || undefined }));
    qty = h('div', { class: `qty-block${t.missing ? ' missing' : ''}` },
      h('span', { class: 'qty-k' }, plainLine ? 'Length' : KIND_LABEL[m.kind]),
      h('b', { class: 'qty-main' }, t.main), h('span', { class: 'qty-sub' }, t.sub),
      t.missing ? h('div', { class: 'qty-scale' }, scalePicker(), on(h('button', { class: 'btn ghost xs', type: 'button' }, 'Calibrate'), 'click', () => setTool('calibrate'))) : null,
      plainLine && !t.missing ? h('label', { class: 'check' }, show, ' Show length on the drawing') : null);
  }
  // 2.0: symbol picker, layer, lock, comments
  const symPick = m.kind === 'symbol' ? h('div', { class: 'sym-grid small' }, ...SYMBOLS.map((x) => on(h('button', { class: `sym-b${m.symbol === x.id ? ' on' : ''}`, type: 'button', 'data-tip': x.label, 'aria-label': x.label, style: `--c:${m.color}` }, symbolGlyph(x.id, 24)), 'click', () => {
    update(m.id, { symbol: x.id, text: x.text ? (m.symbol && symbolDef(m.symbol).text ? m.text : x.text.def) : undefined }); st.symbol = x.id; drawPanel(); drawDock();
  }))) : null;
  const layerSel = h('select', { class: 'in', id: 'f-layer' }, ...layerList().map((n) => h('option', { value: n, selected: layerName(m) === n }, n)));
  on(layerSel, 'change', () => { update(m.id, { layer: layerSel.value === DEFAULT_LAYER ? undefined : layerSel.value }); drawAll(); if (st.side === 'layers') drawSide(); });
  const replies = m.replies ?? [];
  const reply = h('textarea', { class: 'in', rows: 2, placeholder: 'Write a comment or answer', 'aria-label': 'New comment' });
  const addReply = () => {
    const t = reply.value.trim(); if (!t) return;
    update(m.id, { replies: [...replies, { author: st.author || 'Reviewer', date: today(), text: t }] }); drawPanel(); drawDock();
    requestAnimationFrame(() => panel.querySelector<HTMLTextAreaElement>('.thread textarea')?.focus());
  };
  on(reply, 'keydown', (e) => { const k = e as KeyboardEvent; if (k.key === 'Enter' && (k.ctrlKey || k.metaKey)) { e.preventDefault(); addReply(); } });
  const thread = h('div', { class: 'thread' },
    ...replies.map((r, i) => h('div', { class: 'reply' }, h('div', { class: 'reply-h' }, h('b', {}, r.author || 'Reviewer'), h('small', {}, r.date),
      iconBtn('close', 'Delete comment', () => { update(m.id, { replies: replies.filter((_, j) => j !== i) }); drawPanel(); drawDock(); }, 'dim')), h('p', {}, r.text))),
    reply, h('div', { class: 'prow' }, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('comment', 15), 'Add comment'), 'click', addReply), h('small', { class: 'muted' }, 'Ctrl+Enter')));
  const locked = isLocked(m), layerLocked = !!st.project && lockedLayers(st.project).has(layerName(m));
  let take: HTMLElement | null = null;
  if (MEASURE_KINDS.includes(m.kind) && m.kind !== 'angle') {
    const list = h('datalist', { id: 'pm-groups' }, ...groupNames().map((g) => h('option', { value: g })));
    const grp = h('input', { class: 'in', id: 'f-grp', list: 'pm-groups', value: m.group ?? '', placeholder: 'e.g. Blockwork, Floor tiles', maxlength: 60 });
    on(grp, 'change', () => { update(m.id, { group: grp.value.trim() || undefined }); drawPanel(); drawDock(); });
    const dl = depthLabel(m.kind);
    let dep: HTMLElement | null = null;
    if (dl) {
      const imp = getUnits() === 'imperial', k = imp ? 25.4 : 1;
      const inp = h('input', { class: 'in', id: 'f-dep', type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: m.depth ? String(Math.round((m.depth / k) * 100) / 100) : '', placeholder: m.kind === 'area' ? (imp ? 'e.g. 6 for a slab' : 'e.g. 150 for a slab') : (imp ? 'e.g. 120 for a wall' : 'e.g. 3000 for a wall') });
      on(inp, 'change', () => { const v = Number(inp.value) * k; update(m.id, { depth: v > 0 ? v : undefined }); drawPanel(); drawDock(); });
      dep = h('div', { class: 'fld' }, h('label', { for: 'f-dep' }, `${dl} (${imp ? 'in' : 'mm'})`), inp,
        h('small', { class: 'muted' }, m.kind === 'area' ? 'Area × depth gives the volume, e.g. concrete.' : 'Length × height gives the wall area.'));
    }
    take = section('Take-off', h('div', { class: 'fld' }, h('label', { for: 'f-grp' }, 'Group'), grp, list), dep,
      m.kind === 'area' ? h('div', { class: 'prow' }, on(h('button', { class: 'btn ghost xs', type: 'button', disabled: isLocked(m) }, icon('polygon', 15), 'Add cutout'), 'click', () => startCutout(m)),
        m.holes?.length ? on(h('button', { class: 'linkish', type: 'button' }, `Remove ${m.holes.length} cutout${m.holes.length === 1 ? '' : 's'}`), 'click', () => { update(m.id, { holes: undefined }); drawAll(); }) : null) : null);
  }
  const def = ALL_TOOLS.find((x) => x.t === m.kind) ?? ALL_TOOLS.find((x) => x.t === (m.label ? 'cloud-plus' : m.kind));
  return h('div', { class: 'pwrap' },
    h('div', { class: 'phead' },
      h('span', { class: 'num big', style: `--c:${m.color}` }, String(m.n)),
      h('div', { class: 'phead-t' }, h('b', {}, `${KIND_LABEL[m.kind]} ${m.n}`), h('small', {}, `Sheet ${m.page}${m.rev ? ` · Rev ${m.rev}` : ''} · ${m.date}`)),
      def ? h('span', { class: 'phead-ico', style: `--c:${m.color}` }, icon(def.icon, 18)) : null,
    ),
    h('div', { class: 'pactions' },
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('copy', 15), 'Duplicate'), 'click', () => pasteCopy(m)),
      on(h('button', { class: `btn ghost xs${m.locked ? ' on' : ''}`, type: 'button', disabled: layerLocked, 'aria-pressed': String(!!m.locked), 'data-tip': layerLocked ? 'Its layer is locked' : m.locked ? 'Unlock' : 'Lock against changes' }, icon(locked ? 'lock' : 'unlock', 15), locked ? 'Locked' : 'Lock'), 'click', () => { update(m.id, { locked: !m.locked || undefined }); drawAll(); }),
      on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Save as a tool in the Tool Chest' }, icon('chest', 15), 'Save tool'), 'click', () => saveToChest(m)),
      on(h('button', { class: 'btn ghost xs danger', type: 'button', disabled: locked }, icon('trash', 15), 'Delete'), 'click', () => remove(m.id)),
      h('span', { class: 'grow' }),
      iconBtn('close', 'Deselect  Esc', () => { st.selected = null; drawAll(); })),
    locked ? h('p', { class: 'note-auto' }, layerLocked ? `On the locked layer "${layerName(m)}". Unlock the layer in Layers to change it.` : 'Locked: it cannot be moved, reshaped or deleted.') : null,
    m.source === 'auto' ? h('p', { class: 'note-auto' }, 'Found by Compare. This area is different from the previous revision. Say what changed.') : null,
    qty,
    take,
    symPick ? section('Symbol', symPick) : null,
    stamp ? section('Stamp', stamp) : null,
    m.kind === 'text' || m.kind === 'stamp' || m.kind === 'callout' || m.label || (m.kind === 'symbol' && symbolDef(m.symbol).text) ? area('text', m.kind === 'stamp' ? 'Wording on the sheet' : m.kind === 'symbol' ? 'Text in the symbol' : m.kind === 'callout' || m.label ? 'Note on the sheet' : 'Text on the sheet', m.text ?? (m.kind === 'symbol' ? symbolDef(m.symbol).text?.def ?? '' : ''), 'What to write on the sheet') : null,
    m.kind === 'cloud' ? section('Cloud', h('div', { class: 'prow' }, ...cloudControls())) : null,
    !['text', 'stamp', 'highlight', 'count'].includes(m.kind) ? section('Style', h('div', { class: 'prow' }, ...styleToggles())) : null,
    area('note', 'Description of change', m.note, m.source === 'auto' ? 'What changed here between the revisions?' : 'e.g. Wall built 600 mm east of design'),
    h('div', { class: 'fld' }, h('label', {}, 'Status'), statusSeg),
    h('div', { class: 'row2' }, h('div', { class: 'fld' }, h('label', { for: 'f-by' }, 'Marked by'), by), h('div', { class: 'fld' }, h('label', { for: 'f-layer' }, 'Layer'), layerSel)),
    extraFields(m),
    section(`Comments${replies.length ? ` (${replies.length})` : ''}`, thread));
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
      h('div', { class: 'groups' }, ...groups.map((g) => h('div', { class: 'grp' }, h('b', {}, g.group || 'Not grouped'), h('span', {}, `${g.items} item${g.items === 1 ? '' : 's'}`), h('em', {}, takeoffSummary(g)), g.group ? rateRow(g) : null))),
      costTotal(groups),
      on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'A text box with the totals per group, on this sheet' }, icon('list', 15), 'Put legend on sheet'), 'click', addLegend),
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('download', 15), 'Take-off sheet for Excel'), 'click', exportTakeoff)) : null,
    columnsSection(),
    section('Units',
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Units' }, ...([['metric', 'Metric (m, m²)'], ['imperial', 'Feet and inches']] as const).map(([u, l]) =>
        on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(getUnits() === u), class: `seg-b${getUnits() === u ? ' on' : ''}` }, l), 'click', () => { if (getUnits() !== u) toggleUnits(); })))),
    section('Shortcuts',
      h('ul', { class: 'kbds' }, kb('C', 'Cloud'), kb('M', 'Length'), kb('W', 'Polylength'), kb('G', 'Area'), kb('N', 'Count'), kb('Z', 'Symbol'), kb('Space', 'Hold to pan'), kb('Ctrl D', 'Duplicate'), kb('Del', 'Delete'), kb('?', 'All shortcuts')),
      on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('keyboard', 15), 'All shortcuts'), 'click', helpDialog)),
    h('p', { class: 'small muted pnote' }, 'Pick a markup on the sheet or in the list to edit it.'));
}

/* ---------- 2.1: rates, cost, own columns, links ---------- */
function rateRow(g: { group: string; length: number; area: number; volume: number; count: number }): HTMLElement {
  const p = st.project!;
  const r = p.rates?.[g.group];
  const imp = getUnits() === 'imperial';
  const basis = r?.basis ?? (g.volume ? 'volume' : g.area ? 'area' : g.length ? 'length' : 'count');
  const rate = h('input', { class: 'in rate', type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: r ? String(r.rate) : '', placeholder: 'Rate', 'aria-label': `Rate for ${g.group}` });
  const per = h('select', { class: 'mini-sel', 'aria-label': 'Rate per' }, ...([['length', imp ? 'per ft' : 'per m'], ['area', imp ? 'per ft²' : 'per m²'], ['volume', imp ? 'per ft³' : 'per m³'], ['count', 'per nr']] as const).map(([v, l]) => h('option', { value: v, selected: v === basis }, l)));
  const save = () => {
    const v = Number(rate.value);
    const all = { ...(p.rates ?? {}) };
    if (v > 0) all[g.group] = { rate: v, basis: per.value as 'length' }; else delete all[g.group];
    p.rates = Object.keys(all).length ? all : undefined; persist(); drawPanel();
  };
  on(rate, 'change', save); on(per, 'change', save);
  const cost = r ? rowCost(g, r) : 0;
  return h('div', { class: 'rate-row' }, rate, per, h('b', {}, cost ? `${p.currency ?? ''} ${cost.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim() : ''));
}
function costTotal(groups: { group: string; length: number; area: number; volume: number; count: number }[]): HTMLElement | null {
  const p = st.project!;
  const cur = h('input', { class: 'in cur', value: p.currency ?? '', placeholder: 'Currency', maxlength: 8, 'aria-label': 'Currency' });
  on(cur, 'change', () => { p.currency = cur.value.trim() || undefined; persist(); drawPanel(); });
  const total = groups.reduce((s, g) => s + rowCost(g, p.rates?.[g.group]), 0);
  return h('div', { class: 'cost-total' }, cur, h('span', {}, 'Total'), h('b', {}, `${p.currency ?? ''} ${total.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim()));
}
function addLegend() {
  const p = st.project!;
  const rows = takeoff(p.markups.filter((m) => m.page === st.page), scaleOf).filter((r) => r.group);
  if (!rows.length) { toast('No grouped measurements on this sheet yet.', 'bad'); return; }
  const lines = ['TAKE-OFF', ...rows.map((r) => `${r.group}: ${takeoffSummary(r)}${p.rates?.[r.group] ? ` = ${p.currency ?? ''} ${rowCost(r, p.rates[r.group]).toFixed(2)}`.replace('  ', ' ') : ''}`)];
  const m: Markup = { id: newId(), n: nextNumber(p.markups), kind: 'text', page: st.page, pts: [[40, 60]], text: lines.join(String.fromCharCode(10)), note: 'Take-off legend', color: '#111827',
    status: 'open', author: st.author, date: today(), source: 'manual', rev: p.rev, ...(st.layer ? { layer: st.layer } : {}) };
  commit([...p.markups, m]); st.selected = m.id; drawAll();
  toast('Legend added at the top left. Drag it where you want it.');
}
function columnsSection(): HTMLElement {
  const p = st.project!;
  const cols = p.columns ?? [];
  const add = h('input', { class: 'in', placeholder: 'Column name', maxlength: 40, 'aria-label': 'New column name' });
  const doAdd = () => { const v = add.value.trim(); if (!v || cols.includes(v)) return; p.columns = [...cols, v]; persist(); drawPanel(); drawDock(); };
  on(add, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') doAdd(); });
  return section('Markups list columns',
    cols.length ? h('div', { class: 'chest-acts' }, ...cols.map((c) => h('span', { class: 'col-chip' }, c, iconBtn('close', `Remove column ${c}`, () => { p.columns = cols.filter((x) => x !== c); if (!p.columns.length) p.columns = undefined; persist(); drawPanel(); drawDock(); }, 'dim')))) : h('p', { class: 'small muted' }, 'Add your own columns (trade, RFI number, cost code). They show in the list and in Excel.'),
    h('div', { class: 'stamp-add' }, add, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('plus', 15), 'Add'), 'click', doAdd)));
}
function extraFields(m: Markup): HTMLElement | null {
  const p = st.project!;
  const cols = p.columns ?? [];
  const link = h('select', { class: 'in', id: 'f-link', 'aria-label': 'Link to sheet' }, h('option', { value: '' }, 'No link'),
    ...p.pages.map((_, i) => h('option', { value: String(i + 1), selected: m.link === i + 1 }, `Sheet ${i + 1}${p.sheets?.[i] ? ` · ${p.sheets[i]}` : ''}`)));
  on(link, 'change', () => { update(m.id, { link: link.value ? Number(link.value) : undefined }); drawPanel(); });
  const inputs = cols.map((c) => {
    const i = h('input', { class: 'in', value: m.fields?.[c] ?? '', 'aria-label': c });
    on(i, 'change', () => { const f = { ...(m.fields ?? {}) }; if (i.value.trim()) f[c] = i.value; else delete f[c]; update(m.id, { fields: Object.keys(f).length ? f : undefined }); drawDock(); });
    return h('div', { class: 'fld' }, h('label', {}, c), i);
  });
  return section('More', ...inputs,
    p.pages.length > 1 ? h('div', { class: 'fld' }, h('label', { for: 'f-link' }, 'Link to sheet'), link,
      m.link ? h('div', { class: 'prow' }, on(h('button', { class: 'btn ghost xs', type: 'button' }, icon('next', 15), `Go to sheet ${m.link}`), 'click', () => goPage(m.link!)), h('small', { class: 'muted' }, 'or double-click the markup')) : null) : null);
}

function totals(ms: readonly Markup[]): { length: string; area: string; volume: string; count: string; unscaled: number } {
  const r = takeoff(ms, scaleOf).reduce((a, x) => ({ length: a.length + x.length, area: a.area + x.area, volume: a.volume + x.volume, count: a.count + x.count, unscaled: a.unscaled + x.unscaled }),
    { length: 0, area: 0, volume: 0, count: 0, unscaled: 0 });
  return { length: formatLength(r.length), area: formatArea(r.area), volume: r.volume ? formatVolume(r.volume) : '', count: `${r.count} nr`, unscaled: r.unscaled };
}

/* ---------- markups list (dock) ---------- */
function rowsFor(): Markup[] {
  const p = st.project!;
  const q = st.query.trim().toLowerCase();
  const val = (m: Markup): string | number => {
    switch (st.sort.key) {
      case 'n': return m.n; case 'kind': return KIND_LABEL[m.kind]; case 'page': return m.page;
      case 'note': return describe(m).toLowerCase(); case 'status': return STATUSES.indexOf(m.status);
      case 'author': return m.author.toLowerCase(); case 'date': return m.date;
      case 'qty': { const x = listQuantity(m, scaleOf(m)); return x && !Number.isNaN(x.value) ? x.value : -1; }
    }
  };
  return p.markups
    .filter((m) => st.filter === 'all' || (st.filter === 'open' ? m.status === 'open' : m.page === st.page))
    .filter((m) => (!st.fKind || m.kind === st.fKind) && (!st.fLayer || layerName(m) === st.fLayer) && (!st.fAuthor || (m.author || '–') === st.fAuthor))
    .filter((m) => !q || `${m.n} ${describe(m)} ${m.author} ${KIND_LABEL[m.kind]} ${m.text ?? ''} ${m.group ?? ''} ${layerName(m)} ${(m.replies ?? []).map((r) => r.text).join(' ')}`.toLowerCase().includes(q))
    .sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : a.n - b.n) * st.sort.dir; });
}

function filterSelect(label: string, value: string, opts: [string, string][], set: (v: string) => void): HTMLSelectElement {
  const el = h('select', { class: `mini-sel${value ? ' on' : ''}`, 'aria-label': label }, h('option', { value: '' }, label), ...opts.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
  on(el, 'change', () => { set(el.value); drawDock(); });
  return el;
}

let searchEl: HTMLInputElement | null = null;
function drawDock() {
  if (!dockEl || !st.project) return;
  const p = st.project;
  const rows = rowsFor();
  for (const id of [...st.checked]) if (!p.markups.some((m) => m.id === id)) st.checked.delete(id);
  const focusSearch = document.activeElement === searchEl;
  searchEl = h('input', { class: 'in search', type: 'search', placeholder: 'Search the list', 'aria-label': 'Search markups', value: st.query });
  on(searchEl, 'input', () => { st.query = searchEl!.value; drawDock(); });
  const filters = h('div', { class: 'seg small', role: 'radiogroup', 'aria-label': 'Show' },
    ...(['all', 'open', 'page'] as const).map((f) => on(h('button', { type: 'button', role: 'radio', 'aria-checked': String(st.filter === f), class: `seg-b${st.filter === f ? ' on' : ''}` },
      f === 'all' ? `All ${p.markups.length}` : f === 'open' ? `Open ${p.markups.filter((m) => m.status === 'open').length}` : 'This sheet'), 'click', () => { st.filter = f; drawDock(); })));
  const kinds = KINDS.filter((k) => p.markups.some((m) => m.kind === k));
  const layers = [...new Set(p.markups.map(layerName))];
  const authors = [...new Set(p.markups.map((m) => m.author || '–'))];
  const more = h('div', { class: 'dock-f' },
    filterSelect('Any type', st.fKind, kinds.map((k) => [k, KIND_LABEL[k]]), (v) => { st.fKind = v; }),
    layers.length > 1 || st.fLayer ? filterSelect('Any layer', st.fLayer, layers.map((l) => [l, l]), (v) => { st.fLayer = v; }) : null,
    authors.length > 1 || st.fAuthor ? filterSelect('Anyone', st.fAuthor, authors.map((a) => [a, a]), (v) => { st.fAuthor = v; }) : null,
    st.fKind || st.fLayer || st.fAuthor ? on(h('button', { class: 'linkish', type: 'button' }, 'Clear'), 'click', () => { st.fKind = st.fLayer = st.fAuthor = ''; drawDock(); }) : null);
  const th = (key: SortKey, label: string, cls = '') => {
    const active = st.sort.key === key;
    return h('th', { class: cls, 'aria-sort': active ? (st.sort.dir === 1 ? 'ascending' : 'descending') : 'none' },
      on(h('button', { type: 'button', class: `sort${active ? ' on' : ''}` }, label, active ? h('span', { class: 'dir', 'aria-hidden': 'true' }, st.sort.dir === 1 ? '▲' : '▼') : null), 'click', () => {
        st.sort = { key, dir: active ? (st.sort.dir === 1 ? -1 : 1) : 1 }; drawDock();
      }));
  };
  const hid = hiddenLayers(p);
  const allOn = rows.length > 0 && rows.every((m) => st.checked.has(m.id));
  const checkAll = h('input', { type: 'checkbox', class: 'chk', 'aria-label': 'Select all shown', checked: allOn });
  on(checkAll, 'change', () => { for (const m of rows) { if (checkAll.checked) st.checked.add(m.id); else st.checked.delete(m.id); } drawDock(); });
  const body = h('tbody', {}, ...rows.map((m) => {
    const q = listQuantity(m, scaleOf(m));
    const def = ALL_TOOLS.find((x) => x.t === m.kind) ?? ALL_TOOLS[0]!;
    const ck = h('input', { type: 'checkbox', class: 'chk', 'aria-label': `Select markup ${m.n}`, checked: st.checked.has(m.id) });
    on(ck, 'click', (e) => e.stopPropagation());
    on(ck, 'change', () => { if (ck.checked) st.checked.add(m.id); else st.checked.delete(m.id); drawDock(); });
    const nrep = m.replies?.length ?? 0;
    const tr = h('tr', { 'data-id': m.id, class: `${m.id === st.selected ? 'on' : ''} st-${m.status}${hid.has(layerName(m)) ? ' hid' : ''}`, tabindex: 0 },
      h('td', { class: 'c-ck' }, ck),
      h('td', { class: 'c-n' }, h('span', { class: 'num', style: `--c:${m.color}` }, String(m.n))),
      h('td', { class: 'c-kind' }, h('span', { class: 'kind' }, m.kind === 'symbol' ? symbolGlyph(m.symbol ?? 'north', 15) : icon(def.icon, 15), KIND_LABEL[m.kind]), isLocked(m) ? icon('lock', 12) : null),
      h('td', { class: 'c-page' }, String(m.page)),
      h('td', { class: `c-note${m.note.trim() ? '' : ' empty'}` }, describe(m) || 'No description yet', nrep ? h('span', { class: 'rep-n', title: `${nrep} comment${nrep === 1 ? '' : 's'}` }, icon('comment', 12), String(nrep)) : null),
      h('td', { class: 'c-qty' }, q ? (derived(m, scaleOf(m))?.text ?? (q.unit === 'deg' ? q.text : quantityPlain(q).replace(/ (m|ft)2$/, ' $1²'))) : '', m.group ? h('small', { class: 'grp-tag' }, m.group) : null),
      h('td', { class: 'c-layer' }, layerName(m)),
      ...(p.columns ?? []).map((c) => h('td', { class: 'c-fld' }, m.fields?.[c] ?? '')),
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
      h('thead', {}, h('tr', {}, h('th', { class: 'c-ck' }, checkAll), th('n', '#', 'c-n'), th('kind', 'Type', 'c-kind'), th('page', 'Sheet', 'c-page'), th('note', 'Description of change', 'c-note'), th('qty', 'Quantity', 'c-qty'), h('th', { class: 'c-layer' }, h('span', { class: 'sort' }, 'Layer')), ...(p.columns ?? []).map((c) => h('th', { class: 'c-fld' }, h('span', { class: 'sort' }, c))), th('status', 'Status', 'c-status'), th('author', 'By', 'c-by'), th('date', 'Date', 'c-date'))),
      body,
      h('tfoot', {}, h('tr', {}, h('td', { colspan: 5 }, `${rows.length} shown`), h('td', { class: 'c-qty', colspan: 5 + (p.columns?.length ?? 0) }, [t.length, t.area, t.volume, t.count].filter(Boolean).join(' · '))))))
    : h('div', { class: 'tbl-empty' }, icon('cloud', 26), h('b', {}, p.markups.length ? 'No markups match' : 'No markups yet'),
      h('span', {}, p.markups.length ? 'Change the filter or search.' : 'Pick Cloud (C) and drag round the part that changed. Every markup is numbered and listed here.'));
  // Bulk actions on ticked rows
  const picked = p.markups.filter((m) => st.checked.has(m.id));
  const bulk = picked.length ? h('div', { class: 'bulk' },
    h('b', {}, `${picked.length} selected`),
    ...STATUSES.map((x) => on(h('button', { class: `btn ghost xs s-${x}`, type: 'button' }, STATUS_LABEL[x]), 'click', () => {
      const ids = new Set(picked.filter((m) => !isLocked(m)).map((m) => m.id));
      commit(p.markups.map((m) => (ids.has(m.id) ? { ...m, status: x } : m))); drawAll();
      toast(`${ids.size} markup${ids.size === 1 ? '' : 's'} set to ${STATUS_LABEL[x]}.`);
    })),
    (() => {
      const ls = h('select', { class: 'mini-sel', 'aria-label': 'Move to layer' }, h('option', { value: '' }, 'Move to layer…'), ...layerList().map((n) => h('option', { value: n }, n)));
      on(ls, 'change', () => {
        if (!ls.value) return;
        const ids = new Set(picked.filter((m) => !isLocked(m)).map((m) => m.id)), to = ls.value === DEFAULT_LAYER ? undefined : ls.value;
        commit(p.markups.map((m) => (ids.has(m.id) ? { ...m, layer: to } : m))); drawAll(); if (st.side === 'layers') drawSide();
      });
      return ls;
    })(),
    on(h('button', { class: 'btn ghost xs danger', type: 'button' }, icon('trash', 14), 'Delete'), 'click', () => {
      const del = new Set(picked.filter((m) => !isLocked(m)).map((m) => m.id));
      commit(p.markups.filter((m) => !del.has(m.id))); st.checked.clear(); if (st.selected && del.has(st.selected)) st.selected = null; drawAll();
      toast(`Deleted ${del.size} markup${del.size === 1 ? '' : 's'}${del.size < picked.length ? ' (locked ones were kept)' : ''}. Undo with Ctrl+Z.`);
    }),
    on(h('button', { class: 'linkish', type: 'button' }, 'Clear'), 'click', () => { st.checked.clear(); drawDock(); })) : null;
  const exp = h('div', { class: 'dock-x' },
    on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Excel workbook (.xlsx)' }, icon('table', 15), h('span', { class: 'hide-s' }, 'Excel')), 'click', exportXlsx),
    on(h('button', { class: 'btn ghost xs', type: 'button', 'data-tip': 'Summary PDF' }, icon('file', 15), h('span', { class: 'hide-s' }, 'Summary')), 'click', () => void exportSummary()),
    on(h('button', { class: 'btn ghost xs hide-s', type: 'button', 'data-tip': 'CSV for any spreadsheet' }, 'CSV'), 'click', exportCsv));
  dockEl.replaceChildren(
    sheetTop('Markups', 'dock'),
    h('div', { class: 'dock-h' }, h('b', {}, 'Markups list'), st.dock || phone() ? null : h('span', { class: 'dock-n' }, `${p.markups.length} markup${p.markups.length === 1 ? '' : 's'}, ${p.markups.filter((m) => m.status === 'open').length} open`), filters, more, h('span', { class: 'grow' }), searchEl, exp,
      on(h('button', { class: 'btn ghost xs dock-t', type: 'button', 'aria-expanded': String(st.dock) }, icon('chevron', 15), st.dock ? 'Hide list' : 'Show list'), 'click', () => showDock(!st.dock))),
    ...(bulk ? [bulk] : []),
    table);
  dockEl.classList.toggle('has-bulk', !!bulk);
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
  if (e.key === '?') { e.preventDefault(); helpDialog(); return; }
  if (multi && e.key === 'Enter') { e.preventDefault(); finishMulti(); return; }
  if (multi && e.key === 'Escape') { cancelMulti(); showHint(); return; }
  if (multi && e.key === 'Backspace') { e.preventDefault(); multi = { ...multi, pts: multi.pts.slice(0, -1) }; if (!multi.pts.length) cancelMulti(); drawMarkups(); showHint(); return; }
  if (e.key === 'Escape' && st.preset) { st.preset = null; st.presetName = ''; showHint(); if (st.side === 'chest') drawSide(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected) { e.preventDefault(); remove(st.selected); return; }
  if (e.key === 'Escape') { st.selected = null; if (st.tool === 'calibrate') setTool('select'); drawAll(); return; }
  if (st.selected && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const m = sel(); if (!m || isLocked(m)) return;
    const step = (e.shiftKey ? 10 : 1) / Math.max(st.zoom, 0.25);
    const ax = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, ay = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    // Arrows follow the screen, also when the sheet is turned.
    const z = fromTurned([0, 0], pageSize(), turn()), q = fromTurned([ax, ay], pageSize(), turn()), dx = q[0] - z[0], dy = q[1] - z[1];
    const p = st.project!;
    commit(p.markups.map((x) => (x.id === m.id ? move(x, dx, dy) : x)));
    drawMarkups();
    return;
  }
  if (e.key === '+' || e.key === '=') { zoomBy(1.25); return; }
  if (e.key === '-') { zoomBy(1 / 1.25); return; }
  if (e.key === '0') { setFit('page'); return; }
  if (e.key === '9') { setFit('width'); return; }
  if (e.key === '[') { turnView(-90); return; }
  if (e.key === ']') { turnView(90); return; }
  if (e.key === 'PageDown') { goPage(st.page + 1); return; }
  if (e.key === 'PageUp') { goPage(st.page - 1); return; }
  const t = ALL_TOOLS.find((x) => x.key === e.key.toUpperCase());
  if (t) setTool(t.t);
});
on(document, 'keyup', (ev) => { if ((ev as KeyboardEvent).key === ' ') { spaceDown = false; viewer?.classList.remove('grab'); } });

renderApp();
