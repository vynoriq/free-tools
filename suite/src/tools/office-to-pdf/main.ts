import { btn, dropZone, h, icon, loadImage, mount, on, shell, toast } from '../../kit/kit';
import { cleanHtml, kindOf, landscapeFor, trimGrid } from './core';
import './style.css';

const META = { name: 'Office to PDF', tagline: 'Word, Excel and pictures to PDF', slug: 'office-to-pdf' };

interface Doc { name: string; node: HTMLElement; landscape: boolean }
let docs: Doc[] = [];
let busy = false;

async function convert(f: File): Promise<Doc | null> {
  const k = kindOf(f.name, f.type);
  if (k === 'docx') {
    const mammoth = await import('mammoth');
    const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }, { convertImage: mammoth.images.imgElement(async (img: { read: (t: string) => Promise<string>; contentType: string }) => ({ src: `data:${img.contentType};base64,${await img.read('base64')}` })) });
    const div = h('div', { class: 'of-doc' });
    div.innerHTML = cleanHtml(r.value); // mammoth output, cleaned of anything active
    if (r.messages.some((m: { type: string }) => m.type === 'warning')) toast(`${f.name}: some formatting could not be kept.`, 'bad');
    return { name: f.name, node: div, landscape: false };
  }
  if (k === 'sheet') {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array', cellDates: true });
    const wrap = h('div', { class: 'of-doc' });
    let wide = false;
    for (const name of wb.SheetNames) {
      const grid = trimGrid(XLSX.utils.sheet_to_json(wb.Sheets[name]!, { header: 1, raw: false, defval: '' }) as unknown[][]);
      if (!grid.length) continue;
      wide ||= landscapeFor(grid[0]!.length);
      wrap.append(h('h2', {}, name), h('table', {}, h('tbody', {}, ...grid.slice(0, 5000).map((r, i) => h('tr', {}, ...r.map((c) => h(i === 0 ? 'th' : 'td', {}, c)))))));
      if (grid.length > 5000) wrap.append(h('p', {}, `Only the first 5,000 rows of "${name}" are shown.`));
    }
    return { name: f.name, node: wrap, landscape: wide };
  }
  if (k === 'text') return { name: f.name, node: h('div', { class: 'of-doc' }, h('pre', {}, await f.text())), landscape: false };
  if (k === 'image') {
    const url = URL.createObjectURL(f);
    const img = await loadImage(url);
    return { name: f.name, node: h('div', { class: 'of-doc of-img' }, h('img', { src: url, alt: '' })), landscape: img.naturalWidth > img.naturalHeight };
  }
  toast(`${f.name}: this type is not supported yet. Try .docx, .xlsx, .csv, .txt or a picture. (Old .doc files: open and save as .docx first.)`, 'bad');
  return null;
}

async function add(files: File[]) {
  busy = true; render();
  for (const f of files) {
    try { const d = await convert(f); if (d) docs.push(d); } catch (e) { console.error(e); toast(`${f.name}: ${(e as Error).message}`, 'bad'); }
  }
  busy = false; render();
}

function print() {
  if (!docs.length) return;
  const landscape = docs.some((d) => d.landscape);
  const st = document.getElementById('of-page') ?? document.head.appendChild(h('style', { id: 'of-page' }));
  st.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 14mm; }`;
  window.print();
}

function render() {
  const drop = dropZone({ accept: '.docx,.xlsx,.xlsm,.xls,.ods,.csv,.txt,.md,image/*', title: busy ? 'Converting…' : 'Add Word, Excel, text or pictures', hint: 'Files are converted in your browser. Nothing is uploaded.', icon: 'file', onFiles: (f) => void add(f) });
  mount(shell(META, { title: 'Word, Excel and pictures to PDF, without uploading.', lead: 'Drop .docx, .xlsx, .csv, text files or pictures, check the preview, and save a clean PDF with your browser\'s "Save as PDF". Simple layouts come out well; very complex Word designs may look different. Free instead of paid converters.' },
    h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' }, h('h2', {}, 'Files'), drop,
        docs.length ? h('ul', { class: 'of-list' }, ...docs.map((d, i) => h('li', {}, icon('file', 16), h('span', {}, d.name),
          btn(icon('close', 14), () => { docs.splice(i, 1); render(); }, 'icon sm danger', { 'aria-label': 'Remove' })))) : null,
        h('div', { class: 'of-acts' }, btn([icon('print', 17), 'Save as PDF'], print, 'primary', { disabled: !docs.length }),
          docs.length ? btn('Clear', () => { docs = []; render(); }, 'danger') : null),
        h('p', { class: 'k-muted k-small' }, 'In the print window choose "Save as PDF" as the printer. Wide sheets are set to landscape for you.')),
      h('section', { class: 'of-preview', 'aria-label': 'Preview' }, ...(docs.length ? docs.map((d) => h('div', { class: 'of-paper' }, d.node)) : [h('div', { class: 'k-empty' }, icon('file', 30), h('b', {}, 'Preview appears here'))])))));
  on(window, 'beforeprint', () => document.body.classList.add('of-printing'));
  on(window, 'afterprint', () => document.body.classList.remove('of-printing'));
}

render();
