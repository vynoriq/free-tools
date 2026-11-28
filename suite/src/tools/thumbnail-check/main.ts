import { btn, dropZone, field, h, icon, loadImage, mount, on, pickFiles, shell, store, toast } from '../../kit/kit';
import { checkThumb, imageStats, truncate, type Check } from './core';
import './style.css';

const META = { name: 'Thumbnail Check', tagline: 'See your thumbnail before you post', slug: 'thumbnail-check' };

interface Thumb { url: string; w: number; h: number; size: number; type: string; stats: { brightness: number; contrast: number } }
let mine: Thumb | null = null;
const others: string[] = [];
const st = store.json('vy_tc_v1', { title: '', channel: '', views: '12K views', age: '2 hours ago', dark: true, mode: 'home' as 'home' | 'search' | 'phone' | 'side' });
const keep = () => store.set('vy_tc_v1', JSON.stringify(st));

async function readThumb(f: File): Promise<Thumb> {
  const url = URL.createObjectURL(f);
  const img = await loadImage(url);
  const c = h('canvas', { width: 160, height: 90 });
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, 160, 90);
  return { url, w: img.naturalWidth, h: img.naturalHeight, size: f.size, type: f.type, stats: imageStats(ctx.getImageData(0, 0, 160, 90).data, 160, 90) };
}

async function setMine(files: File[]) {
  const f = files[0]; if (!f) return;
  try { mine = await readThumb(f); render(); } catch (e) { toast((e as Error).message, 'bad'); }
}

const PLACE = ['#2d3b55', '#4a2d55', '#2d554a', '#55452d', '#3a2d55', '#2d4a55'];
function card(kind: 'big' | 'row' | 'small', src: string | null, title: string, channel: string, meta: string, i = 0): HTMLElement {
  const pic = src ? h('img', { src, alt: '' }) : h('div', { class: 'tc-ph', style: `background:${PLACE[i % PLACE.length]}` });
  return h('div', { class: `tc-card ${kind}` },
    h('div', { class: 'tc-pic' }, pic, h('span', { class: 'tc-dur' }, ['12:04', '8:31', '21:47', '5:02', '14:10', '9:59'][i % 6]!)),
    h('div', { class: 'tc-txt' },
      kind !== 'small' ? h('span', { class: 'tc-avatar' }, (channel.trim()[0] ?? 'C').toUpperCase()) : null,
      h('div', {}, h('b', { class: 'tc-title' }, title), h('small', {}, channel), h('small', {}, meta))));
}

function feed(): HTMLElement {
  const title = st.title.trim() || 'Your video title goes here';
  const channel = st.channel.trim() || 'Your channel';
  const meta = `${st.views} · ${st.age}`;
  const fill = (n: number) => Array.from({ length: n }, (_, i) => others[i] ?? null);
  const mineCard = (k: 'big' | 'row' | 'small') => h('div', { class: 'tc-mine' }, card(k, mine?.url ?? null, k === 'small' ? truncate(title, 52) : title, channel, meta, 0));
  const other = (k: 'big' | 'row' | 'small', src: string | null, i: number) => card(k, src, ['How I fixed my studio sound for cheap', 'Top 10 mistakes beginners make', 'A full day of building, start to finish', 'Testing the cheapest gear online', 'I tried it for 30 days', 'Watch this before you buy'][i % 6]!, ['Other channel', 'Somebody else', 'Another creator'][i % 3]!, `${(i + 3) * 17}K views · ${i + 1} days ago`, i + 1);
  let body: HTMLElement;
  if (st.mode === 'home') body = h('div', { class: 'tc-grid' }, ...fill(5).map((s, i) => (i === 1 ? mineCard('big') : other('big', s, i))), other('big', fill(6)[5] ?? null, 5));
  else if (st.mode === 'search') body = h('div', { class: 'tc-list' }, other('row', fill(1)[0] ?? null, 0), mineCard('row'), other('row', fill(2)[1] ?? null, 1), other('row', fill(3)[2] ?? null, 2));
  else if (st.mode === 'phone') body = h('div', { class: 'tc-phone' }, h('div', { class: 'tc-phone-in' }, mineCard('big'), other('big', fill(1)[0] ?? null, 0)));
  else body = h('div', { class: 'tc-side' }, other('small', fill(1)[0] ?? null, 0), mineCard('small'), other('small', fill(2)[1] ?? null, 1), other('small', fill(3)[2] ?? null, 2), other('small', fill(4)[3] ?? null, 3));
  return h('div', { class: `tc-feed ${st.dark ? 'dark' : 'light'} m-${st.mode}` }, body);
}

function checks(): HTMLElement | null {
  if (!mine) return null;
  const list: Check[] = checkThumb(mine.w, mine.h, mine.size, mine.type, st.title);
  if (mine.stats.contrast < 38) list.push({ ok: 'warn', label: 'Low contrast', detail: 'Colours are close together, so it may fade into the page. Try brighter colours or a darker outline on text.' });
  if (mine.stats.brightness < 45) list.push({ ok: 'warn', label: 'Very dark', detail: 'Dark thumbnails disappear in dark mode.' });
  return h('ul', { class: 'tc-checks' }, ...list.map((c) => h('li', { class: c.ok === true ? 'ok' : c.ok === 'warn' ? 'warn' : 'bad' },
    icon(c.ok === true ? 'check' : 'alert', 17), h('span', {}, h('b', {}, c.label), h('small', {}, c.detail)))));
}

function side(): HTMLElement {
  const input = (k: 'title' | 'channel' | 'views' | 'age', ph: string) => { const i = h('input', { value: st[k], placeholder: ph, maxlength: k === 'title' ? 100 : 60 }); on(i, 'input', () => { st[k] = i.value; keep(); const f = document.querySelector('.tc-feed'); f?.replaceWith(feed()); const c = document.querySelector('.tc-checks'); const n = checks(); if (c && n) c.replaceWith(n); }); return i; };
  return h('aside', { class: 'k-card' },
    h('h2', {}, 'Your video'),
    mine ? h('div', { class: 'tc-cur' }, h('img', { src: mine.url, alt: '' }), btn('Change thumbnail', () => void pickFiles('image/*', false).then(setMine), 'sm')) : null,
    field('Title', input('title', 'Your video title')),
    field('Channel name', input('channel', 'Your channel')),
    h('div', { class: 'tc-two' }, field('Views', input('views', '12K views')), field('Posted', input('age', '2 hours ago'))),
    h('div', { class: 'k-field' }, h('label', {}, 'Compare with other thumbnails'),
      btn([icon('plus', 16), `Add competitors (${others.length})`], () => void pickFiles('image/*').then((f) => { f.slice(0, 6).forEach((x) => others.push(URL.createObjectURL(x))); others.splice(6); render(); }), 'sm'),
      h('small', {}, 'Put screenshots of thumbnails from your niche next to yours.')),
    checks());
}

function render() {
  const seg = h('div', { class: 'k-seg' }, ...([['home', 'Home'], ['search', 'Search'], ['phone', 'Phone'], ['side', 'Suggested']] as const).map(([k, l]) => on(h('button', { type: 'button', 'aria-pressed': String(st.mode === k) }, l), 'click', () => { st.mode = k; keep(); render(); })));
  const theme = h('div', { class: 'k-seg' }, ...([[true, 'Dark'], [false, 'Light']] as const).map(([v, l]) => on(h('button', { type: 'button', 'aria-pressed': String(st.dark === v) }, l), 'click', () => { st.dark = v; keep(); render(); })));
  const body = mine
    ? h('div', { class: 'k-grid2' }, side(), h('section', { class: 'k-card' }, h('div', { class: 'k-row tc-bar' }, seg, h('span', { class: 'k-grow' }), theme), feed(),
      h('p', { class: 'k-muted k-small' }, 'Your video is the one with the glowing outline. A mock-up for checking, not the real site.')))
    : h('div', { class: 'tc-start' }, dropZone({ accept: 'image/*', multiple: false, title: 'Add your thumbnail', hint: '1280×720 JPG or PNG. It stays on your device.', icon: 'image', onFiles: (f) => void setMine(f) }));
  mount(shell(META, { title: 'See your thumbnail the way viewers will.', lead: 'Check your thumbnail and title in the home feed, search results, on a phone and in suggested videos, in dark and light mode, next to other thumbnails from your niche. Size, shape and readability are checked too.' }, body));
}

render();
