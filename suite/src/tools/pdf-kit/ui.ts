/**
 * One professional interface for every one-job PDF tool (merge-pdf, split-pdf, ...).
 * Flow: 1) add files  2) choose options (and pages, where it matters)  3) download, then jump to the next tool.
 * Everything runs in the browser; files are never uploaded.
 */
import { btn, download, field, fmtBytes, h, icon, loadImage, mount, on, pickFiles, shell, toast } from '../../kit/kit';
import { openPdf, renderTo, type PDFDocumentProxy } from '../../kit/pdf';
import * as E from './engine';
import './pdf-kit.css';

export type Mode = 'merge' | 'split' | 'compress' | 'rotate' | 'delete' | 'extract' | 'numbers' | 'watermark'
  | 'jpg2pdf' | 'pdf2jpg' | 'pdf2png' | 'pdf2text' | 'sign' | 'grayscale' | 'crop'
  | 'repair' | 'organize' | 'resize' | 'nup' | 'reverse' | 'blank' | 'meta';

export interface ToolCfg { mode: Mode; slug: string; name: string; tagline: string; title: string; lead: string; action: string }

/* Every tool in the suite lives in catalog.ts (shared with PDF Studio). */
export { PDF_TOOLS } from './catalog';
import { PDF_TOOLS, pdfToolsGrid } from './catalog';

interface Item { id: string; name: string; size: number; bytes: Uint8Array; kind: 'pdf' | 'jpg' | 'png'; pages: number; doc?: PDFDocumentProxy }

const uid = () => Math.random().toString(36).slice(2, 9);
const base = (n: string) => n.replace(/\.[a-z0-9]+$/i, '');

async function toJpeg(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
    return canvasBytes(c, 'image/jpeg', 0.92);
  } finally { URL.revokeObjectURL(url); }
}
async function canvasBytes(c: HTMLCanvasElement, type: string, q?: number): Promise<Uint8Array> {
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  if (!b) throw new Error('Your browser could not create the picture.');
  return new Uint8Array(await b.arrayBuffer());
}

export function runPdfTool(cfg: ToolCfg) {
  const isImageIn = cfg.mode === 'jpg2pdf';
  const multi = cfg.mode === 'merge' || isImageIn;
  const usesPages = ['rotate', 'delete', 'extract', 'split', 'organize'].includes(cfg.mode);
  let order: number[] = [];            // organize: the current page order (0-based)
  const items: Item[] = [];
  const selected = new Set<number>();
  let busy = false;

  /* ---------- layout ---------- */
  const steps = h('ol', { class: 'pk-steps' },
    h('li', { class: 'on', 'data-s': '1' }, h('b', {}, '1'), multi ? 'Add files' : 'Add a file'),
    h('li', { 'data-s': '2' }, h('b', {}, '2'), 'Choose options'),
    h('li', { 'data-s': '3' }, h('b', {}, '3'), 'Download'));
  const accept = isImageIn ? 'image/*' : 'application/pdf,.pdf';
  const drop = h('label', { class: 'pk-drop', tabindex: 0 },
    h('span', { class: 'pk-drop-ico' }, icon('upload', 30)),
    h('b', {}, isImageIn ? 'Choose pictures' : multi ? 'Choose PDF files' : 'Choose a PDF file'),
    h('span', {}, `or drop ${isImageIn ? 'JPG / PNG pictures' : multi ? 'PDFs' : 'it'} here`),
    h('small', {}, icon('lock', 13), ' Stays on your device. Nothing is uploaded.'));
  const listEl = h('div', { class: 'pk-files' });
  const pagesEl = h('div', { class: 'pk-pages' });
  const optsEl = h('div', { class: 'pk-opts' });
  const goBtn = btn([icon('check', 18), cfg.action], () => void run(), 'primary pk-go');
  const busyEl = h('div', { class: 'pk-busy', hidden: true }, h('span', { class: 'pk-spin' }), h('b', {}), h('div', { class: 'pk-bar' }, h('i', {})));
  const resultEl = h('div', { class: 'pk-result', hidden: true });
  const work = h('div', { class: 'pk-work', hidden: true },
    h('div', { class: 'pk-main' }, listEl, pagesEl),
    h('aside', { class: 'pk-side' }, h('h3', {}, 'Options'), optsEl, goBtn,
      h('p', { class: 'pk-safe' }, icon('lock', 14), ' Done on your device')));
  const allTools = pdfToolsGrid(cfg.slug);

  const freeStrip = h('ul', { class: 'pk-free', 'aria-label': 'Always free' },
    ...['100% free, no paid plan', 'No sign-up', 'No watermark added', 'No file limits', 'Files never leave your device']
      .map((t) => h('li', {}, icon('check', 14), t)));
  const setStep = (n: number) => steps.querySelectorAll('li').forEach((li) => li.classList.toggle('on', Number(li.dataset.s) <= n));

  const handle = async (files: File[]) => {
    if (!files.length || busy) return;
    if (!multi) { items.length = 0; selected.clear(); }
    setBusy(`Opening ${files.length} file${files.length > 1 ? 's' : ''}…`);
    for (const f of files) {
      try {
        let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
        let kind: Item['kind'];
        if (isImageIn) {
          if (bytes[0] === 0x89 && bytes[1] === 0x50) kind = 'png';
          else if (bytes[0] === 0xff && bytes[1] === 0xd8) kind = 'jpg';
          else if (f.type.startsWith('image/')) { bytes = await toJpeg(f); kind = 'jpg'; }
          else { toast(`${f.name} is not a picture.`, 'bad'); continue; }
          items.push({ id: uid(), name: f.name, size: f.size, bytes, kind, pages: 1 });
        } else if (cfg.mode === 'repair') {
          // a damaged file may not even start with %PDF or open in pdf.js: accept it anyway and try our best on Repair
          let doc: PDFDocumentProxy | undefined;
          try { doc = await openPdf(bytes); } catch { doc = undefined; }
          items.push({ id: uid(), name: f.name, size: f.size, bytes, kind: 'pdf', pages: doc?.numPages ?? 0, doc });
        } else {
          if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) { toast(`${f.name} is not a PDF. If it is a damaged PDF, try Repair PDF.`, 'bad'); continue; }
          const doc = await openPdf(bytes);
          items.push({ id: uid(), name: f.name, size: f.size, bytes, kind: 'pdf', pages: doc.numPages, doc });
          if (cfg.mode === 'organize') order = Array.from({ length: doc.numPages }, (_, i) => i);
        }
        if (!multi) break;
      } catch (e) { toast(`${f.name}: ${(e as Error).message || 'could not be opened.'}`, 'bad'); }
    }
    setBusy(null);
    resultEl.hidden = true;
    if (items.length) { drop.classList.add('small'); work.hidden = false; setStep(2); }
    renderList(); renderOpts(); void renderPages();
  };
  on(drop, 'click', async (e) => { e.preventDefault(); void handle(await pickFiles(accept, multi)); });
  on(drop, 'keydown', async (e) => { if ((e as KeyboardEvent).key === 'Enter') void handle(await pickFiles(accept, multi)); });
  on(drop, 'dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  on(drop, 'dragleave', () => drop.classList.remove('over'));
  on(drop, 'drop', (e) => { e.preventDefault(); drop.classList.remove('over'); void handle([...((e as DragEvent).dataTransfer?.files ?? [])]); });

  /* ---------- file list ---------- */
  function renderList() {
    listEl.replaceChildren(...items.map((it, i) => {
      const thumb = h('canvas', { class: 'pk-thumb' });
      if (it.doc) void it.doc.getPage(1).then((p) => renderTo(p, thumb, 56));
      else { const u = URL.createObjectURL(new Blob([it.bytes as BlobPart])); void loadImage(u).then((im) => { thumb.width = 56; thumb.height = Math.round(56 * im.naturalHeight / im.naturalWidth); thumb.getContext('2d')!.drawImage(im, 0, 0, thumb.width, thumb.height); URL.revokeObjectURL(u); }); }
      const row = h('div', { class: 'pk-file', draggable: multi ? 'true' : undefined, 'data-i': i }, multi ? h('span', { class: 'pk-grip', 'aria-hidden': 'true', title: 'Drag to reorder' }, '⋮⋮') : null, thumb,
        h('div', { class: 'pk-fmeta' }, h('b', {}, it.name), h('small', {}, `${it.kind === 'pdf' ? (it.pages ? `${it.pages} page${it.pages > 1 ? 's' : ''} · ` : 'Damaged or unreadable · ') : ''}${fmtBytes(it.size)}`)),
        multi ? h('span', { class: 'pk-fbtns' },
          btn(icon('left', 16), () => { if (i > 0) { [items[i - 1], items[i]] = [items[i]!, items[i - 1]!]; renderList(); } }, 'icon sm', { 'aria-label': 'Move up', title: 'Move up', disabled: i === 0 }),
          btn(icon('right', 16), () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i]!, items[i + 1]!]; renderList(); } }, 'icon sm', { 'aria-label': 'Move down', title: 'Move down', disabled: i === items.length - 1 })) : null,
        btn(icon('close', 16), () => { items.splice(i, 1); selected.clear(); if (!items.length) reset(); else { renderList(); void renderPages(); } }, 'icon sm', { 'aria-label': 'Remove', title: 'Remove' }));
      if (multi) sortable(row, i, (from, to) => { const [x] = items.splice(from, 1); items.splice(to, 0, x!); renderList(); });
      return row;
    }), multi ? btn([icon('plus', 16), isImageIn ? 'Add more pictures' : 'Add more PDFs'], async () => void handle(await pickFiles(accept, true)), 'ghost sm pk-more') : '');
  }

  /* drag-to-reorder for file rows and page cards (HTML5 drag and drop) */
  let dragFrom = -1;
  function sortable(el: HTMLElement, index: number, move: (from: number, to: number) => void) {
    el.setAttribute('draggable', 'true');
    on(el, 'dragstart', (e) => { dragFrom = index; el.classList.add('dragging'); (e as DragEvent).dataTransfer?.setData('text/plain', String(index)); });
    on(el, 'dragend', () => { el.classList.remove('dragging'); dragFrom = -1; });
    on(el, 'dragover', (e) => { if (dragFrom < 0) return; e.preventDefault(); e.stopPropagation(); el.classList.add('drop-target'); });
    on(el, 'dragleave', () => el.classList.remove('drop-target'));
    on(el, 'drop', (e) => { if (dragFrom < 0) return; e.preventDefault(); e.stopPropagation(); el.classList.remove('drop-target'); if (dragFrom !== index) move(dragFrom, index); dragFrom = -1; });
  }

  /* ---------- page picker (rotate / delete / extract / split / organize) ---------- */
  let pageGen = 0;
  async function renderPages() {
    pagesEl.replaceChildren();
    const it = items[0];
    if (!usesPages || !it?.doc) return;
    const gen = ++pageGen;
    const hint = cfg.mode === 'delete' ? 'Click the pages to remove.' : cfg.mode === 'extract' ? 'Click the pages to keep in the new file.' : cfg.mode === 'rotate' ? 'Click pages to rotate only those, or leave all unselected to rotate every page.' : cfg.mode === 'organize' ? 'Drag the pages into the order you want.' : 'Pages in this file.';
    const grid = h('div', { class: 'pk-grid' });
    if (cfg.mode === 'organize') {
      pagesEl.append(h('div', { class: 'pk-pages-h' }, h('b', {}, `${it.pages} pages`), h('span', {}, hint),
        h('span', { class: 'pk-sel' }, btn('Reverse', () => { order.reverse(); void renderPages(); }, 'ghost sm'), btn('Reset', () => { order = Array.from({ length: it.pages }, (_, i) => i); void renderPages(); }, 'ghost sm'))), grid);
      const cards = order.map((pg, pos) => {
        const cell = h('div', { class: 'pk-page org', 'aria-label': `Page ${pg + 1}` }, h('canvas', {}), h('span', {}, String(pg + 1)));
        sortable(cell, pos, (from, to) => { const [x] = order.splice(from, 1); order.splice(to, 0, x!); void renderPages(); });
        grid.append(cell); return cell;
      });
      for (let k = 0; k < cards.length; k++) {
        if (gen !== pageGen) return;
        try { await renderTo(await it.doc.getPage(order[k]! + 1), cards[k]!.querySelector('canvas')!, 108); } catch { /* skip */ }
      }
      return;
    }
    pagesEl.append(h('div', { class: 'pk-pages-h' }, h('b', {}, `${it.pages} pages`), h('span', {}, hint),
      cfg.mode !== 'split' ? h('span', { class: 'pk-sel' }, btn('Select all', () => { for (let i = 0; i < it.pages; i++) selected.add(i); mark(); }, 'ghost sm'), btn('Clear', () => { selected.clear(); mark(); }, 'ghost sm')) : ''), grid);
    const cells: HTMLElement[] = [];
    const mark = () => { cells.forEach((c, i) => c.classList.toggle('sel', selected.has(i))); syncRange(); };
    for (let i = 0; i < Math.min(it.pages, 300); i++) {
      const cv = h('canvas', {});
      const cell = h('button', { class: 'pk-page', type: 'button', 'aria-label': `Page ${i + 1}` }, cv, h('span', {}, String(i + 1)));
      if (cfg.mode !== 'split') on(cell, 'click', () => { selected.has(i) ? selected.delete(i) : selected.add(i); mark(); });
      cells.push(cell); grid.append(cell);
    }
    mark();
    for (let i = 0; i < cells.length; i++) {
      if (gen !== pageGen) return;
      try { await renderTo(await it.doc.getPage(i + 1), cells[i]!.querySelector('canvas')!, 108); } catch { /* skip */ }
    }
  }

  /* ---------- options per tool ---------- */
  const inp = (attrs: Record<string, string | number>) => h('input', attrs);
  const sel = (opts: [string, string][], v: string) => h('select', {}, ...opts.map(([val, label]) => h('option', { value: val, selected: val === v }, label)));
  const O: Record<string, HTMLInputElement | HTMLSelectElement> = {};
  let rangeInput: HTMLInputElement | null = null;
  function syncRange() {
    if (!rangeInput) return;
    rangeInput.value = [...selected].sort((a, b) => a - b).map((i) => i + 1).join(', ');
  }
  let sigPad: { png: () => Promise<Uint8Array | null> } | null = null;

  function renderOpts() {
    optsEl.replaceChildren();
    rangeInput = null;
    const add = (label: string, el: HTMLElement, hint?: string) => optsEl.append(field(label, el, hint));
    const it = items[0];
    switch (cfg.mode) {
      case 'merge': optsEl.append(h('p', { class: 'pk-note' }, 'Files are joined in the order shown. Use the arrows to change it.')); break;
      case 'split':
        add('How to split', O.how = sel([['each', 'Every page as its own PDF'], ['every', 'Every N pages'], ['groups', 'Custom ranges']], 'each'));
        add('Pages per file', O.n = inp({ type: 'number', min: 1, value: 2 }), 'For "Every N pages".');
        add('Ranges', O.groups = inp({ type: 'text', placeholder: '1-3, 4-6, 7' }), 'For "Custom ranges". Each range becomes one file.');
        break;
      case 'compress':
        add('Compression', O.level = sel([['low', 'Strong: smallest file'], ['med', 'Balanced (recommended)'], ['high', 'Light: best quality']], 'med'));
        optsEl.append(h('p', { class: 'pk-note' }, 'Pages are re-saved as images, which shrinks scans a lot. Text in the result cannot be selected.'));
        break;
      case 'rotate': add('Turn by', O.by = sel([['90', '90° right'], ['180', '180°'], ['270', '90° left']], '90')); break;
      case 'delete': case 'extract':
        add(cfg.mode === 'delete' ? 'Pages to remove' : 'Pages to keep', rangeInput = inp({ type: 'text', placeholder: 'e.g. 1, 3-5' }) as HTMLInputElement, 'Click the pages, or type them.');
        on(rangeInput, 'change', () => { try { selected.clear(); E.parsePages(rangeInput!.value, it?.pages ?? 0).forEach((i) => selected.add(i)); void renderPages(); } catch (e) { toast((e as Error).message, 'bad'); } });
        break;
      case 'numbers':
        add('Format', O.style = sel([['n-of-N', 'Page 1 of 9'], ['page-n', 'Page 1'], ['n', '1']], 'n-of-N'));
        add('Position', O.pos = sel([['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['top-left', 'Top left']], 'bottom-center'));
        add('Start at', O.start = inp({ type: 'number', min: 0, value: 1 }));
        add('Text size', O.size = inp({ type: 'number', min: 6, max: 24, value: 10 }));
        add('Cover page', O.skip = sel([['no', 'Number every page'], ['yes', 'Skip the first page']], 'no'));
        break;
      case 'watermark':
        add('Text', O.text = inp({ type: 'text', value: 'CONFIDENTIAL', maxlength: 60 }));
        add('Layout', O.layout = sel([['diagonal', 'Diagonal, across the page'], ['center', 'Centre'], ['top', 'Top line'], ['bottom', 'Bottom line']], 'diagonal'));
        add('Colour', O.color = inp({ type: 'color', value: '#d22b3c' }));
        add('Opacity', O.op = inp({ type: 'range', min: 5, max: 100, value: 25 }));
        break;
      case 'jpg2pdf':
        add('Page size', O.paper = sel([['a4', 'A4'], ['letter', 'US Letter'], ['fit', 'Same as the picture']], 'a4'));
        add('Orientation', O.orient = sel([['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], 'auto'));
        add('Margin', O.margin = sel([['0', 'None'], ['20', 'Small'], ['40', 'Large']], '20'));
        break;
      case 'pdf2jpg': case 'pdf2png':
        add('Quality', O.dpi = sel([['100', 'Screen (100 dpi)'], ['150', 'Standard (150 dpi)'], ['220', 'High (220 dpi)']], '150'));
        add('Pages', O.pages = inp({ type: 'text', placeholder: 'All pages, or e.g. 1-3' }));
        break;
      case 'pdf2text': optsEl.append(h('p', { class: 'pk-note' }, 'Copies the text layer of each page into a .txt file. Scanned pages have no text layer; use Urdu OCR for scans.')); break;
      case 'grayscale': add('Quality', O.dpi = sel([['110', 'Smaller file'], ['150', 'Balanced'], ['200', 'Sharper']], '150')); break;
      case 'crop':
        add('Top (mm)', O.t = inp({ type: 'number', min: 0, value: 10 })); add('Bottom (mm)', O.b = inp({ type: 'number', min: 0, value: 10 }));
        add('Left (mm)', O.l = inp({ type: 'number', min: 0, value: 10 })); add('Right (mm)', O.r = inp({ type: 'number', min: 0, value: 10 }));
        break;
      case 'repair': optsEl.append(h('p', { class: 'pk-note' }, it && !it.pages
        ? 'This file could not be opened normally. Repair will try to rebuild it; if the structure is too damaged, there may be nothing left to save.'
        : 'Repair rebuilds the file structure (cross-reference table and objects). If that is not enough, the pages are re-drawn into a clean new PDF.')); break;
      case 'organize': optsEl.append(h('p', { class: 'pk-note' }, 'Drag pages in the grid to change their order, then save.')); break;
      case 'resize':
        add('Paper size', O.paper = sel([['a4', 'A4 (210 × 297 mm)'], ['letter', 'US Letter'], ['a3', 'A3'], ['legal', 'US Legal']], 'a4'));
        add('Orientation', O.orient = sel([['auto', 'Keep each page\'s direction'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], 'auto'));
        break;
      case 'nup': add('Pages per sheet', O.per = sel([['2', '2 pages side by side'], ['4', '4 pages in a grid']], '2')); add('Sheet size', O.paper = sel([['a4', 'A4'], ['letter', 'US Letter'], ['a3', 'A3']], 'a4')); break;
      case 'reverse': optsEl.append(h('p', { class: 'pk-note' }, 'The last page becomes the first. Handy for scans fed in the wrong order.')); break;
      case 'blank':
        add('Where', O.where = sel([['end', 'At the end'], ['start', 'At the start'], ['after', 'After a page'], ['every', 'After every page']], 'end'));
        add('After page', O.after = inp({ type: 'number', min: 1, value: 1 }), 'For "After a page".');
        add('How many blank pages', O.count = inp({ type: 'number', min: 1, max: 50, value: 1 }));
        break;
      case 'meta': {
        add('Title', O.title = inp({ type: 'text', maxlength: 200 })); add('Author', O.author = inp({ type: 'text', maxlength: 120 }));
        add('Subject', O.subject = inp({ type: 'text', maxlength: 200 })); add('Keywords', O.keywords = inp({ type: 'text', maxlength: 300 }), 'Separate with commas.');
        if (it) void E.readMeta(it.bytes).then((m) => { O.title!.value = m.title; O.author!.value = m.author; O.subject!.value = m.subject; O.keywords!.value = m.keywords; }).catch(() => {});
        break;
      }
      case 'sign': {
        const pad = h('canvas', { class: 'pk-pad', width: 560, height: 200 });
        const x = pad.getContext('2d')!;
        let drawing = false, drawn = false;
        const pos = (e: PointerEvent) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height] as const; };
        x.lineWidth = 3.2; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#0b2a6f';
        on(pad, 'pointerdown', (e) => { const p = pos(e as PointerEvent); drawing = true; drawn = true; x.beginPath(); x.moveTo(p[0], p[1]); pad.setPointerCapture((e as PointerEvent).pointerId); });
        on(pad, 'pointermove', (e) => { if (!drawing) return; const p = pos(e as PointerEvent); x.lineTo(p[0], p[1]); x.stroke(); });
        on(pad, 'pointerup', () => { drawing = false; });
        const typed = inp({ type: 'text', placeholder: 'Or type your name' }) as HTMLInputElement;
        on(typed, 'input', () => { x.clearRect(0, 0, pad.width, pad.height); drawn = !!typed.value.trim(); x.fillStyle = '#0b2a6f'; x.font = 'italic 64px "Segoe Script", "Brush Script MT", "Snell Roundhand", cursive'; x.textBaseline = 'middle'; x.fillText(typed.value, 20, pad.height / 2); });
        optsEl.append(h('div', { class: 'pk-padwrap' }, h('b', {}, 'Your signature'), pad, h('div', { class: 'pk-padbtns' }, typed, btn('Clear', () => { x.clearRect(0, 0, pad.width, pad.height); typed.value = ''; drawn = false; }, 'ghost sm'))));
        add('Put it on', O.where = sel([['last', 'Last page'], ['first', 'First page'], ['all', 'Every page']], 'last'));
        add('Position', O.pos = sel([['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom centre'], ['top-right', 'Top right']], 'bottom-right'));
        add('Size', O.w = inp({ type: 'range', min: 10, max: 45, value: 22 }));
        add('Date under it', O.date = sel([['yes', 'Add today\'s date'], ['no', 'No date']], 'yes'));
        sigPad = { png: async () => (drawn ? canvasBytes(pad, 'image/png') : null) };
        break;
      }
    }
  }

  /* ---------- running ---------- */
  function setBusy(msg: string | null, pct?: number) {
    busy = !!msg; busyEl.hidden = !msg; goBtn.disabled = !!msg;
    if (msg) busyEl.querySelector('b')!.textContent = msg;
    (busyEl.querySelector('.pk-bar i') as HTMLElement).style.width = `${Math.round((pct ?? 0) * 100)}%`;
    busyEl.classList.toggle('det', pct !== undefined);
  }

  async function renderPagesAsJpeg(doc: PDFDocumentProxy, dpi: number, quality: number, gray: boolean) {
    const out: { jpeg: Uint8Array; w: number; h: number }[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      setBusy(`Page ${i} of ${doc.numPages}…`, (i - 1) / doc.numPages);
      const page = await doc.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: dpi / 72 });
      const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
      const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise;
      if (gray) { const d = x.getImageData(0, 0, c.width, c.height), a = d.data; for (let k = 0; k < a.length; k += 4) { const y = 0.299 * a[k]! + 0.587 * a[k + 1]! + 0.114 * a[k + 2]!; a[k] = a[k + 1] = a[k + 2] = y; } x.putImageData(d, 0, 0); }
      out.push({ jpeg: await canvasBytes(c, 'image/jpeg', quality), w: vp1.width, h: vp1.height });
      c.width = c.height = 0;
    }
    return out;
  }

  async function run() {
    if (busy || !items.length) return;
    const it = items[0]!;
    try {
      let files: { name: string; bytes: Uint8Array; type: string }[] = [];
      const pdf = (bytes: Uint8Array, suffix: string) => ({ name: `${base(it.name)}-${suffix}.pdf`, bytes, type: 'application/pdf' });
      setBusy('Working…');
      switch (cfg.mode) {
        case 'merge': files = [{ name: 'merged.pdf', bytes: await E.merge(items.map((x) => x.bytes)), type: 'application/pdf' }]; break;
        case 'split': {
          const how = O.how!.value === 'every' ? { mode: 'every' as const, n: Number(O.n!.value) || 1 } : O.how!.value === 'groups' ? { mode: 'groups' as const, text: O.groups!.value } : { mode: 'each' as const };
          const parts = await E.split(it.bytes, how);
          files = parts.map((b, i) => ({ name: `${base(it.name)}-part-${String(i + 1).padStart(2, '0')}.pdf`, bytes: b, type: 'application/pdf' }));
          break;
        }
        case 'compress': {
          const lv = O.level!.value, dpi = lv === 'low' ? 72 : lv === 'med' ? 110 : 150, q = lv === 'low' ? 0.5 : lv === 'med' ? 0.65 : 0.8;
          files = [pdf(await E.pdfFromPageImages(await renderPagesAsJpeg(it.doc!, dpi, q, false), 'Compress PDF'), 'compressed')];
          break;
        }
        case 'rotate': files = [pdf(await E.rotate(it.bytes, Number(O.by!.value) as 90 | 180 | 270, [...selected]), 'rotated')]; break;
        case 'delete': if (!selected.size) throw new Error('Choose the pages to remove.'); files = [pdf(await E.removePages(it.bytes, [...selected]), 'edited')]; break;
        case 'extract': if (!selected.size) throw new Error('Choose the pages to keep.'); files = [pdf(await E.pick(it.bytes, [...selected].sort((a, b) => a - b), 'Extract PDF pages'), 'pages')]; break;
        case 'numbers': files = [pdf(await E.pageNumbers(it.bytes, { style: O.style!.value as 'n', pos: O.pos!.value as E.Corner, start: Number(O.start!.value) || 1, size: Number(O.size!.value) || 10, skipFirst: O.skip!.value === 'yes' }), 'numbered')]; break;
        case 'watermark': files = [pdf(await E.watermark(it.bytes, { text: O.text!.value, layout: O.layout!.value as 'diagonal', color: O.color!.value, opacity: Number(O.op!.value) / 100 }), 'watermarked')]; break;
        case 'jpg2pdf': files = [{ name: items.length === 1 ? `${base(it.name)}.pdf` : 'pictures.pdf', bytes: await E.imagesToPdf(items.map((x) => ({ bytes: x.bytes, kind: x.kind as 'jpg' | 'png' })), { paper: O.paper!.value as 'a4', orientation: O.orient!.value as 'auto', margin: Number(O.margin!.value) }), type: 'application/pdf' }]; break;
        case 'pdf2jpg': case 'pdf2png': {
          const png = cfg.mode === 'pdf2png', dpi = Number(O.dpi!.value);
          const want = O.pages!.value.trim() ? E.parsePages(O.pages!.value, it.pages) : Array.from({ length: it.pages }, (_, i) => i);
          for (const [k, i] of want.entries()) {
            setBusy(`Page ${i + 1} (${k + 1} of ${want.length})…`, k / want.length);
            const page = await it.doc!.getPage(i + 1), vp = page.getViewport({ scale: dpi / 72 });
            const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
            await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise;
            files.push({ name: `${base(it.name)}-page-${String(i + 1).padStart(3, '0')}.${png ? 'png' : 'jpg'}`, bytes: await canvasBytes(c, png ? 'image/png' : 'image/jpeg', 0.9), type: png ? 'image/png' : 'image/jpeg' });
            c.width = c.height = 0;
          }
          break;
        }
        case 'pdf2text': {
          const lines: string[] = [];
          for (let i = 1; i <= it.pages; i++) {
            setBusy(`Reading page ${i} of ${it.pages}…`, (i - 1) / it.pages);
            const tc = await (await it.doc!.getPage(i)).getTextContent();
            let line = '', lastY: number | null = null; const rows: string[] = [];
            for (const t of tc.items as { str: string; transform: number[]; hasEOL?: boolean }[]) {
              const y = t.transform[5]!;
              if (lastY !== null && Math.abs(y - lastY) > 2) { rows.push(line.trimEnd()); line = ''; }
              line += t.str; if (t.hasEOL) { rows.push(line.trimEnd()); line = ''; } lastY = y;
            }
            if (line) rows.push(line.trimEnd());
            lines.push(`--- Page ${i} ---`, ...rows, '');
          }
          const text = lines.join('\n');
          if (!text.replace(/--- Page \d+ ---/g, '').trim()) throw new Error('No text was found. This looks like a scan; try Urdu OCR or an OCR tool.');
          files = [{ name: `${base(it.name)}.txt`, bytes: new TextEncoder().encode(text), type: 'text/plain' }];
          break;
        }
        case 'grayscale': files = [pdf(await E.pdfFromPageImages(await renderPagesAsJpeg(it.doc!, Number(O.dpi!.value), 0.72, true), 'Grayscale PDF'), 'grayscale')]; break;
        case 'crop': files = [pdf(await E.crop(it.bytes, { top: +O.t!.value || 0, right: +O.r!.value || 0, bottom: +O.b!.value || 0, left: +O.l!.value || 0 }), 'cropped')]; break;
        case 'repair': {
          try { files = [pdf(await E.repair(it.bytes), 'repaired')]; }
          catch (e) {
            if ((e as Error).message !== 'REPAIR_FALLBACK') throw e;
            if (!it.doc) throw new Error('This file is too damaged to recover: no pages could be read from it.');
            files = [pdf(await E.pdfFromPageImages(await renderPagesAsJpeg(it.doc, 150, 0.85, false), 'Repair PDF'), 'repaired')];
          }
          break;
        }
        case 'organize': files = [pdf(await E.pick(it.bytes, order, 'Organize PDF'), 'organized')]; break;
        case 'resize': files = [pdf(await E.resize(it.bytes, O.paper!.value as E.PaperSize, O.orient!.value as 'auto'), O.paper!.value)]; break;
        case 'nup': files = [pdf(await E.nUp(it.bytes, Number(O.per!.value) as 2 | 4, O.paper!.value as E.PaperSize), `${O.per!.value}-up`)]; break;
        case 'reverse': files = [pdf(await E.reverse(it.bytes), 'reversed')]; break;
        case 'blank': files = [pdf(await E.addBlank(it.bytes, { where: O.where!.value as 'end', after: Number(O.after!.value) || 1, count: Number(O.count!.value) || 1 }), 'with-blank-pages')]; break;
        case 'meta': files = [{ name: it.name, bytes: await E.writeMeta(it.bytes, { title: O.title!.value, author: O.author!.value, subject: O.subject!.value, keywords: O.keywords!.value }), type: 'application/pdf' }]; break;
        case 'sign': {
          const png = await sigPad?.png();
          if (!png) throw new Error('Draw or type your signature first.');
          const d = new Date();
          files = [pdf(await E.sign(it.bytes, png, { pages: O.where!.value as 'last', pos: O.pos!.value as E.Corner, widthPct: Number(O.w!.value), date: O.date!.value === 'yes' ? `Signed ${d.toISOString().slice(0, 10)}` : undefined }), 'signed')];
          break;
        }
      }
      setBusy(null);
      showResult(files);
    } catch (e) {
      setBusy(null);
      toast((e as Error).message || 'Something went wrong.', 'bad');
    }
  }

  function showResult(files: { name: string; bytes: Uint8Array; type: string }[]) {
    const single = files.length === 1;
    const total = files.reduce((s, f) => s + f.bytes.length, 0);
    const inSize = items.reduce((s, x) => s + x.size, 0);
    const save = () => single ? download(files[0]!.bytes as BlobPart, files[0]!.name, files[0]!.type)
      : download(E.zip(files) as BlobPart, `${base(items[0]!.name)}-${cfg.slug}.zip`, 'application/zip');
    const notSmaller = cfg.mode === 'compress' && total >= inSize;
    const saved = cfg.mode === 'compress'
      ? (notSmaller ? h('p', { class: 'pk-warn' }, `Your PDF is already compact (${fmtBytes(inSize)}). Compressing would make it ${fmtBytes(total)}, so keep your original file.`)
        : h('p', { class: 'pk-win' }, `${Math.round((1 - total / inSize) * 100)}% smaller: ${fmtBytes(inSize)} → ${fmtBytes(total)}`))
      : null;
    const next = PDF_TOOLS.filter((t) => t.slug !== cfg.slug && t.slug !== 'office-to-pdf').slice(0, 6);
    resultEl.replaceChildren(
      h('div', { class: 'pk-done' }, h('span', { class: 'pk-ok' }, icon(notSmaller ? 'alert' : 'check', 30)),
        h('div', {}, h('h3', {}, notSmaller ? 'No need to compress' : single ? 'Your file is ready' : `${files.length} files are ready`),
          h('p', {}, single ? `${files[0]!.name} · ${fmtBytes(total)}` : `Downloaded together as one ZIP · ${fmtBytes(total)}`), saved)),
      h('div', { class: 'pk-done-btns' }, btn([icon('download', 18), notSmaller ? 'Download anyway' : single ? 'Download' : 'Download ZIP'], save, notSmaller ? 'ghost big' : 'primary big'),
        btn([icon('rotate', 16), 'Start over'], () => reset(), 'ghost')),
      h('div', { class: 'pk-next' }, h('b', {}, 'Continue with'), h('div', {}, ...next.map((t) => h('a', { href: `../${t.slug}/` }, icon(t.ico, 15), t.name)))));
    resultEl.hidden = false; work.hidden = true; setStep(3);
    if (!notSmaller) save();
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function reset() {
    items.length = 0; selected.clear(); pageGen++;
    listEl.replaceChildren(); pagesEl.replaceChildren(); optsEl.replaceChildren();
    work.hidden = true; resultEl.hidden = true; drop.classList.remove('small'); setStep(1);
  }

  mount(shell({ name: cfg.name, tagline: cfg.tagline, slug: cfg.slug }, { title: cfg.title, lead: cfg.lead },
    h('section', { class: 'pk' }, steps, drop, freeStrip, busyEl, work, resultEl), allTools));
}
