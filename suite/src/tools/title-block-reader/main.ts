import { btn, csv, download, dropZone, h, icon, mount, on, shell, toast } from '../../kit/kit';
import { openPdf } from '../../kit/pdf';
import { extract, fromFileName, type Fields, type Item } from './core';
import './style.css';

const META = { name: 'Title Block Reader', tagline: 'A drawing register from PDFs', slug: 'title-block-reader' };

interface Row extends Fields { id: string; file: string; pages: number; note: string; size: { w: number; h: number }; bytes: Uint8Array }
let rows: Row[] = [];
let busy = 0;

async function read(files: File[]) {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (pdfs.length < files.length) toast(`${files.length - pdfs.length} file${files.length - pdfs.length === 1 ? ' is' : 's are'} not PDF and ${files.length - pdfs.length === 1 ? 'was' : 'were'} skipped.`, 'bad');
  busy += pdfs.length; render();
  for (const f of pdfs) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const base: Row = { id: Math.random().toString(36).slice(2), file: f.name, pages: 0, note: '', size: { w: 0, h: 0 }, bytes, number: '', rev: '', title: '', scale: '', date: '', sheet: '', found: 0 };
    try {
      const doc = await openPdf(bytes);
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items: Item[] = [];
      for (const it of tc.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const [a, b, , , e, f2] = it.transform as number[];
        const [x, y] = vp.convertToViewportPoint(e!, f2!);
        const hgt = Math.hypot(a!, b!) || it.height;
        items.push({ str: it.str, x: x / vp.width, y: (y - hgt) / vp.height, w: (it.width * vp.scale) / vp.width, h: hgt / vp.height });
      }
      base.pages = doc.numPages; base.size = { w: vp.width, h: vp.height };
      void doc.loadingTask.destroy();
      if (items.length < 3) {
        Object.assign(base, fromFileName(f.name));
        base.note = 'No text in this PDF (it is a scan). Number and revision were taken from the file name.';
      } else {
        Object.assign(base, extract(items));
        if (!base.number) Object.assign(base, { number: fromFileName(f.name).number ?? '' });
        if (base.found < 3) base.note = 'Some fields were not found. Please check this row.';
      }
    } catch (e) {
      console.error(e);
      Object.assign(base, fromFileName(f.name));
      base.note = 'This PDF could not be read.';
    }
    rows.push(base); busy--; render();
  }
}

async function preview(r: Row, box: HTMLElement) {
  if (box.childElementCount) { box.replaceChildren(); return; }
  const doc = await openPdf(r.bytes);
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const s = Math.min(3, 2400 / vp.width);
  const v2 = page.getViewport({ scale: s });
  const c = h('canvas', { width: Math.round(v2.width), height: Math.round(v2.height) });
  await page.render({ canvas: c, viewport: v2, background: '#ffffff' }).promise;
  // Show the bottom-right part, where title blocks usually are.
  const crop = h('canvas', { width: Math.round(c.width * 0.45), height: Math.round(c.height * 0.5), class: 'tb-crop' });
  crop.getContext('2d')!.drawImage(c, c.width * 0.55, c.height * 0.5, crop.width, crop.height, 0, 0, crop.width, crop.height);
  box.replaceChildren(crop);
  void doc.loadingTask.destroy();
}

function table(): HTMLElement {
  const cell = (r: Row, k: 'number' | 'rev' | 'title' | 'scale' | 'date' | 'sheet', ph: string) => { const i = h('input', { value: r[k], placeholder: ph, 'aria-label': ph }); on(i, 'input', () => { r[k] = i.value; }); return i; };
  return h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table tb-table' },
    h('thead', {}, h('tr', {}, ...['#', 'Drawing number', 'Rev', 'Title', 'Scale', 'Date', 'Sheet', 'File', ''].map((x) => h('th', {}, x)))),
    h('tbody', {}, ...rows.flatMap((r, i) => {
      const box = h('div', { class: 'tb-prev' });
      return [
        h('tr', { class: r.note ? 'warn' : '' },
          h('td', { class: 'k-muted' }, String(i + 1)), h('td', { class: 'tb-num' }, cell(r, 'number', 'Drawing number')), h('td', { class: 'tb-rev' }, cell(r, 'rev', 'Rev')),
          h('td', { class: 'tb-title' }, cell(r, 'title', 'Title')), h('td', { class: 'tb-sm' }, cell(r, 'scale', 'Scale')), h('td', { class: 'tb-sm' }, cell(r, 'date', 'Date')), h('td', { class: 'tb-xs' }, cell(r, 'sheet', 'Sheet')),
          h('td', { class: 'tb-file', title: r.file }, r.file, r.note ? h('small', {}, r.note) : null),
          h('td', { class: 'tb-acts' },
            btn(icon('eye', 15), () => void preview(r, box), 'icon sm', { 'aria-label': 'Show title block' }),
            btn(icon('close', 15), () => { rows = rows.filter((x) => x !== r); render(); }, 'icon sm danger', { 'aria-label': 'Remove' }))),
        h('tr', { class: 'tb-prev-row' }, h('td', { colspan: 9 }, box)),
      ];
    }))));
}

function render() {
  const drop = dropZone({ accept: 'application/pdf,.pdf', title: 'Add drawing PDFs', hint: 'Drop a whole folder of drawings, or click to choose. Only the first page of each file is read.', icon: 'file', onFiles: (f) => void read(f) });
  const found = rows.filter((r) => r.found >= 3).length;
  const body = rows.length || busy
    ? h('section', { class: 'k-card' },
      h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, `Register (${rows.length}${busy ? `, reading ${busy} more…` : ''})`),
        h('span', { class: 'k-pill good' }, `${found} read well`), rows.length - found ? h('span', { class: 'k-pill warn' }, `${rows.length - found} to check`) : null,
        btn([icon('download', 16), 'Excel (CSV)'], () => download(csv([['No', 'Drawing number', 'Rev', 'Title', 'Scale', 'Date', 'Sheet', 'File', 'Pages', 'Note'],
          ...rows.map((r, i) => [i + 1, r.number, r.rev, r.title, r.scale, r.date, r.sheet, r.file, r.pages, r.note])]), 'drawing-register.csv', 'text/csv;charset=utf-8'), 'primary sm', { disabled: !rows.length }),
        btn('Sort by number', () => { rows.sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })); render(); }, 'sm', { disabled: rows.length < 2 }),
        btn('Clear', () => { rows = []; render(); }, 'sm danger', { disabled: !rows.length })),
      h('p', { class: 'k-muted k-small' }, 'Every cell can be edited. Rows in amber need a look. Use the eye button to see the title block.'),
      table(), h('div', { class: 'tb-more' }, drop))
    : h('div', { class: 'tb-start' }, drop, h('p', { class: 'k-muted k-small' }, 'Works with drawings that were saved from CAD as PDF (they contain text). Scanned drawings have no text, so only the file name is used for them.'));
  mount(shell(META, { title: 'Turn a folder of drawings into a register.', lead: 'Drop your drawing PDFs and the reader finds the drawing number, revision, title, scale and date in each title block. Check the list, fix anything, and download it for Excel. Free instead of typing registers by hand; files stay on your device.' }, body));
}

render();
