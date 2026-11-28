import { btn, download, dropZone, field, fmtBytes, h, icon, loadImage, mount, on, shell, toast } from '../../kit/kit';
import { fitSize, outName, PRESETS, saving, type Fmt } from './core';
import './style.css';

const META = { name: 'Image Squeeze', tagline: 'Compress and resize photos', slug: 'image-squeeze' };

interface Item { id: string; file: File; url: string; w: number; h: number; out?: Blob; outW?: number; outH?: number; err?: string }
const items: Item[] = [];
const set = { maxW: 1600, maxH: 1600, fmt: 'image/jpeg' as Fmt, q: 0.8, preset: 'whatsapp' };
let run = 0;

async function add(files: File[]) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) { toast(`${f.name} is not a picture.`, 'bad'); continue; }
    const url = URL.createObjectURL(f);
    try { const img = await loadImage(url); items.push({ id: Math.random().toString(36).slice(2), file: f, url, w: img.naturalWidth, h: img.naturalHeight }); }
    catch { URL.revokeObjectURL(url); toast(`${f.name} could not be opened (HEIC photos need to be saved as JPEG first).`, 'bad'); }
  }
  void process();
}

async function squeeze(it: Item): Promise<void> {
  const img = await loadImage(it.url);
  const { w, h: hh } = fitSize(img.naturalWidth, img.naturalHeight, set.maxW, set.maxH);
  const c = h('canvas', { width: w, height: hh });
  const ctx = c.getContext('2d')!;
  if (set.fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, hh);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, set.fmt, set.fmt === 'image/png' ? undefined : set.q));
  if (!blob) throw new Error('This browser cannot save that format.');
  if (blob.type !== set.fmt) throw new Error('This browser cannot save WebP. Choose JPEG.');
  it.out = blob; it.outW = w; it.outH = hh; it.err = undefined;
}

async function process() {
  const me = ++run;
  for (const it of items) { it.out = undefined; it.err = undefined; }
  render();
  for (const it of items) {
    if (me !== run) return;
    try { await squeeze(it); } catch (e) { it.err = (e as Error).message; }
    render();
  }
}

function totals() {
  const done = items.filter((i) => i.out);
  const a = done.reduce((s, i) => s + i.file.size, 0), b = done.reduce((s, i) => s + i.out!.size, 0);
  return { a, b, n: done.length };
}

async function downloadAll() {
  const done = items.filter((i) => i.out);
  for (const it of done) { download(it.out!, outName(it.file.name, set.fmt)); await new Promise((r) => setTimeout(r, 220)); }
  toast(`${done.length} photo${done.length === 1 ? '' : 's'} saved.`);
}

function settings(): HTMLElement {
  const presets = h('div', { class: 'k-seg', role: 'group', 'aria-label': 'Preset' }, ...PRESETS.map((p) => on(h('button', { type: 'button', 'aria-pressed': String(set.preset === p.id) }, p.label), 'click', () => {
    Object.assign(set, { maxW: p.maxW, maxH: p.maxH, fmt: p.fmt, q: p.q, preset: p.id }); void process();
  })));
  const mw = h('input', { type: 'number', min: 0, value: set.maxW || '', placeholder: 'No limit', inputmode: 'numeric' });
  const mh = h('input', { type: 'number', min: 0, value: set.maxH || '', placeholder: 'No limit', inputmode: 'numeric' });
  const apply = () => { set.maxW = Math.max(0, Number(mw.value) || 0); set.maxH = Math.max(0, Number(mh.value) || 0); set.preset = ''; void process(); };
  on(mw, 'change', apply); on(mh, 'change', apply);
  const fmt = h('select', {}, ...([['image/jpeg', 'JPEG (photos)'], ['image/webp', 'WebP (smallest, for websites)'], ['image/png', 'PNG (screenshots, keeps every pixel)']] as const)
    .map(([v, l]) => h('option', { value: v, selected: set.fmt === v }, l)));
  on(fmt, 'change', () => { set.fmt = fmt.value as Fmt; set.preset = ''; void process(); });
  const ql = h('b', {}, `${Math.round(set.q * 100)}%`);
  const q = h('input', { type: 'range', min: 0.3, max: 0.95, step: 0.05, value: set.q, disabled: set.fmt === 'image/png' });
  on(q, 'input', () => { ql.textContent = `${Math.round(Number(q.value) * 100)}%`; });
  on(q, 'change', () => { set.q = Number(q.value); set.preset = ''; void process(); });
  const t = totals();
  return h('aside', { class: 'k-card' },
    h('h2', {}, 'Settings'), presets,
    h('div', { class: 'is-two' }, field('Max width (px)', mw), field('Max height (px)', mh)),
    field('Save as', fmt),
    h('div', { class: 'k-field' }, h('label', {}, 'Quality ', ql), q, h('small', {}, set.fmt === 'image/png' ? 'PNG keeps every pixel, so quality does not apply.' : 'Around 75–80% looks the same to the eye and saves a lot.')),
    t.n ? h('div', { class: 'is-total' }, h('span', {}, 'Total'), h('b', {}, `${fmtBytes(t.a)} → ${fmtBytes(t.b)}`), h('small', {}, saving(t.a, t.b))) : null,
    h('div', { class: 'is-acts' },
      btn([icon('download', 17), `Download all (${t.n})`], () => void downloadAll(), 'primary', { disabled: !t.n }),
      btn('Clear', () => { items.splice(0).forEach((i) => URL.revokeObjectURL(i.url)); render(); }, 'danger', { disabled: !items.length })));
}

function row(it: Item): HTMLElement {
  const status = it.err ? h('span', { class: 'k-pill bad' }, it.err)
    : it.out ? h('span', { class: `k-pill ${it.out.size < it.file.size ? 'good' : 'warn'}` }, saving(it.file.size, it.out.size))
      : h('span', { class: 'k-pill info' }, 'Working…');
  return h('li', { class: 'is-row' },
    h('img', { src: it.url, alt: '', loading: 'lazy' }),
    h('div', { class: 'is-info' }, h('b', { title: it.file.name }, it.file.name),
      h('small', {}, `${it.w}×${it.h} · ${fmtBytes(it.file.size)}`, it.out ? ` → ${it.outW}×${it.outH} · ${fmtBytes(it.out.size)}` : '')),
    status,
    h('div', { class: 'k-row' },
      btn(icon('download', 16), () => it.out && download(it.out, outName(it.file.name, set.fmt)), 'icon sm', { 'aria-label': 'Download', disabled: !it.out }),
      btn(icon('close', 16), () => { items.splice(items.indexOf(it), 1); URL.revokeObjectURL(it.url); render(); }, 'icon sm danger', { 'aria-label': 'Remove' })));
}

function render() {
  const drop = dropZone({ accept: 'image/*', title: 'Add photos', hint: 'Drop as many as you like, or click to choose. JPEG, PNG, WebP.', icon: 'image', onFiles: (f) => void add(f) });
  const body = items.length
    ? h('div', { class: 'k-grid2' }, settings(), h('section', { class: 'k-card' }, h('ul', { class: 'is-list' }, ...items.map(row)), drop))
    : h('div', { class: 'is-start' }, drop, h('p', { class: 'k-muted k-small' }, 'Tip: the WhatsApp / email preset usually makes a phone photo 5–10 times smaller while it still looks the same.'));
  mount(shell(META, { title: 'Make photos smaller without losing how they look.', lead: 'Compress and resize a whole batch of photos for WhatsApp, email or your website. Pick JPEG, WebP or PNG and see the saving before you download. Free instead of TinyPNG Pro, and nothing is uploaded.' }, body));
}

render();
