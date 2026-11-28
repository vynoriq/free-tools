import './styles.css';
import { checkAll, toCsv, type Result } from '../core/check';
import { PRESETS, type Charset, type Convention, type Field } from '../core/convention';

/* ---------- DOM helpers (text only, never innerHTML: file names are untrusted) ---------- */
type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | number | undefined> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
function on<T extends HTMLElement>(el: T, ev: string, fn: (e: Event) => void): T {
  el.addEventListener(ev, fn);
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};

/* ---------- state ---------- */
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
function loadConvention(): Convention {
  try {
    const saved = store.get('nc_conv');
    if (saved) return JSON.parse(saved) as Convention;
  } catch { /* fall back to preset */ }
  return clone(PRESETS[0]!);
}
const state = {
  conv: loadConvention(),
  names: [] as string[],
  source: '',
  tab: 'folder' as 'folder' | 'paste',
  paste: '',
  filter: 'all' as 'all' | 'bad' | 'ok',
  search: '',
  openCodes: new Set<number>(),
  limit: 200,
};
function saveConv() { store.set('nc_conv', JSON.stringify(state.conv)); }

const SAMPLE = [
  'PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf', 'PRJ01-ABC-ZZ-01-DR-A-0002_P01.pdf', 'PRJ01-ABC-ZZ-02-DR-A-0003_P02.pdf',
  'PRJ01-ABC-ZZ-01-DW-A-0004_P01.pdf', 'prj01-abc-zz-01-dr-s-0101_p01.pdf', 'PRJ01 - ABC - ZZ - B1 - DR - S - 0102.pdf',
  'PRJ01-ABC-ZZ-01-DR-M-12_P01.pdf', 'PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf', 'PRJ01-ABC-01-DR-E-0201.pdf',
  'PRJ01-ABC-ZZ-XX-SP-Z-0001_C01.docx', 'PRJ01-ABC-ZZ-XX-MI-W-0007_P01.pdf', 'Ground floor plan FINAL (2).pdf',
  'PRJ01-ABC-ZZ-01-DR-A-0005_REVB.pdf', 'PRJ01-ABC-ZZ-RF-M3-A-0001.ifc',
];

/* ---------- input ---------- */
function setNames(names: string[], source: string) {
  state.names = names.map((n) => n.split(/[\\/]/).pop() ?? n).filter((n) => n && !n.startsWith('.') && n !== 'Thumbs.db' && n !== 'desktop.ini');
  state.source = source;
  state.limit = 200;
  render();
}
async function filesFromDrop(dt: DataTransfer): Promise<string[]> {
  const out: string[] = [];
  const walk = (entry: FileSystemEntry): Promise<void> =>
    new Promise((resolve) => {
      if (entry.isFile) { out.push(entry.name); resolve(); return; }
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const all: FileSystemEntry[] = [];
      const read = () => reader.readEntries(async (batch) => {
        if (batch.length) { all.push(...batch); read(); } else { await Promise.all(all.map(walk)); resolve(); }
      }, () => resolve());
      read();
    });
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (entries.length) await Promise.all(entries.map(walk));
  else out.push(...[...dt.files].map((f) => f.name));
  return out;
}

/* ---------- convention editor ---------- */
function updateField(i: number, patch: Partial<Field>) {
  const f = state.conv.fields[i];
  if (!f) return;
  Object.assign(f, patch);
  state.conv.name = 'Custom';
  saveConv();
  render();
}
function codesToText(f: Field) {
  return f.codes.map((c) => (c.meaning ? `${c.code} = ${c.meaning}` : c.code)).join('\n');
}
function textToCodes(t: string): Field['codes'] {
  return t.split(/\r?\n|,/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [code, ...rest] = l.split(/\s*[=:\t]\s*/);
    return { code: code!.trim().toUpperCase(), meaning: rest.join(' ').trim() || undefined };
  });
}

function conventionCard() {
  const c = state.conv;
  const preset = h('select', { id: 'preset', class: 'in' }, ...PRESETS.map((p, i) => h('option', { value: i, selected: p.name === c.name }, p.name)), h('option', { value: 'custom', selected: !PRESETS.some((p) => p.name === c.name) }, 'Custom (your edits)'));
  on(preset, 'change', () => {
    if (preset.value === 'custom') return;
    state.conv = clone(PRESETS[Number(preset.value)]!);
    state.openCodes.clear();
    saveConv();
    render();
  });
  const sep = on(h('input', { id: 'sep', class: 'in', value: c.separator, maxlength: 1 }), 'input', (e) => { c.separator = (e.target as HTMLInputElement).value || '-'; c.name = 'Custom'; saveConv(); render(); });
  const upper = on(h('input', { type: 'checkbox', id: 'upper', checked: c.upperCase }), 'change', (e) => { c.upperCase = (e.target as HTMLInputElement).checked; c.name = 'Custom'; saveConv(); render(); });
  const suffix = on(h('input', { id: 'suffix', class: 'in', value: c.suffixPattern, spellcheck: 'false' }), 'input', (e) => { c.suffixPattern = (e.target as HTMLInputElement).value; c.name = 'Custom'; saveConv(); render(); });

  const list = h('ol', { class: 'fields' });
  c.fields.forEach((f, i) => {
    const label = on(h('input', { id: `f${i}-label`, class: 'in', value: f.label, 'aria-label': `Field ${i + 1} name` }), 'input', (e) => updateField(i, { label: (e.target as HTMLInputElement).value }));
    const min = on(h('input', { id: `f${i}-min`, class: 'in', type: 'number', min: 1, max: 20, value: f.minLength, 'aria-label': `${f.label} minimum length` }), 'input', (e) => updateField(i, { minLength: Math.max(1, Number((e.target as HTMLInputElement).value) || 1) }));
    const max = on(h('input', { id: `f${i}-max`, class: 'in', type: 'number', min: 1, max: 20, value: f.maxLength, 'aria-label': `${f.label} maximum length` }), 'input', (e) => updateField(i, { maxLength: Math.max(1, Number((e.target as HTMLInputElement).value) || 1) }));
    const cs = on(h('select', { id: `f${i}-cs`, class: 'in', 'aria-label': `${f.label} characters` },
      ...(['letters', 'digits', 'alphanumeric'] as Charset[]).map((x) => h('option', { value: x, selected: f.charset === x }, x === 'alphanumeric' ? 'Letters + digits' : x === 'letters' ? 'Letters' : 'Digits'))),
    'change', (e) => updateField(i, { charset: (e.target as HTMLSelectElement).value as Charset }));
    const open = state.openCodes.has(i);
    const codesBtn = on(h('button', { type: 'button', class: 'codes-btn', 'aria-expanded': String(open) }, f.codes.length ? `${f.codes.length} allowed codes` : 'Any value · add codes'), 'click', () => {
      open ? state.openCodes.delete(i) : state.openCodes.add(i);
      render();
    });
    const remove = on(h('button', { type: 'button', class: 'codes-btn', 'aria-label': `Remove ${f.label}` }, 'Remove'), 'click', () => {
      c.fields.splice(i, 1); c.name = 'Custom'; state.openCodes.clear(); saveConv(); render();
    });
    const codes = open
      ? on(h('textarea', { id: `f${i}-codes`, class: 'in', spellcheck: 'false', placeholder: 'One code per line, e.g.\nDR = Drawing\nSP = Specification' }), 'change', (e) => updateField(i, { codes: textToCodes((e.target as HTMLTextAreaElement).value) }))
      : null;
    if (codes) codes.value = codesToText(f);
    list.append(h('li', { class: 'field' },
      h('div', { class: 'field-top' }, label, min, max),
      h('div', { class: 'field-sub' }, cs, h('span', {}, codesBtn, ' ', remove)),
      codes,
    ));
  });

  const add = on(h('button', { type: 'button', class: 'btn ghost small' }, 'Add field'), 'click', () => {
    c.fields.push({ key: `field${c.fields.length + 1}_${Date.now() % 1000}`, label: 'New field', minLength: 2, maxLength: 4, charset: 'alphanumeric', codes: [] });
    c.name = 'Custom'; saveConv(); render();
  });
  const exp = on(h('button', { type: 'button', class: 'btn ghost small' }, 'Save convention'), 'click', () => download('naming-convention.json', JSON.stringify(c, null, 2), 'application/json'));
  const imp = h('input', { type: 'file', accept: '.json,application/json', class: 'sr', id: 'imp' });
  on(imp, 'change', async () => {
    const f = imp.files?.[0];
    if (!f) return;
    try {
      const conv = JSON.parse(await f.text()) as Convention;
      if (!Array.isArray(conv.fields) || !conv.separator) throw new Error('bad');
      state.conv = conv; saveConv(); render();
    } catch { alertBox('That file is not a naming convention saved by this tool.'); }
  });

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Naming convention')),
    h('div', { class: 'card-body' },
      h('label', { class: 'f', for: 'preset' }, 'Start from'), preset,
      h('div', { class: 'row2' },
        h('div', {}, h('label', { class: 'f', for: 'sep' }, 'Separator'), sep),
        h('div', {}, h('label', { class: 'f', for: 'suffix' }, 'After the number (regex)'), suffix),
      ),
      h('label', { class: 'check', for: 'upper' }, upper, 'Codes must be upper case'),
      h('p', { class: 'hint' }, 'Fields in order: name, min and max length, characters, and the codes allowed.'),
      list,
      h('div', { class: 'mini-actions' }, add, exp, h('label', { class: 'btn ghost small', for: 'imp' }, 'Load convention'), imp),
    ),
  );
}

/* ---------- results ---------- */
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
let alertMsg = '';
function alertBox(msg: string) { alertMsg = msg; render(); }

function segments(r: Result, c: Convention) {
  const box = h('div', { class: 'segs', 'aria-hidden': 'true' });
  const bad = new Set(r.issues.map((i) => i.field));
  const shape = r.issues.some((i) => i.code === 'too-few-fields' || i.code === 'too-many-fields');
  c.fields.forEach((f, i) => {
    if (i > 0) box.append(h('span', { class: 'sep' }, c.separator));
    const v = r.parts[f.key];
    const cls = v === undefined ? 'seg missing' : shape ? 'seg unk' : bad.has(i) ? 'seg err' : 'seg';
    box.append(h('span', { class: cls }, h('code', {}, v === undefined ? '?' : v || '∅'), h('small', {}, f.label)));
  });
  if (r.suffix) box.append(h('span', { class: 'sep' }, '_'), h('span', { class: bad.has(-1) && r.issues.some((i) => i.code === 'bad-suffix') ? 'seg err' : 'seg suffix' }, h('code', {}, r.suffix), h('small', {}, 'Revision')));
  return box;
}

function resultsCard() {
  if (!state.names.length) {
    const art = svg('svg', { viewBox: '0 0 460 120', role: 'img', 'aria-label': 'A file name split into fields, one of them wrong' }) as SVGSVGElement;
    const chips: [string, number, boolean][] = [['PRJ01', 62, false], ['ABC', 46, false], ['ZZ', 34, false], ['01', 34, false], ['DW', 34, true], ['A', 26, false], ['0001', 54, false]];
    let x = 8;
    chips.forEach(([t, w, bad], i) => {
      art.append(svg('rect', { x, y: 30, width: w, height: 34, rx: 7, fill: bad ? 'rgba(255,93,108,.16)' : 'rgba(63,209,160,.12)', stroke: bad ? '#ff5d6c' : 'rgba(63,209,160,.4)' }));
      const tx = svg('text', { x: x + w / 2, y: 52, 'text-anchor': 'middle', 'font-family': 'monospace', 'font-size': 14, 'font-weight': 600, fill: bad ? '#ff5d6c' : '#3fd1a0' });
      tx.textContent = t;
      art.append(tx);
      if (i < chips.length - 1) {
        const s = svg('text', { x: x + w + 6, y: 52, 'text-anchor': 'middle', 'font-family': 'monospace', 'font-size': 14, fill: '#5d6888' });
        s.textContent = '-';
        art.append(s);
      }
      if (bad) {
        const n = svg('text', { x: x + w / 2, y: 92, 'text-anchor': 'middle', 'font-size': 12, fill: '#ff5d6c' });
        n.textContent = 'not an allowed type';
        art.append(n);
      }
      x += w + 12;
    });
    const sample = on(h('button', { type: 'button', class: 'btn ghost' }, 'Try with sample file names'), 'click', () => setNames(SAMPLE, 'sample'));
    return h('section', { class: 'card empty' }, art, h('h2', {}, 'Results appear here'), h('p', {}, 'Choose a folder or paste a list of file names. Nothing is uploaded; only the names are read.'), h('p', {}, sample));
  }

  const { results, summary } = checkAll(state.names, state.conv);
  const q = state.search.trim().toLowerCase();
  const shown = results.filter((r) => (state.filter === 'all' || (state.filter === 'bad' ? !r.ok : r.ok)) && (!q || r.name.toLowerCase().includes(q)));
  const pct = (n: number) => `${summary.total ? (n / summary.total) * 100 : 0}%`;
  const meter = h('div', { class: 'meter' }, h('i', { style: `width:${pct(summary.ok)};background:var(--good)` }), h('i', { style: `width:${pct(summary.failed)};background:var(--bad)` }));

  const filterBtn = (k: typeof state.filter, label: string) => on(h('button', { type: 'button', class: 'tab', 'aria-selected': String(state.filter === k) }, label), 'click', () => { state.filter = k; state.limit = 200; render(); });
  const search = on(h('input', { id: 'search', class: 'in search', placeholder: 'Search file names', value: state.search, type: 'search' }), 'input', (e) => { state.search = (e.target as HTMLInputElement).value; render(); });
  const csv = on(h('button', { type: 'button', class: 'btn small' }, 'Export CSV'), 'click', () => download('naming-check.csv', toCsv(results, state.conv), 'text/csv'));

  const list = h('ul', { class: 'results' });
  for (const r of shown.slice(0, state.limit)) {
    const fix = r.suggestion
      ? h('div', { class: 'fix' }, 'Suggested name', h('code', {}, r.suggestion), on(h('button', { type: 'button', class: 'linkbtn' }, 'Copy'), 'click', (e) => {
          const b = e.target as HTMLButtonElement;
          navigator.clipboard?.writeText(r.suggestion).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy not allowed here'; });
        }))
      : null;
    list.append(h('li', { class: `res ${r.ok ? 'good' : 'bad'}` },
      h('span', { class: 'dot', 'aria-label': r.ok ? 'OK' : 'Needs fixing', role: 'img' }),
      h('div', {},
        h('div', { class: 'fname' }, r.name),
        segments(r, state.conv),
        r.issues.length ? h('ul', { class: 'issues' }, ...r.issues.map((i) => h('li', {}, i.message))) : null,
        fix,
      )));
  }
  const more = shown.length > state.limit
    ? h('div', { class: 'more' }, `Showing ${state.limit} of ${shown.length}. `, on(h('button', { type: 'button', class: 'linkbtn' }, 'Show more'), 'click', () => { state.limit += 300; render(); }))
    : null;

  return h('section', { class: 'card', 'aria-live': 'polite' },
    h('div', { class: 'summary' },
      h('div', { class: 'stat' }, h('b', {}, String(summary.total)), h('span', {}, 'files checked')),
      h('div', { class: 'stat good' }, h('b', {}, String(summary.ok)), h('span', {}, 'correct')),
      h('div', { class: 'stat bad' }, h('b', {}, String(summary.failed)), h('span', {}, 'need fixing')),
      h('div', { class: 'stat warn' }, h('b', {}, String(summary.duplicates)), h('span', {}, 'duplicates')),
    ),
    meter,
    h('div', { class: 'toolbar' }, h('div', { class: 'filters' }, filterBtn('all', 'All'), filterBtn('bad', `Need fixing (${summary.failed})`), filterBtn('ok', 'Correct')), search, csv),
    shown.length ? list : h('div', { class: 'more' }, 'No files match.'),
    more,
  );
}

function inputCard() {
  const tab = (k: typeof state.tab, label: string) => on(h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(state.tab === k) }, label), 'click', () => { state.tab = k; render(); });
  let body: HTMLElement;
  if (state.tab === 'folder') {
    const folder = h('input', { type: 'file', id: 'folder', class: 'sr', webkitdirectory: true, multiple: true });
    const files = h('input', { type: 'file', id: 'files', class: 'sr', multiple: true });
    on(folder, 'change', () => setNames([...(folder.files ?? [])].map((f) => f.name), 'folder'));
    on(files, 'change', () => setNames([...(files.files ?? [])].map((f) => f.name), 'files'));
    const drop = h('label', { class: 'drop', for: 'folder' }, h('strong', {}, 'Choose a folder or drop files here'), 'Sub-folders are included. Only file names are read.');
    on(drop, 'dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    on(drop, 'dragleave', () => drop.classList.remove('over'));
    on(drop, 'drop', async (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const dt = (e as DragEvent).dataTransfer;
      if (dt) setNames(await filesFromDrop(dt), 'drop');
    });
    body = h('div', {}, folder, files, drop, h('div', { class: 'input-actions' }, h('label', { for: 'files', class: 'linkbtn' }, 'Pick individual files instead'), state.names.length ? `${state.names.length} file names loaded` : ''));
  } else {
    const ta = on(h('textarea', { id: 'paste', class: 'in', spellcheck: 'false', placeholder: 'Paste file names, one per line — for example a column copied from your register or a folder listing' }), 'input', (e) => { state.paste = (e.target as HTMLTextAreaElement).value; });
    ta.value = state.paste;
    const go = on(h('button', { type: 'button', class: 'btn' }, 'Check names'), 'click', () => setNames(state.paste.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), 'paste'));
    body = h('div', {}, ta, h('div', { class: 'input-actions' }, go));
  }
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Files'), h('div', { class: 'tabs', role: 'tablist' }, tab('folder', 'Folder'), tab('paste', 'Paste names'))),
    h('div', { class: 'card-body' }, body, alertMsg ? h('p', { class: 'hint', role: 'alert', style: 'color:var(--bad)' }, alertMsg) : null),
  );
}

function logo() {
  return h('img', { src: './logo.svg?v=2', class: 'logo', alt: '', width: 40, height: 40 });
}

/* ---------- render (keeps focus and caret across re-renders) ---------- */
function render() {
  const active = document.activeElement as HTMLInputElement | null;
  const focusId = active?.id;
  const caret = active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  document.getElementById('app')!.replaceChildren(
    h('div', { class: 'wrap' },
      h('header', { class: 'top' },
        h('div', { class: 'top-l' }, h('a', { class: 'back', href: '../', 'aria-label': 'Back to all tools' }, h('span', { 'aria-hidden': 'true' }, '‹'), h('span', { class: 'back-t' }, 'All tools')),
          h('a', { class: 'brand', href: './' }, logo(), h('span', {}, h('span', { class: 'brand-name' }, 'Vynoriq NameGuard'), h('small', {}, 'Free and open source')))),
        h('nav', {}, h('a', { href: '/academy/' }, 'Academy'), h('a', { href: 'https://github.com/vynoriq/nameguard' }, 'GitHub')),
      ),
      h('main', {},
        h('section', { class: 'hero' },
          h('h1', {}, 'Every file name checked against your naming convention.'),
          h('p', { class: 'lead' }, 'Drop a folder of drawings and documents. Each name is split into its fields — project, originator, level, type, role, number, revision — and every field that breaks the rule is shown with the reason and, where possible, the corrected name. ISO 19650 codes are built in and every rule is editable.'),
        ),
        h('div', { class: 'workspace' },
          h('aside', {}, conventionCard(), h('p', { class: 'privacy' }, 'Runs in your browser. Files are never uploaded; only their names are read.')),
          h('div', {}, inputCard(), resultsCard()),
        ),
      ),
      h('footer', {}, h('span', {}, 'Made by Vynoriq · Open source under the MIT license · Part of the Vynoriq CDE project'), h('span', {}, 'Not affiliated with BSI or ISO')),
    ),
  );
  if (focusId) {
    const el = document.getElementById(focusId) as HTMLInputElement | null;
    el?.focus();
    if (el && caret && caret[0] != null) try { el.setSelectionRange(caret[0], caret[1] ?? caret[0]); } catch { /* not a text input */ }
  }
}

render();
