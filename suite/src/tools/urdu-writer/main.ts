import { btn, download, field, h, icon, mount, on, shell, store, toast } from '../../kit/kit';
import { KEYMAP } from '../urdu/translit';
import { wrapLines } from './layout';
import './style.css';

const META = { name: 'Urdu Writer', tagline: 'Type Urdu in Nastaliq', slug: 'urdu-writer' };
const KEY = 'vy_uw_v1';
const BGS: Record<string, string> = { white: '#ffffff', cream: '#fbf4e4', night: '#0b1020', emerald: '#0f3b2e', rose: '#3a1020', aurora: 'linear-gradient(135deg,#0e4a55,#3b2a7a)' };
const st = store.json(KEY, { text: '', size: 42, line: 2.1, color: '#111111', bg: 'cream', align: 'center' as 'center' | 'right', phonetic: true, width: 1080 });
const incoming = store.get('vy_uw_in');
if (incoming) { st.text = incoming; try { localStorage.removeItem('vy_uw_in'); } catch { /* ignore */ } }
const keep = () => store.set(KEY, JSON.stringify(st));

let area!: HTMLTextAreaElement;
function paintPreview() {
  const box = document.querySelector<HTMLElement>('.uw-poster');
  if (!box) return;
  box.style.background = BGS[st.bg] ?? '#fff';
  box.style.color = st.color;
  box.style.fontSize = `${st.size}px`;
  box.style.lineHeight = String(st.line);
  box.style.textAlign = st.align;
  box.textContent = st.text || 'یہاں اردو لکھیں';
}

function insert(s: string) {
  const a = area.selectionStart, b = area.selectionEnd;
  area.setRangeText(s, a, b, 'end');
  st.text = area.value; keep(); paintPreview();
}

async function toPng(): Promise<Blob> {
  await document.fonts.load(`${st.size}px Nastaliq`);
  const scale = 2, W = st.width, pad = Math.round(st.size * 1.2);
  const c = h('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = `${st.size}px Nastaliq, 'Noto Nastaliq Urdu', serif`;
  ctx.direction = 'rtl';
  const lines = wrapLines(st.text || ' ', W - 2 * pad, (s) => ctx.measureText(s).width);
  const lh = st.size * st.line;
  const H = Math.round(lines.length * lh + pad * 2);
  c.width = W * scale; c.height = H * scale;
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  const bg = BGS[st.bg] ?? '#fff';
  if (bg.startsWith('linear')) { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#0e4a55'); gr.addColorStop(1, '#3b2a7a'); g.fillStyle = gr; } else g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.font = ctx.font; g.direction = 'rtl'; g.fillStyle = st.color; g.textBaseline = 'middle';
  g.textAlign = st.align === 'center' ? 'center' : 'right';
  const x = st.align === 'center' ? W / 2 : W - pad;
  lines.forEach((l, i) => g.fillText(l, x, pad + lh * i + lh / 2));
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
}

function render() {
  area = h('textarea', { class: 'uw-area', dir: 'rtl', lang: 'ur', spellcheck: 'false', placeholder: 'یہاں اردو لکھیں… (phonetic keyboard: press a for ا, b for ب)', 'aria-label': 'Urdu text' });
  area.value = st.text;
  on(area, 'input', () => { st.text = area.value; keep(); paintPreview(); });
  on(area, 'keydown', (e) => {
    const k = e as KeyboardEvent;
    if (!st.phonetic || k.ctrlKey || k.metaKey || k.altKey || k.key.length !== 1) return;
    const m = KEYMAP[k.key];
    if (m) { k.preventDefault(); insert(m); }
  });
  const ph = h('input', { type: 'checkbox', checked: st.phonetic });
  on(ph, 'change', () => { st.phonetic = ph.checked; keep(); render(); });
  const size = h('input', { type: 'range', min: 20, max: 90, value: st.size });
  on(size, 'input', () => { st.size = Number(size.value); keep(); paintPreview(); });
  const line = h('input', { type: 'range', min: 1.4, max: 3, step: 0.1, value: st.line });
  on(line, 'input', () => { st.line = Number(line.value); keep(); paintPreview(); });
  const color = h('input', { type: 'color', value: st.color, class: 'uw-color' });
  on(color, 'input', () => { st.color = color.value; keep(); paintPreview(); });
  const bgs = h('div', { class: 'uw-bgs' }, ...Object.entries(BGS).map(([k, v]) => on(h('button', { type: 'button', class: `uw-bg${st.bg === k ? ' on' : ''}`, style: `background:${v}`, 'aria-label': k }), 'click', () => {
    st.bg = k; if (['night', 'emerald', 'rose', 'aurora'].includes(k) && st.color === '#111111') st.color = '#ffffff'; if (['white', 'cream'].includes(k) && st.color === '#ffffff') st.color = '#111111';
    keep(); render();
  })));
  const align = h('div', { class: 'k-seg' }, ...([['right', 'Right'], ['center', 'Centre']] as const).map(([v, l]) => on(h('button', { type: 'button', 'aria-pressed': String(st.align === v) }, l), 'click', () => { st.align = v; keep(); render(); })));
  const keys = h('div', { class: 'uw-keys', 'aria-label': 'Phonetic key chart' }, ...Object.entries(KEYMAP).filter(([k]) => /[A-Za-z']/.test(k)).map(([k, v]) =>
    on(h('button', { type: 'button', class: 'uw-key', title: `Key ${k}` }, h('b', {}, v), h('small', {}, k)), 'click', () => { area.focus(); insert(v); })));
  mount(shell(META, { title: 'Write Urdu in beautiful Nastaliq.', lead: 'Type with a phonetic keyboard on any computer (press a for ا, b for ب, Shift+T for ٹ), style it, and save it as a picture for WhatsApp, Facebook or a poster, or print it to PDF. Free instead of InPage, using the open Noto Nastaliq Urdu font.' },
    h('div', { class: 'k-grid2 uw-grid' },
      h('aside', { class: 'k-card' },
        h('h2', {}, 'Write'), area,
        h('label', { class: 'k-check' }, ph, 'Phonetic keyboard (English keys type Urdu letters)'),
        st.phonetic ? keys : h('p', { class: 'k-muted k-small' }, 'Phonetic keyboard is off: use your own Urdu keyboard, or paste text.'),
        h('h2', { class: 'uw-h2' }, 'Style'),
        field('Size', size), field('Line spacing', line),
        h('div', { class: 'k-field' }, h('label', {}, 'Background'), bgs),
        h('div', { class: 'uw-two' }, h('div', { class: 'k-field' }, h('label', {}, 'Text colour'), color), h('div', { class: 'k-field' }, h('label', {}, 'Align'), align))),
      h('section', { class: 'uw-out' },
        h('div', { class: 'uw-poster', dir: 'rtl', lang: 'ur' }),
        h('div', { class: 'k-row' },
          btn([icon('image', 17), 'Save picture (PNG)'], async () => { download(await toPng(), 'urdu.png'); }, 'primary', { disabled: false }),
          btn([icon('print', 17), 'Print or save PDF'], () => window.print()),
          btn([icon('copy', 17), 'Copy text'], async () => { try { await navigator.clipboard.writeText(st.text); toast('Copied.'); } catch { toast('Copy did not work in this browser.', 'bad'); } }),
          btn('Clear', () => { st.text = ''; keep(); render(); }, 'danger')),
        h('p', { class: 'k-muted k-small' }, 'For PDF: choose "Save as PDF" in the print window.')))));
  paintPreview();
}

render();
