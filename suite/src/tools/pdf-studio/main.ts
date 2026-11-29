import { btn, download, dropZone, field, h, icon, loadImage, mount, on, pickFiles, shell, toast } from '../../kit/kit';
import { openPdf, renderTo, type PDFDocumentProxy } from '../../kit/pdf';
import { buildPdf, moveItem, parseRanges, pdfFromJpegs, rotateBy, sniffKind, type BuildOptions, type PageRef, type Source } from './core';
import './style.css';
import { pdfToolsGrid } from '../pdf-kit/catalog';

const META = { name: 'PDF Studio', tagline: 'Merge, split, rotate and compress PDFs', slug: 'pdf-studio' };

const sources = new Map<string, Source>();
const docs = new Map<string, PDFDocumentProxy>();
let pages: PageRef[] = [];
const selected = new Set<string>();
let busy = false;
const id = () => Math.random().toString(36).slice(2, 10);

/* ---------- adding files ---------- */
async function toJpeg(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const c = h('canvas', { width: img.naturalWidth, height: img.naturalHeight });
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('Could not read this picture.');
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}

async function addFiles(files: File[]) {
  setBusy(`Opening ${files.length} file${files.length === 1 ? '' : 's'}…`);
  let added = 0;
  for (const f of files) {
    try {
      let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
      let kind = sniffKind(f.name, bytes);
      if (kind === 'other') {
        if (!f.type.startsWith('image/')) { toast(`${f.name}: only PDF files and pictures can be added.`, 'bad'); continue; }
        bytes = await toJpeg(f); kind = 'jpg';
      }
      const s: Source = { id: id(), name: f.name, kind, bytes, pages: 1 };
      if (kind === 'pdf') {
        const d = await openPdf(bytes);
        docs.set(s.id, d); s.pages = d.numPages;
      }
      sources.set(s.id, s);
      for (let i = 0; i < s.pages; i++) pages.push({ id: id(), src: s.id, index: i, rotate: 0 });
      added++;
    } catch (e) {
      console.error(e);
      toast(`${f.name}: ${(e as Error).message || 'could not be opened.'}`, 'bad');
    }
  }
  setBusy(null);
  if (added) toast(`Added ${added} file${added === 1 ? '' : 's'}. ${pages.length} page${pages.length === 1 ? '' : 's'} in total.`);
  render();
}

/* ---------- busy ---------- */
const busyEl = h('div', { class: 'ps-busy', hidden: true }, h('span', { class: 'ps-spin' }), h('b', {}));
function setBusy(msg: string | null) {
  busy = !!msg; busyEl.hidden = !msg; (busyEl.lastChild as HTMLElement).textContent = msg ?? '';
}

/* ---------- page grid ---------- */
const thumbCache = new Map<string, string>(); // `${src}:${index}` → data URL
async function thumb(p: PageRef, el: HTMLElement) {
  const key = `${p.src}:${p.index}`;
  let url = thumbCache.get(key);
  if (!url) {
    const s = sources.get(p.src)!;
    if (s.kind === 'pdf') {
      const page = await docs.get(s.id)!.getPage(p.index + 1);
      const c = h('canvas');
      await renderTo(page, c, 180);
      url = c.toDataURL('image/jpeg', 0.8);
    } else {
      url = URL.createObjectURL(new Blob([s.bytes as BlobPart], { type: s.kind === 'png' ? 'image/png' : 'image/jpeg' }));
    }
    thumbCache.set(key, url);
  }
  el.replaceChildren(h('img', { src: url, alt: '', style: `transform: rotate(${p.rotate}deg)` }));
}

let dragFrom = -1;
function pageCard(p: PageRef, i: number): HTMLElement {
  const s = sources.get(p.src)!;
  const pic = h('div', { class: 'ps-pic' }, h('span', { class: 'ps-load' }));
  void thumb(p, pic).catch(() => pic.replaceChildren(h('span', { class: 'k-muted k-small' }, 'No preview')));
  const sel = selected.has(p.id);
  const box = h('input', { type: 'checkbox', checked: sel, 'aria-label': `Select page ${i + 1}` });
  on(box, 'change', () => { if (box.checked) selected.add(p.id); else selected.delete(p.id); render(); });
  const card = h('li', { class: `ps-card${sel ? ' sel' : ''}`, draggable: 'true', 'data-i': i },
    h('label', { class: 'ps-num' }, box, h('b', {}, String(i + 1))),
    pic,
    h('div', { class: 'ps-meta', title: s.name }, h('span', {}, s.name), s.pages > 1 ? h('small', {}, `p. ${p.index + 1}`) : null),
    h('div', { class: 'ps-acts' },
      btn(icon('left', 16), () => { pages = moveItem(pages, i, i - 1); render(); }, 'icon sm', { 'aria-label': 'Move left', disabled: i === 0 }),
      btn(icon('rotate', 16), () => { p.rotate = rotateBy(p.rotate, 90); render(); }, 'icon sm', { 'aria-label': 'Rotate' }),
      btn(icon('trash', 16), () => { pages = pages.filter((x) => x.id !== p.id); selected.delete(p.id); render(); }, 'icon sm danger', { 'aria-label': 'Remove page' }),
      btn(icon('right', 16), () => { pages = moveItem(pages, i, i + 1); render(); }, 'icon sm', { 'aria-label': 'Move right', disabled: i === pages.length - 1 })));
  on(card, 'dragstart', () => { dragFrom = i; card.classList.add('drag'); });
  on(card, 'dragend', () => card.classList.remove('drag'));
  on(card, 'dragover', (e) => { e.preventDefault(); card.classList.add('over'); });
  on(card, 'dragleave', () => card.classList.remove('over'));
  on(card, 'drop', (e) => { e.preventDefault(); if (dragFrom >= 0 && dragFrom !== i) { pages = moveItem(pages, dragFrom, i); dragFrom = -1; render(); } });
  return card;
}

/* ---------- options ---------- */
const opt = {
  numbers: false, numStyle: 'n-of-N' as 'n' | 'n-of-N', numPos: 'center' as 'center' | 'right', numStart: 1,
  wm: '', wmOpacity: 0.18, paper: 'a4' as 'a4' | 'fit', quality: 0.6, name: 'combined',
};
function buildOptions(): BuildOptions {
  return {
    numbers: opt.numbers ? { style: opt.numStyle, start: opt.numStart, pos: opt.numPos } : undefined,
    watermark: opt.wm.trim() ? { text: opt.wm, opacity: opt.wmOpacity } : undefined,
    imagePaper: opt.paper,
  };
}
const fileName = (suffix = '') => `${(opt.name.trim() || 'document').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.pdf$/i, '')}${suffix}.pdf`;

async function save(list: PageRef[], name: string) {
  if (busy) return;
  setBusy('Making your PDF…');
  try {
    const out = await buildPdf(sources, list, buildOptions());
    download(out as BlobPart, name, 'application/pdf');
    toast(`Saved ${name} (${list.length} page${list.length === 1 ? '' : 's'}).`);
  } catch (e) { console.error(e); toast((e as Error).message, 'bad'); } finally { setBusy(null); }
}

async function saveEach() {
  if (!pages.length || busy) return;
  if (pages.length > 30 && !confirmBox(`This will download ${pages.length} files. Continue?`)) return;
  for (let i = 0; i < pages.length; i++) {
    setBusy(`Saving page ${i + 1} of ${pages.length}…`);
    try { download((await buildPdf(sources, [pages[i]!], buildOptions())) as BlobPart, fileName(`_p${String(i + 1).padStart(3, '0')}`), 'application/pdf'); }
    catch (e) { toast((e as Error).message, 'bad'); break; }
    await new Promise((r) => setTimeout(r, 250));
  }
  setBusy(null);
}
function confirmBox(msg: string) { return window.confirm(msg); }

async function compress() {
  if (!pages.length || busy) return;
  setBusy('Making the file smaller…');
  try {
    const before = (await buildPdf(sources, pages, buildOptions())).length;
    const shots: { jpeg: Uint8Array; w: number; h: number }[] = [];
    const tmp = await openPdf(await buildPdf(sources, pages, buildOptions()));
    for (let i = 1; i <= tmp.numPages; i++) {
      setBusy(`Shrinking page ${i} of ${tmp.numPages}…`);
      const page = await tmp.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const scale = Math.min(2, 1700 / Math.max(vp.width, vp.height)) * (0.6 + opt.quality * 0.6);
      const v2 = page.getViewport({ scale });
      const c = h('canvas', { width: Math.round(v2.width), height: Math.round(v2.height) });
      await page.render({ canvas: c, viewport: v2, background: '#ffffff' }).promise;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.35 + opt.quality * 0.5));
      shots.push({ jpeg: new Uint8Array(await blob!.arrayBuffer()), w: vp.width, h: vp.height });
    }
    void tmp.loadingTask.destroy();
    const out = await pdfFromJpegs(shots);
    if (out.length >= before) { toast('This PDF is already small: the picture version would be bigger, so nothing was changed.', 'bad'); return; }
    download(out as BlobPart, fileName('_small'), 'application/pdf');
    toast(`Smaller PDF saved: ${(before / 1024 / 1024).toFixed(2)} MB → ${(out.length / 1024 / 1024).toFixed(2)} MB. Text in it can no longer be selected.`);
  } catch (e) { console.error(e); toast((e as Error).message, 'bad'); } finally { setBusy(null); }
}

function optionsPanel(): HTMLElement {
  const name = h('input', { value: opt.name, placeholder: 'File name' });
  on(name, 'input', () => { opt.name = name.value; });
  const numbers = h('input', { type: 'checkbox', checked: opt.numbers });
  on(numbers, 'change', () => { opt.numbers = numbers.checked; render(); });
  const style = h('select', {}, h('option', { value: 'n-of-N', selected: opt.numStyle === 'n-of-N' }, 'Page 1 of 9'), h('option', { value: 'n', selected: opt.numStyle === 'n' }, '1'));
  on(style, 'change', () => { opt.numStyle = style.value as typeof opt.numStyle; });
  const pos = h('select', {}, h('option', { value: 'center', selected: opt.numPos === 'center' }, 'Bottom centre'), h('option', { value: 'right', selected: opt.numPos === 'right' }, 'Bottom right'));
  on(pos, 'change', () => { opt.numPos = pos.value as typeof opt.numPos; });
  const start = h('input', { type: 'number', min: 0, value: opt.numStart, inputmode: 'numeric' });
  on(start, 'input', () => { opt.numStart = Math.max(0, Math.round(Number(start.value) || 1)); });
  const wm = h('input', { value: opt.wm, placeholder: 'e.g. CONFIDENTIAL or DRAFT', maxlength: 40 });
  on(wm, 'input', () => { opt.wm = wm.value; });
  const paper = h('select', {}, h('option', { value: 'a4', selected: opt.paper === 'a4' }, 'A4 (picture fitted on the page)'), h('option', { value: 'fit', selected: opt.paper === 'fit' }, 'Same size as the picture'));
  on(paper, 'change', () => { opt.paper = paper.value as typeof opt.paper; });
  const q = h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: opt.quality });
  on(q, 'input', () => { opt.quality = Number(q.value); });
  return h('aside', { class: 'k-card ps-side' },
    h('h2', {}, 'Save'),
    field('File name', name),
    h('div', { class: 'ps-save' },
      btn([icon('download', 17), 'Save as one PDF'], () => void save(pages, fileName()), 'primary', { disabled: !pages.length }),
      btn([icon('check', 17), `Save selected (${selected.size})`], () => void save(pages.filter((p) => selected.has(p.id)), fileName('_selected')), '', { disabled: !selected.size }),
      btn([icon('file', 17), 'Save every page separately'], () => void saveEach(), '', { disabled: pages.length < 2 })),
    h('h2', { class: 'ps-h2' }, 'Add to every page'),
    h('label', { class: 'k-check' }, numbers, 'Page numbers'),
    opt.numbers ? h('div', { class: 'ps-row3' }, field('Style', style), field('Where', pos), field('Start at', start)) : null,
    field('Watermark text', wm, 'Leave empty for no watermark.'),
    field('Picture pages', paper),
    h('h2', { class: 'ps-h2' }, 'Make the file smaller'),
    field('Quality', q, 'Lower is smaller. Pages become pictures, so text cannot be selected afterwards.'),
    btn([icon('download', 17), 'Save a smaller copy'], () => void compress(), '', { disabled: !pages.length }));
}

function pickRanges() {
  const input = window.prompt('Which pages? For example: 1-3, 5, 8-', '');
  if (input === null) return;
  try {
    const idx = parseRanges(input, pages.length);
    selected.clear(); for (const i of idx) selected.add(pages[i]!.id);
    render(); toast(`${selected.size} page${selected.size === 1 ? '' : 's'} selected.`);
  } catch (e) { toast((e as Error).message, 'bad'); }
}

function toolbar(): HTMLElement {
  const all = pages.length > 0 && selected.size === pages.length;
  return h('div', { class: 'ps-bar' },
    btn([icon('plus', 17), 'Add files'], () => void pickFiles('application/pdf,.pdf,image/*').then((f) => { if (f.length) void addFiles(f); }), 'primary sm'),
    btn(all ? 'Select none' : 'Select all', () => { if (all) selected.clear(); else pages.forEach((p) => selected.add(p.id)); render(); }, 'sm', { disabled: !pages.length }),
    btn('Pick pages…', pickRanges, 'sm', { disabled: !pages.length }),
    btn([icon('rotate', 16), 'Rotate selected'], () => { pages.forEach((p) => { if (selected.has(p.id)) p.rotate = rotateBy(p.rotate, 90); }); render(); }, 'sm', { disabled: !selected.size }),
    btn([icon('trash', 16), 'Remove selected'], () => { pages = pages.filter((p) => !selected.has(p.id)); selected.clear(); render(); }, 'sm danger', { disabled: !selected.size }),
    btn('Reverse order', () => { pages = [...pages].reverse(); render(); }, 'sm', { disabled: pages.length < 2 }),
    h('span', { class: 'k-grow' }),
    h('span', { class: 'k-muted k-small' }, `${pages.length} page${pages.length === 1 ? '' : 's'} · ${sources.size} file${sources.size === 1 ? '' : 's'}`),
    btn('Start over', () => { sources.clear(); docs.forEach((d) => void d.loadingTask.destroy()); docs.clear(); pages = []; selected.clear(); thumbCache.clear(); render(); }, 'sm danger', { disabled: !pages.length }));
}

function render() {
  const drop = dropZone({ accept: 'application/pdf,.pdf,image/*', title: 'Add PDFs or pictures', hint: 'Drop files here or click to choose. Add as many as you like.', onFiles: (f) => void addFiles(f) });
  const body = pages.length
    ? h('div', { class: 'k-grid2 ps-layout' }, optionsPanel(),
      h('section', { class: 'k-card ps-pages' }, toolbar(),
        h('p', { class: 'k-muted k-small ps-tip' }, 'Drag pages to change the order, or use the arrows. Tick pages to work on several at once.'),
        h('ol', { class: 'ps-grid' }, ...pages.map(pageCard)), drop))
    : h('div', { class: 'ps-start' }, drop,
      h('ul', { class: 'ps-feats' },
        ...[['Merge', 'Join PDFs and pictures into one file.'], ['Reorder and rotate', 'Drag pages, turn them, take some out.'], ['Split', 'Save chosen pages, or every page on its own.'],
          ['Page numbers', 'Add "Page 1 of 9" to every page.'], ['Watermark', 'Stamp DRAFT or CONFIDENTIAL across pages.'], ['Smaller file', 'Shrink big scans for email and WhatsApp.']]
          .map(([t, d]) => h('li', {}, icon('check', 17), h('span', {}, h('b', {}, t!), d!)))));
  mount(shell(META, { title: 'Merge, split and tidy PDFs, right in your browser.', lead: 'Combine PDFs and photos, put pages in order, rotate or remove them, add page numbers or a watermark, and shrink big files. Free instead of Adobe Acrobat or iLovePDF Premium, and nothing is uploaded.' }, body, busyEl, pdfToolsGrid('pdf-studio', 'More PDF tools: all free')));
}

render();
