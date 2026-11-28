import { btn, download, dropZone, h, icon, loadImage, mount, on, shell, toast } from '../../kit/kit';
import { pipe, progressBar } from '../../kit/ai';
import { fitSize } from '../image-squeeze/core';
import './style.css';

const META = { name: 'Image Upscaler', tagline: 'Make small images sharp and large', slug: 'image-upscaler' };
const MODEL = 'Xenova/swin2SR-classical-sr-x2-64';
const MAX_IN = 512; // longest side fed to the model: the AI runs on the processor, so bigger pictures take minutes
let src: HTMLImageElement | null = null;
let name = 'image';
let out: HTMLCanvasElement | null = null;
let busy = false;
let split = 50;
const ui = progressBar();

async function open(files: File[]) {
  const f = files[0]; if (!f) return;
  try { src = await loadImage(URL.createObjectURL(f)); name = f.name.replace(/\.[a-z0-9]+$/i, ''); out = null; render(); }
  catch (e) { toast((e as Error).message, 'bad'); }
}

async function run() {
  if (!src || busy) return;
  busy = true; render();
  try {
    const { w, h: hh } = fitSize(src.naturalWidth, src.naturalHeight, MAX_IN, MAX_IN);
    if (w < src.naturalWidth) toast(`Large picture: it is first reduced to ${w}×${hh}, then doubled.`, 'bad');
    const input = h('canvas', { width: w, height: hh });
    input.getContext('2d')!.drawImage(src, 0, 0, w, hh);
    type Img = { toCanvas: () => HTMLCanvasElement | OffscreenCanvas };
    const up = await pipe<(i: string) => Promise<Img | Img[]>>('image-to-image', MODEL, ui);
    ui.set('Adding detail… this can take a minute', 100);
    const rr = await up(input.toDataURL('image/png'));
    const c = (Array.isArray(rr) ? rr[0]! : rr).toCanvas();
    out = h('canvas', { width: c.width, height: c.height });
    out.getContext('2d')!.drawImage(c as CanvasImageSource, 0, 0);
    toast(`Done: ${w}×${hh} → ${out.width}×${out.height}.`);
  } catch (e) {
    console.error(e);
    toast(`Could not upscale: ${(e as Error).message}`, 'bad');
  } finally { busy = false; ui.done(); render(); }
}

function compare(): HTMLElement {
  const after = h('img', { src: out ? out.toDataURL('image/png') : src!.src, alt: 'Upscaled' });
  const before = h('img', { src: src!.src, alt: 'Original', class: 'up-before', style: `clip-path: inset(0 ${100 - split}% 0 0)` });
  const knob = h('input', { type: 'range', min: 0, max: 100, value: split, class: 'up-knob', 'aria-label': 'Compare before and after' });
  on(knob, 'input', () => { split = Number(knob.value); before.style.clipPath = `inset(0 ${100 - split}% 0 0)`; line.style.left = `${split}%`; });
  const line = h('span', { class: 'up-line', style: `left:${split}%` });
  return h('div', { class: 'up-cmp' }, after, before, line, knob, h('span', { class: 'up-tag l' }, 'Before'), h('span', { class: 'up-tag r' }, 'After'));
}

function render() {
  const body = !src
    ? h('div', { class: 'up-start' }, dropZone({ accept: 'image/*', multiple: false, title: 'Choose a small or blurry picture', hint: 'Logos, old photos, screenshots. JPG, PNG or WebP.', icon: 'image', onFiles: (f) => void open(f) }),
      h('p', { class: 'k-note' }, 'The first time, the AI model (about 4 MB) is downloaded once. Big pictures are slow in a browser, so they are reduced to 512 px first (the result is 1024 px).'))
    : h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' },
        h('h2', {}, 'Upscale 2×'),
        h('p', { class: 'k-muted k-small' }, `Original: ${src.naturalWidth}×${src.naturalHeight}`, out ? ` · New: ${out.width}×${out.height}` : ''),
        h('div', { class: 'up-acts' },
          btn([icon('image', 17), out ? 'Run again' : 'Make it sharp'], () => void run(), out ? '' : 'primary', { disabled: busy }),
          btn([icon('download', 17), 'Save PNG'], async () => { const b = await new Promise<Blob | null>((r) => out!.toBlob(r, 'image/png')); if (b) download(b, `${name}-2x.png`); }, out ? 'primary' : '', { disabled: !out }),
          btn('Use another picture', () => { src = null; out = null; render(); }, 'sm')),
        ui.bar),
      h('section', { class: 'k-card' }, compare(), h('p', { class: 'k-muted k-small' }, 'Drag the slider to compare.')));
  mount(shell(META, { title: 'Make small pictures sharp and twice as large.', lead: 'An AI model adds real detail when it doubles the size, so logos, old photos and screenshots look clean instead of blurry. Free instead of Topaz Gigapixel, and your picture stays on your device.' }, body));
}

render();
