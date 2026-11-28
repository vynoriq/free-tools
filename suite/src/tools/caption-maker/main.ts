import { btn, download, dropZone, field, h, icon, mount, on, shell, store, toast } from '../../kit/kit';
import { pipe, progressBar } from '../../kit/ai';
import { audio16k, bitrateFor, recordVideo, scaleTo } from '../../kit/media';
import { at, groupWords, isRtl, retime, srt, toWords, vtt, type Line } from './core';
import './style.css';

const META = { name: 'Caption Maker', tagline: 'Word-by-word captions for Shorts and Reels', slug: 'caption-maker' };
const LANGS = [['', 'Detect by itself (less accurate)'], ['urdu', 'Urdu'], ['hindi', 'Hindi'], ['english', 'English'], ['arabic', 'Arabic'], ['punjabi', 'Punjabi']];
const MODELS = [['onnx-community/whisper-base_timestamped', 'Fast (about 75 MB)'], ['onnx-community/whisper-small_timestamped', 'Better for Urdu and Hindi (about 240 MB)']];
const STYLES: Record<string, { label: string }> = { pop: { label: 'Bold pop' }, clean: { label: 'Clean white' }, box: { label: 'Boxed' } };

const st = store.json('vy_cm_v2', { lang: 'urdu', model: MODELS[0]![0]!, style: 'pop', pos: 0.78, size: 7, words: 4 });
const keep = () => store.set('vy_cm_v2', JSON.stringify(st));
let file: File | null = null;
let video: HTMLVideoElement | null = null;
let lines: Line[] = [];
let busy = false;
const ui = progressBar();
let job: { cancelled: boolean } | null = null;

function open(files: File[]) {
  const f = files[0]; if (!f) return;
  if (!/^(video|audio)\//.test(f.type)) { toast('Choose a video or audio file.', 'bad'); return; }
  file = f; lines = [];
  video = h('video', { src: URL.createObjectURL(f), controls: true, playsinline: true, class: 'cm-video', crossorigin: 'anonymous' });
  render();
}

async function transcribe() {
  if (!file || busy) return;
  busy = true; render();
  try {
    ui.set('Reading the sound…', 2);
    const audio = await audio16k(file);
    if (audio.length / 16000 > 600) toast('Long file: this can take several minutes. Shorts under 3 minutes are fastest.', 'bad');
    type ASR = (a: Float32Array, o: Record<string, unknown>) => Promise<{ chunks?: { text: string; timestamp: [number, number | null] }[] }>;
    const asr = await pipe<ASR>('automatic-speech-recognition', st.model, ui, { dtype: 'q8' });
    ui.set('Listening and writing the captions… (the bar stays still while it works)', 100);
    const out = await asr(audio, { language: st.lang || undefined, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 });
    lines = groupWords(toWords(out.chunks ?? []), st.words);
    if (!lines.length) toast('No speech was found in this file.', 'bad');
    else toast(`${lines.length} caption lines. Fix any word by clicking it in the list.`);
  } catch (e) {
    console.error(e);
    toast(`Could not make captions: ${(e as Error).message}`, 'bad');
  } finally { busy = false; ui.done(); render(); }
}

/* ---------- drawing a caption (used by the live preview and when burning in) ---------- */
function drawCaption(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const { line, word } = at(lines, t);
  if (!line) return;
  const rtl = isRtl(line.text);
  const size = Math.round(Math.min(W, H) * st.size / 100) * (rtl ? 0.9 : 1);
  ctx.font = rtl ? `700 ${size}px Nastaliq, 'Noto Nastaliq Urdu', serif` : `800 ${size}px Schibsted, 'Segoe UI', Arial, sans-serif`;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';
  const words = line.words.map((w) => (st.style === 'pop' && !rtl ? w.text.toUpperCase() : w.text));
  const space = ctx.measureText(' ').width;
  const widths = words.map((w) => ctx.measureText(w).width);
  const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  const y = H * st.pos;
  let x = (W - total) / 2;
  if (st.style === 'box') {
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    const padX = size * 0.4, padY = size * (rtl ? 0.55 : 0.32);
    ctx.beginPath(); ctx.roundRect(x - padX, y - size / 2 - padY, total + padX * 2, size + padY * 2, size * 0.3); ctx.fill();
  }
  const order = rtl ? words.map((_, i) => words.length - 1 - i) : words.map((_, i) => i);
  for (const i of order) {
    const on = i === word;
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.lineJoin = 'round';
    if (st.style !== 'box') { ctx.lineWidth = size * 0.16; ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.strokeText(words[i]!, x, y); }
    ctx.fillStyle = st.style === 'pop' ? (on ? '#ffe14d' : '#ffffff') : st.style === 'box' ? (on ? '#3ff5ec' : '#ffffff') : (on ? '#ffffff' : 'rgba(255,255,255,.82)');
    ctx.fillText(words[i]!, x, y);
    x += widths[i]! + space;
  }
}

let overlay: HTMLCanvasElement | null = null;
function loopPreview() {
  if (!video || !overlay) return;
  const W = overlay.clientWidth, H = overlay.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (overlay.width !== Math.round(W * dpr)) { overlay.width = Math.round(W * dpr); overlay.height = Math.round(H * dpr); }
  const ctx = overlay.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  drawCaption(ctx, W, H, video.currentTime);
  requestAnimationFrame(loopPreview);
}

async function burn() {
  if (!video || !file || !lines.length) return;
  const { w, h: hh } = scaleTo(video.videoWidth, video.videoHeight, 1080);
  job = { cancelled: false }; render();
  try {
    await document.fonts.load('700 40px Nastaliq');
    const out = await recordVideo({
      video, width: w, height: hh, start: 0, end: video.duration, bitrate: bitrateFor(Math.max(20, file.size / 1048576), video.duration), signal: job,
      draw: (ctx, t) => { ctx.drawImage(video!, 0, 0, w, hh); drawCaption(ctx, w, hh, t); },
      onProgress: (p) => ui.set(`Putting the captions into the video… ${Math.round(p)}% (takes as long as the video)`, p),
    });
    download(out.blob, `${file.name.replace(/\.[a-z0-9]+$/i, '')}-captions.${out.ext}`);
    toast('Video with captions saved.');
  } catch (e) { if ((e as Error).message !== 'Stopped.') toast((e as Error).message, 'bad'); }
  finally { job = null; ui.done(); render(); }
}

function lineList(): HTMLElement {
  return h('ol', { class: 'cm-lines' }, ...lines.map((l, i) => {
    const inp = h('input', { value: l.text, dir: isRtl(l.text) ? 'rtl' : 'ltr', 'aria-label': `Caption ${i + 1}` });
    on(inp, 'change', () => { lines[i] = retime(l, inp.value); });
    return h('li', {},
      on(h('button', { type: 'button', class: 'cm-time', title: 'Jump here' }, `${l.start.toFixed(1)}s`), 'click', () => { if (video) { video.currentTime = l.start; void video.play(); } }),
      inp,
      btn(icon('close', 14), () => { lines.splice(i, 1); render(); }, 'icon sm danger', { 'aria-label': 'Remove line' }));
  }));
}

function render() {
  if (!file || !video) {
    mount(shell(META, { title: 'Word-by-word captions for your Shorts and Reels.', lead: 'Drop a video and get captions that light up word by word, in Urdu, Hindi, English or Arabic. Fix any word, pick a style, then save an SRT file or the video with the captions burned in. Free instead of Submagic or CapCut Pro, and your video never leaves your device.' },
      h('div', { class: 'cm-start' }, dropZone({ accept: 'video/*,audio/*', multiple: false, title: 'Choose a video', hint: 'MP4, MOV, WebM or an audio file. Works best in Chrome or Edge on a computer.', icon: 'upload', onFiles: open }),
        h('p', { class: 'k-note' }, 'The first time, the speech model is downloaded once (75–240 MB) and then kept by your browser.'))));
    return;
  }
  const sel = (key: 'lang' | 'model' | 'style', opts: string[][]) => { const s = h('select', {}, ...opts.map(([v, l]) => h('option', { value: v, selected: st[key] === v }, l!))); on(s, 'change', () => { (st[key] as string) = s.value; keep(); }); return s; };
  const range = (key: 'pos' | 'size', min: number, max: number, step: number) => { const r = h('input', { type: 'range', min, max, step, value: st[key] }); on(r, 'input', () => { st[key] = Number(r.value); keep(); }); return r; };
  overlay = h('canvas', { class: 'cm-overlay', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'cm-stage' }, video, overlay);
  requestAnimationFrame(loopPreview);
  mount(shell(META, null,
    h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' },
        h('h2', {}, '1. Make captions'), field('Language spoken', sel('lang', LANGS)), field('Accuracy', sel('model', MODELS)),
        btn([icon('edit', 17), lines.length ? 'Make them again' : 'Make captions'], () => void transcribe(), lines.length ? '' : 'primary', { disabled: busy || !!job }),
        ui.bar,
        h('h2', { class: 'cm-h2' }, '2. Style'), field('Look', sel('style', Object.entries(STYLES).map(([k, v]) => [k, v.label]))),
        field('Height on screen', range('pos', 0.15, 0.9, 0.01)), field('Text size', range('size', 4, 12, 0.5)),
        h('h2', { class: 'cm-h2' }, '3. Save'),
        h('div', { class: 'cm-acts' },
          btn([icon('download', 16), 'SRT'], () => download(srt(lines), `${file!.name.replace(/\.[a-z0-9]+$/i, '')}.srt`, 'text/plain;charset=utf-8'), 'sm', { disabled: !lines.length }),
          btn([icon('download', 16), 'VTT'], () => download(vtt(lines), `${file!.name.replace(/\.[a-z0-9]+$/i, '')}.vtt`, 'text/vtt;charset=utf-8'), 'sm', { disabled: !lines.length }),
          job ? btn('Stop', () => { if (job) job.cancelled = true; }, 'sm danger') : btn([icon('image', 16), 'Video with captions'], () => void burn(), 'primary sm', { disabled: !lines.length || busy })),
        btn('Choose another video', () => { file = null; video = null; lines = []; render(); }, 'sm')),
      h('section', { class: 'k-card' }, stage, lines.length ? lineList() : h('p', { class: 'k-muted k-small' }, 'Press "Make captions". They will play on the video and appear here for editing.')))));
}

render();
