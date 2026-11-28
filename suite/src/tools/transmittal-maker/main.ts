import { btn, csv, download, field, h, icon, localToday, mount, on, pickFiles, shell, store, toast } from '../../kit/kit';
import { FORMATS, nextTransmittalNo, parseDocName, PURPOSES, transmittalPdf, type DocLine, type Transmittal } from './core';
import './style.css';

const META = { name: 'Transmittal Maker', tagline: 'Transmittals as PDF, with a log', slug: 'transmittal-maker' };
const KEY = 'vy_tm_v1';

interface Saved { last: string | null; defaults: Partial<Transmittal>; log: Transmittal[] }
const saved: Saved = store.json<Saved>(KEY, { last: null, defaults: {}, log: [] });
const today = () => localToday();

let t: Transmittal = fresh();
function fresh(): Transmittal {
  const d = saved.defaults;
  return { number: nextTransmittalNo(saved.last, d.number?.replace(/\d+$/, '') || 'TR-'), date: today(), project: d.project ?? '', company: d.company ?? '',
    from: d.from ?? '', to: d.to ?? '', attention: d.attention ?? '', purpose: d.purpose ?? PURPOSES[0]!, respondBy: '', remarks: '', docs: [] };
}
const persist = () => store.set(KEY, JSON.stringify(saved));

function addNames(names: string[]) {
  const before = t.docs.length;
  for (const n of names.map((x) => x.trim()).filter(Boolean)) {
    const p = parseDocName(n);
    t.docs.push({ docNo: p.docNo, rev: p.rev, title: p.title, format: /\.(dwg|rvt|ifc|dgn)$/i.test(n) ? 'Native (DWG / RVT)' : 'PDF', copies: 1 });
  }
  toast(`Added ${t.docs.length - before} document${t.docs.length - before === 1 ? '' : 's'}.`);
  render();
}

function input(key: keyof Omit<Transmittal, 'docs'>, attrs: Record<string, string> = {}) {
  const i = h('input', { value: t[key], ...attrs });
  on(i, 'input', () => { (t[key] as string) = i.value; });
  return i;
}

function form(): HTMLElement {
  const purpose = h('select', {}, ...PURPOSES.map((p) => h('option', { selected: t.purpose === p }, p)));
  on(purpose, 'change', () => { t.purpose = purpose.value; });
  const remarks = h('textarea', { rows: 3, placeholder: 'Optional' }); remarks.value = t.remarks;
  on(remarks, 'input', () => { t.remarks = remarks.value; });
  return h('aside', { class: 'k-card' },
    h('h2', {}, 'Transmittal'),
    h('div', { class: 'tm-two' }, field('Number', input('number')), field('Date', input('date', { type: 'date' }))),
    field('Your company', input('company', { placeholder: 'e.g. DEMO Contracting LLC' })),
    field('Project', input('project', { placeholder: 'e.g. PRJ01 Sample Tower' })),
    h('div', { class: 'tm-two' }, field('From', input('from', { placeholder: 'Sender' })), field('To', input('to', { placeholder: 'Receiver' }))),
    field('Attention', input('attention', { placeholder: 'Person or role' })),
    h('div', { class: 'tm-two' }, field('Purpose', purpose), field('Reply by', input('respondBy', { type: 'date' }))),
    field('Remarks', remarks),
    h('div', { class: 'tm-acts' },
      btn([icon('download', 17), 'Make PDF'], () => void make(), 'primary'),
      btn('New transmittal', () => { t = fresh(); render(); })));
}

async function make() {
  if (!t.number.trim()) { toast('Give the transmittal a number.', 'bad'); return; }
  if (!t.docs.length) { toast('Add at least one document.', 'bad'); return; }
  try {
    const pdf = await transmittalPdf(t);
    download(pdf as BlobPart, `${t.number.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`, 'application/pdf');
    saved.log = [structuredClone(t), ...saved.log.filter((x) => x.number !== t.number)].slice(0, 500);
    saved.last = t.number;
    saved.defaults = { number: t.number, company: t.company, project: t.project, from: t.from, to: t.to, attention: t.attention, purpose: t.purpose };
    persist();
    toast(`${t.number} saved. The next one will be ${nextTransmittalNo(t.number)}.`);
    render();
  } catch (e) { console.error(e); toast((e as Error).message, 'bad'); }
}

function docTable(): HTMLElement {
  const cellIn = (d: DocLine, k: 'docNo' | 'rev' | 'title', ph: string) => { const i = h('input', { value: d[k], placeholder: ph }); on(i, 'input', () => { d[k] = i.value; }); return i; };
  const body = t.docs.map((d, i) => {
    const fmt = h('select', { class: 'tm-sel' }, ...FORMATS.map((f) => h('option', { selected: d.format === f }, f)));
    on(fmt, 'change', () => { d.format = fmt.value; });
    const cp = h('input', { type: 'number', min: 1, value: d.copies, class: 'tm-num' });
    on(cp, 'input', () => { d.copies = Math.max(1, Number(cp.value) || 1); });
    return h('tr', {},
      h('td', { class: 'k-muted' }, String(i + 1)), h('td', {}, cellIn(d, 'docNo', 'Document number')), h('td', { class: 'tm-rev' }, cellIn(d, 'rev', 'Rev')),
      h('td', {}, cellIn(d, 'title', 'Title')), h('td', {}, fmt), h('td', {}, cp),
      h('td', {}, btn(icon('close', 15), () => { t.docs.splice(i, 1); render(); }, 'icon sm danger', { 'aria-label': 'Remove' })));
  });
  const paste = h('textarea', { rows: 3, placeholder: 'Or paste document names here, one per line, e.g.\nPRJ01-ABC-ZZ-01-DR-A-1001_P02 Ground floor plan' });
  return h('section', { class: 'k-card' },
    h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, `Documents (${t.docs.length})`),
      btn([icon('file', 16), 'Pick files'], () => void pickFiles('*/*').then((f) => { if (f.length) addNames(f.map((x) => x.name)); }), 'sm'),
      btn([icon('plus', 16), 'Add a row'], () => { t.docs.push({ docNo: '', rev: '', title: '', format: 'PDF', copies: 1 }); render(); }, 'sm')),
    h('p', { class: 'k-muted k-small' }, 'Picking files only reads their names. Number and revision are taken from names like PRJ01-ABC-ZZ-01-DR-A-1001_P02.'),
    t.docs.length ? h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' },
      h('thead', {}, h('tr', {}, ...['#', 'Document number', 'Rev', 'Title', 'Format', 'Copies', ''].map((x) => h('th', {}, x)))), h('tbody', {}, ...body))) : null,
    h('div', { class: 'tm-paste' }, paste, btn('Add these', () => { addNames(paste.value.split(/\r?\n/)); }, 'sm')));
}

function logCard(): HTMLElement | null {
  if (!saved.log.length) return null;
  const exportLog = () => download(csv([['Transmittal', 'Date', 'Project', 'From', 'To', 'Purpose', 'Document', 'Rev', 'Title', 'Format', 'Copies'],
    ...saved.log.flatMap((x) => x.docs.map((d) => [x.number, x.date, x.project, x.from, x.to, x.purpose, d.docNo, d.rev, d.title, d.format, d.copies]))]), 'transmittal-log.csv', 'text/csv;charset=utf-8');
  return h('section', { class: 'k-card' },
    h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, `Sent (${saved.log.length})`),
      btn([icon('download', 16), 'Log for Excel'], exportLog, 'sm'),
      btn('Clear log', () => { if (window.confirm('Remove the whole log from this browser?')) { saved.log = []; persist(); render(); } }, 'sm danger')),
    h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' },
      h('thead', {}, h('tr', {}, ...['No.', 'Date', 'To', 'Purpose', 'Docs', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, ...saved.log.slice(0, 50).map((x) => h('tr', {}, h('td', {}, h('b', {}, x.number)), h('td', {}, x.date), h('td', {}, x.to || '-'), h('td', {}, x.purpose), h('td', {}, String(x.docs.length)),
        h('td', { class: 'k-row' },
          btn('Open', () => { t = structuredClone(x); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }, 'sm'),
          btn(icon('download', 15), async () => download((await transmittalPdf(x)) as BlobPart, `${x.number}.pdf`, 'application/pdf'), 'icon sm', { 'aria-label': 'Download again' }))))))));
}

function render() {
  mount(shell(META, { title: 'Numbered transmittals in a minute.', lead: 'List the documents, say who they go to and why, and get a clean transmittal PDF with signature boxes. Numbers count up by themselves and every transmittal goes into a log you can open in Excel. Free instead of Aconex transmittals; everything stays in this browser.' },
    h('div', { class: 'k-grid2' }, form(), h('div', {}, docTable(), logCard()))));
}

render();
