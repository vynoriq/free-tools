import { btn, download, dropZone, field, h, icon, loadImage, mount, on, shell, toast } from '../../kit/kit';
import { bestSheet, mmToPx, PRESETS, type Preset } from './core';
import './style.css';

const META = { name: 'Passport Photo', tagline: 'Visa and passport photo sizes', slug: 'passport-photo' };

let img: HTMLImageElement | null = null;
let preset: Preset = PRESETS[0]!;
const view = { zoom: 1, x: 0, y: 0, rot: 0, bright: 0, contrast: 0 };
const FRAME_W = 300; // on-screen frame width (px)

const frameH = () => Math.round(FRAME_W * preset.h / preset.w);

/** Draw the photo into ctx as it appears in the frame, scaled to outW × outH. */
function paint(ctx: CanvasRenderingContext2D, outW: number, outH: number) {
  if (!img) return;
  const k = outW / FRAME_W;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, outW, outH);
  ctx.save();
  ctx.filter = `brightness(${100 + view.bright}%) contrast(${100 + view.contrast}%)`;
  const base = Math.max(FRAME_W / img.naturalWidth, frameH() / img.naturalHeight);
  const s = base * view.zoom * k;
  ctx.translate(outW / 2 + view.x * k, outH / 2 + view.y * k);
  ctx.rotate((view.rot * Math.PI) / 180);
  ctx.drawImage(img, (-img.naturalWidth * s) / 2, (-img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  ctx.restore();
}

let editCanvas: HTMLCanvasElement | null = null;
function redraw() {
  if (!editCanvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  editCanvas.width = FRAME_W * dpr; editCanvas.height = frameH() * dpr;
  paint(editCanvas.getContext('2d')!, editCanvas.width, editCanvas.height);
}

async function open(files: File[]) {
  const f = files[0]; if (!f) return;
  try {
    img = await loadImage(URL.createObjectURL(f));
    Object.assign(view, { zoom: 1, x: 0, y: 0, rot: 0, bright: 0, contrast: 0 });
    render();
  } catch (e) { toast((e as Error).message, 'bad'); }
}

function photoBlob(): Promise<Blob> {
  const w = mmToPx(preset.w), hh = mmToPx(preset.h);
  const c = h('canvas', { width: w, height: hh });
  paint(c.getContext('2d')!, w, hh);
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.95));
}

async function sheetBlob(): Promise<Blob> {
  const w = mmToPx(preset.w), hh = mmToPx(preset.h), gap = mmToPx(2);
  const sh = bestSheet(w, hh, gap);
  const c = h('canvas', { width: sh.w, height: sh.h });
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sh.w, sh.h);
  const one = h('canvas', { width: w, height: hh });
  paint(one.getContext('2d')!, w, hh);
  ctx.strokeStyle = '#c8ccd6'; ctx.lineWidth = 2;
  for (const s of sh.spots) { ctx.drawImage(one, s.x, s.y); ctx.strokeRect(s.x - 1, s.y - 1, w + 2, hh + 2); }
  ctx.fillStyle = '#8a90a0'; ctx.font = '22px Arial';
  ctx.fillText(`${preset.label} · ${preset.w}×${preset.h} mm · print at 100% on 4×6 in (10×15 cm) photo paper · vynoriq.com/tools`, 20, sh.h - 14);
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.95));
}

function editor(): HTMLElement {
  editCanvas = h('canvas', { class: 'pp-canvas', style: `width:${FRAME_W}px;height:${frameH()}px`, 'aria-label': 'Photo in the frame. Drag to move.' });
  const guide = h('div', { class: 'pp-guide', 'aria-hidden': 'true' }, h('span', { class: 'pp-oval' }), h('span', { class: 'pp-top' }), h('span', { class: 'pp-chin' }));
  const frame = h('div', { class: 'pp-frame', style: `width:${FRAME_W}px;height:${frameH()}px` }, editCanvas, guide);
  let drag: { x: number; y: number; vx: number; vy: number } | null = null;
  on(frame, 'pointerdown', (e) => { const p = e as PointerEvent; drag = { x: p.clientX, y: p.clientY, vx: view.x, vy: view.y }; frame.setPointerCapture(p.pointerId); });
  on(frame, 'pointermove', (e) => { if (!drag) return; const p = e as PointerEvent; view.x = drag.vx + p.clientX - drag.x; view.y = drag.vy + p.clientY - drag.y; redraw(); });
  on(frame, 'pointerup', () => { drag = null; });
  on(frame, 'wheel', (e) => { e.preventDefault(); view.zoom = Math.min(6, Math.max(0.5, view.zoom * ((e as WheelEvent).deltaY < 0 ? 1.06 : 1 / 1.06))); zoom.value = String(view.zoom); redraw(); }, { passive: false });
  const slider = (label: string, key: 'zoom' | 'rot' | 'bright' | 'contrast', min: number, max: number, step: number) => {
    const i = h('input', { type: 'range', min, max, step, value: view[key] });
    on(i, 'input', () => { view[key] = Number(i.value); redraw(); });
    return [i, field(label, i)] as const;
  };
  const [zoom, zf] = slider('Zoom', 'zoom', 0.5, 6, 0.01);
  const [, rf] = slider('Straighten', 'rot', -15, 15, 0.5);
  const [, bf] = slider('Brightness', 'bright', -40, 40, 1);
  const [, cf] = slider('Contrast', 'contrast', -40, 40, 1);
  requestAnimationFrame(redraw);
  return h('div', { class: 'pp-edit' },
    h('div', { class: 'pp-stage' }, frame, h('p', { class: 'k-muted k-small' }, 'Drag the photo and zoom until the top of the head touches the upper line and the chin sits on the lower line.')),
    h('div', {}, zf, rf, bf, cf,
      btn('Reset', () => { Object.assign(view, { zoom: 1, x: 0, y: 0, rot: 0, bright: 0, contrast: 0 }); render(); }, 'sm')));
}

function side(): HTMLElement {
  const sel = h('select', {}, ...PRESETS.map((p) => h('option', { value: p.id, selected: p.id === preset.id }, `${p.label} — ${p.w}×${p.h} mm`)));
  on(sel, 'change', () => { preset = PRESETS.find((p) => p.id === sel.value)!; render(); });
  return h('aside', { class: 'k-card' },
    h('h2', {}, 'Photo size'), field('Country and document', sel, preset.note),
    h('p', { class: 'k-small k-muted' }, `${mmToPx(preset.w)}×${mmToPx(preset.h)} pixels at 300 dpi.`),
    h('div', { class: 'pp-acts' },
      btn([icon('download', 17), 'Download photo'], async () => { download(await photoBlob(), `passport-photo-${preset.id}-${preset.w}x${preset.h}mm.jpg`); }, 'primary', { disabled: !img }),
      btn([icon('print', 17), 'Download 4×6 print sheet'], async () => { download(await sheetBlob(), `passport-photo-sheet-${preset.id}-4x6in.jpg`); toast('Print it at 100% (actual size) on 4×6 inch photo paper, then cut along the lines.'); }, '', { disabled: !img }),
      img ? btn('Use another photo', () => { img = null; render(); }, 'sm') : null),
    h('ul', { class: 'pp-tips' },
      h('li', {}, 'Stand in front of a plain white or light wall, in daylight.'),
      h('li', {}, 'Look straight at the camera with a neutral face, mouth closed.'),
      h('li', {}, 'Hold the phone at eye level, about one arm away.'),
      h('li', {}, 'Rules change. Check the size with the office before printing.')));
}

function render() {
  const main = img ? editor() : dropZone({ accept: 'image/*', multiple: false, title: 'Choose your photo', hint: 'A clear phone photo works. It stays on your device.', icon: 'image', onFiles: (f) => void open(f) });
  mount(shell(META, { title: 'Passport and visa photos at the right size.', lead: 'Pick the country, line up your face with the guide, and download the photo at the exact size plus a 4×6 inch sheet you can print at any photo shop. Free instead of studio photo apps, and your photo is never uploaded.' },
    h('div', { class: 'k-grid2' }, side(), h('section', { class: 'k-card' }, main))));
}

render();
