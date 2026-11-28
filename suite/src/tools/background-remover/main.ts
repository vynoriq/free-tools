import { btn, download, dropZone, h, icon, loadImage, mount, on, shell, toast } from '../../kit/kit';
import { pipe, progressBar } from '../../kit/ai';
import './style.css';

const META = { name: 'Background Remover', tagline: 'Cut out people and products', slug: 'background-remover' };
const MODEL = 'onnx-community/ormbg-ONNX'; // Apache-2.0, an open re-training of the IS-Net background model
const BGS: [string, string][] = [['none', 'See-through'], ['#ffffff', 'White'], ['#f2f2f2', 'Light grey'], ['#000000', 'Black'], ['#3ff5ec', 'Cyan'], ['#ffe14d', 'Yellow']];
let src: HTMLImageElement | null = null;
let name = 'image';
let cut: HTMLCanvasElement | null = null; // the cut-out with transparency
let bg = 'none';
let busy = false;
const ui = progressBar();

async function open(files: File[]) {
  const f = files[0]; if (!f) return;
  try { src = await loadImage(URL.createObjectURL(f)); name = f.name.replace(/\.[a-z0-9]+$/i, ''); cut = null; render(); void run(); }
  catch (e) { toast((e as Error).message, 'bad'); }
}

async function run() {
  if (!src || busy) return;
  busy = true; render();
  try {
    type Img = { toCanvas: () => HTMLCanvasElement | OffscreenCanvas };
    type Seg = (input: string) => Promise<Img | Img[]>;
    const seg = await pipe<Seg>('background-removal', MODEL, ui, { dtype: 'int8' });
    ui.set('Finding the subject…', 100);
    const r = await seg(src.src);
    const out = Array.isArray(r) ? r[0]! : r;
    const c = out.toCanvas();
    const canvas = h('canvas', { width: c.width, height: c.height });
    canvas.getContext('2d')!.drawImage(c as CanvasImageSource, 0, 0);
    cut = canvas;
  } catch (e) {
    console.error(e);
    toast(`Could not remove the background: ${(e as Error).message}`, 'bad');
  } finally { busy = false; ui.done(); render(); }
}

function composed(): HTMLCanvasElement {
  const c = h('canvas', { width: cut!.width, height: cut!.height });
  const ctx = c.getContext('2d')!;
  if (bg !== 'none') { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.drawImage(cut!, 0, 0);
  return c;
}

async function save(type: 'image/png' | 'image/jpeg') {
  if (!cut) return;
  if (type === 'image/jpeg' && bg === 'none') bg = '#ffffff';
  const b = await new Promise<Blob | null>((r) => composed().toBlob(r, type, 0.92));
  if (b) download(b, `${name}-cutout.${type === 'image/png' ? 'png' : 'jpg'}`);
  render();
}

function render() {
  const body = !src
    ? h('div', { class: 'br-start' }, dropZone({ accept: 'image/*', multiple: false, title: 'Choose a photo', hint: 'People, products, pets. JPG, PNG or WebP.', icon: 'image', onFiles: (f) => void open(f) }),
      h('p', { class: 'k-note' }, 'The first time, the AI model (about 42 MB) is downloaded once and kept by your browser. After that it works even offline.'))
    : h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' },
        h('h2', {}, 'Background'),
        h('div', { class: 'br-bgs' }, ...BGS.map(([v, l]) => on(h('button', { type: 'button', class: `br-bg${bg === v ? ' on' : ''}${v === 'none' ? ' none' : ''}`, style: v === 'none' ? '' : `background:${v}`, 'aria-label': l, title: l }), 'click', () => { bg = v; render(); }))),
        h('div', { class: 'br-acts' },
          btn([icon('download', 17), 'Save PNG'], () => void save('image/png'), 'primary', { disabled: !cut }),
          btn([icon('download', 17), 'Save JPG'], () => void save('image/jpeg'), '', { disabled: !cut }),
          btn('Use another photo', () => { src = null; cut = null; render(); }, 'sm')),
        h('p', { class: 'k-muted k-small' }, 'PNG keeps the see-through background. JPG always gets a colour behind it.'), ui.bar),
      h('section', { class: 'k-card br-view' },
        h('figure', {}, h('img', { src: src.src, alt: 'Original' }), h('figcaption', {}, 'Original')),
        h('figure', { class: `br-out${bg === 'none' ? ' checker' : ''}`, style: bg === 'none' ? '' : `background:${bg}` },
          cut ? h('img', { src: cut.toDataURL('image/png'), alt: 'Cut out' }) : h('div', { class: 'br-wait' }, busy ? 'Working…' : 'Waiting'), h('figcaption', {}, 'Result'))));
  mount(shell(META, { title: 'Remove the background from any photo.', lead: 'Cut out people, products and pets in a few seconds, then keep it see-through or put a clean colour behind it. Great for Amazon, Daraz and Instagram product photos. Free instead of remove.bg, and the photo never leaves your device.' }, body));
}

render();
