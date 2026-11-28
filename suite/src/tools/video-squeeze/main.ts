import { btn, download, dropZone, field, fmtBytes, h, icon, mount, on, shell, toast } from '../../kit/kit';
import { progressBar } from '../../kit/ai';
import { bitrateFor, recordFormat, recordVideo, scaleTo } from '../../kit/media';
import './style.css';

const META = { name: 'Video Squeeze', tagline: 'Make videos small enough to send', slug: 'video-squeeze' };
const TARGETS = [
  { id: 'wa', label: 'WhatsApp (under 16 MB)', mb: 15 },
  { id: 'mail', label: 'Email (under 25 MB)', mb: 23 },
  { id: 'small', label: 'Very small (8 MB)', mb: 8 },
  { id: 'q', label: 'Keep good quality', mb: 0 },
];
let file: File | null = null;
let video: HTMLVideoElement | null = null;
const st = { target: 'wa', res: 720, start: 0, end: 0 };
const ui = progressBar();
let job: { cancelled: boolean } | null = null;

function open(files: File[]) {
  const f = files[0]; if (!f) return;
  if (!f.type.startsWith('video/')) { toast('Please choose a video file.', 'bad'); return; }
  file = f;
  video = h('video', { src: URL.createObjectURL(f), controls: true, playsinline: true, preload: 'metadata', class: 'vs-video' });
  on(video, 'loadedmetadata', () => { st.start = 0; st.end = Math.round((video!.duration || 0) * 10) / 10; render(); });
  on(video, 'error', () => toast('This browser cannot play this video, so it cannot shrink it either. Try Chrome or Edge.', 'bad'));
  render();
}

async function squeeze() {
  if (!video || !file) return;
  const dur = Math.max(0.5, st.end - st.start);
  const t = TARGETS.find((x) => x.id === st.target)!;
  const { w, h: hh } = scaleTo(video.videoWidth, video.videoHeight, st.res);
  const bitrate = t.mb ? bitrateFor(t.mb, dur) : Math.round(w * hh * 30 * 0.09);
  job = { cancelled: false };
  render();
  try {
    const out = await recordVideo({
      video, width: w, height: hh, start: st.start, end: st.end, bitrate, signal: job,
      draw: (ctx) => ctx.drawImage(video!, 0, 0, w, hh),
      onProgress: (p) => ui.set(`Making the smaller video… ${Math.round(p)}% (this takes as long as the clip plays)`, p),
    });
    const name = `${file.name.replace(/\.[a-z0-9]+$/i, '')}-small.${out.ext}`;
    download(out.blob, name);
    toast(`Saved ${name}: ${fmtBytes(file.size)} → ${fmtBytes(out.blob.size)}.`);
    if (t.mb && out.blob.size > t.mb * 1.15 * 1048576) toast('It came out a little bigger than planned. Choose "Very small" or a lower resolution.', 'bad');
  } catch (e) { if ((e as Error).message !== 'Stopped.') toast((e as Error).message, 'bad'); }
  finally { job = null; ui.done(); render(); }
}

function render() {
  if (!video || !file) {
    mount(shell(META, { title: 'Make a video small enough to send.', lead: 'Shrink a video for WhatsApp or email, lower the resolution and cut the start or end, right in your browser. Free instead of paid compressors, and the video never leaves your phone or computer.' },
      h('div', { class: 'vs-start' }, dropZone({ accept: 'video/*', multiple: false, title: 'Choose a video', hint: 'MP4, MOV or WebM. Works best in Chrome or Edge.', icon: 'upload', onFiles: open }),
        h('p', { class: 'k-note' }, `Your browser will save it as ${recordFormat().ext.toUpperCase()}. The squeeze plays the clip once in the background, so a 2-minute video takes about 2 minutes.`))));
    return;
  }
  const dur = video.duration || 0;
  const tgt = h('select', {}, ...TARGETS.map((t) => h('option', { value: t.id, selected: st.target === t.id }, t.label)));
  on(tgt, 'change', () => { st.target = tgt.value; render(); });
  const res = h('select', {}, ...[[1080, '1080p (Full HD)'], [720, '720p (good for phones)'], [480, '480p (smallest)'], [0, 'Keep the size']].map(([v, l]) => h('option', { value: v, selected: st.res === v }, String(l))));
  on(res, 'change', () => { st.res = Number(res.value); render(); });
  const num = (k: 'start' | 'end') => { const i = h('input', { type: 'number', min: 0, max: dur, step: 0.1, value: st[k], inputmode: 'decimal' }); on(i, 'change', () => { st[k] = Math.max(0, Math.min(dur, Number(i.value) || 0)); if (st.end <= st.start) st.end = dur; render(); }); return i; };
  const clip = Math.max(0, st.end - st.start);
  const t = TARGETS.find((x) => x.id === st.target)!;
  const size = scaleTo(video.videoWidth, video.videoHeight, st.res);
  const est = t.mb ? Math.min(t.mb, file.size / 1048576) : (size.w * size.h * 30 * 0.09 * clip) / 8 / 1048576;
  mount(shell(META, null,
    h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' },
        h('h2', {}, 'Settings'), field('Make it fit', tgt), field('Resolution', res),
        h('div', { class: 'vs-two' }, field('Start (seconds)', num('start')), field('End (seconds)', num('end'))),
        btn('Use the playing position as start', () => { st.start = Math.round(video!.currentTime * 10) / 10; if (st.end <= st.start) st.end = dur; render(); }, 'sm'),
        h('div', { class: 'vs-est' }, h('span', {}, 'Now'), h('b', {}, fmtBytes(file.size)), h('span', {}, 'About'), h('b', {}, `${est.toFixed(1)} MB`),
          h('span', {}, 'Size'), h('b', {}, `${size.w}×${size.h}`), h('span', {}, 'Length'), h('b', {}, `${clip.toFixed(1)} s`)),
        job ? btn([icon('close', 17), 'Stop'], () => { if (job) job.cancelled = true; }, 'danger') : btn([icon('download', 17), 'Squeeze and save'], () => void squeeze(), 'primary', { disabled: clip < 0.5 }),
        ui.bar,
        btn('Choose another video', () => { file = null; video = null; render(); }, 'sm')),
      h('section', { class: 'k-card' }, video))));
}

render();
