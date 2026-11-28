import { btn, download, dropZone, field, h, icon, loadImage, mount, on, shell, store, toast } from '../../kit/kit';
import { progressBar } from '../../kit/ai';
import { openPdf } from '../../kit/pdf';
import { enhance, LANGS, rtlShare, tidy } from './core';
import './style.css';

const META = { name: 'Urdu OCR', tagline: 'Copy Urdu text out of photos and scans', slug: 'urdu-ocr' };
let lang = store.get('vy_ocr_lang') ?? 'urd';
let boost = true;
let busy = false;
interface Page { name: string; url: string; text: string }
let pages: Page[] = [];
const ui = progressBar();

/** Pictures to read: images as they are, PDFs page by page (up to 20 pages). */
async function toCanvases(files: File[]): Promise<{ name: string; canvas: HTMLCanvasElement }[]> {
  const out: { name: string; canvas: HTMLCanvasElement }[] = [];
  for (const f of files) {
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      const doc = await openPdf(new Uint8Array(await f.arrayBuffer()));
      for (let i = 1; i <= Math.min(doc.numPages, 20); i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 2.2 });
        const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height) });
        await page.render({ canvas: c, viewport: vp, background: '#ffffff' }).promise;
        out.push({ name: `${f.name} · page ${i}`, canvas: c });
      }
      if (doc.numPages > 20) toast(`Only the first 20 pages of ${f.name} were read.`, 'bad');
    } else if (f.type.startsWith('image/')) {
      const img = await loadImage(URL.createObjectURL(f));
      const k = Math.max(1, Math.min(3, 1800 / Math.max(img.naturalWidth, img.naturalHeight))); // enlarge small pictures
      const c = h('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      out.push({ name: f.name, canvas: c });
    } else toast(`${f.name} is not a picture or PDF.`, 'bad');
  }
  return out;
}

async function read(files: File[]) {
  if (busy) return;
  busy = true; render();
  try {
    ui.set('Opening files…', 3);
    const list = await toCanvases(files);
    if (!list.length) return;
    const { createWorker } = await import('tesseract.js');
    ui.set('Loading the reading engine and language (first time only)…', 6);
    const worker = await createWorker(lang.split('+'), 1, {
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') ui.set(`Reading… ${Math.round(m.progress * 100)}%`, 10 + m.progress * 85);
        else if (m.progress) ui.set(`${m.status[0]!.toUpperCase()}${m.status.slice(1)}…`, 6 + m.progress * 4);
      },
    });
    for (const [i, it] of list.entries()) {
      ui.set(`Reading ${i + 1} of ${list.length}: ${it.name}`, 10);
      if (boost) { const ctx = it.canvas.getContext('2d')!; const d = ctx.getImageData(0, 0, it.canvas.width, it.canvas.height); enhance(d.data); ctx.putImageData(d, 0, 0); }
      const r = await worker.recognize(it.canvas);
      pages.push({ name: it.name, url: it.canvas.toDataURL('image/jpeg', 0.7), text: tidy(r.data.text) });
      render();
    }
    await worker.terminate();
    toast(`Read ${list.length} page${list.length === 1 ? '' : 's'}. Check the text: OCR is never perfect.`);
  } catch (e) {
    console.error(e);
    toast(`Could not read: ${(e as Error).message || e}`, 'bad');
  } finally { busy = false; ui.done(); render(); }
}

function result(p: Page, i: number): HTMLElement {
  const rtl = rtlShare(p.text) > 0.4;
  const ta = h('textarea', { class: `oc-text${rtl ? ' rtl' : ''}`, dir: rtl ? 'rtl' : 'ltr', spellcheck: 'false', 'aria-label': `Text from ${p.name}` });
  ta.value = p.text;
  on(ta, 'input', () => { p.text = ta.value; });
  return h('article', { class: 'k-card oc-row' },
    h('div', { class: 'oc-pic' }, h('img', { src: p.url, alt: '' }), h('small', {}, p.name)),
    h('div', { class: 'oc-out' }, ta,
      h('div', { class: 'k-row' },
        btn([icon('copy', 16), 'Copy'], async () => { try { await navigator.clipboard.writeText(p.text); toast('Copied.'); } catch { ta.select(); toast('Press Ctrl+C to copy.', 'bad'); } }, 'sm'),
        btn([icon('edit', 16), 'Open in Urdu Writer'], () => { store.set('vy_uw_in', p.text); location.href = '../urdu-writer/'; }, 'sm'),
        btn(icon('close', 15), () => { pages.splice(i, 1); render(); }, 'icon sm danger', { 'aria-label': 'Remove' }))));
}

function render() {
  const sel = h('select', {}, ...LANGS.map((l) => h('option', { value: l.id, selected: l.id === lang }, l.label)));
  on(sel, 'change', () => { lang = sel.value; store.set('vy_ocr_lang', lang); });
  const bx = h('input', { type: 'checkbox', checked: boost });
  on(bx, 'change', () => { boost = bx.checked; });
  const all = pages.map((p) => p.text).join('\n\n');
  mount(shell(META, { title: 'Copy Urdu text out of photos and scans.', lead: 'Take a photo of a page, a notice or a book, or drop a scanned PDF, and get the text you can copy and edit. Reads Urdu, English, Arabic, Persian and Hindi. Free instead of paid Urdu OCR, and your files stay on your device.' },
    h('div', { class: 'k-grid2' },
      h('aside', { class: 'k-card' },
        h('h2', {}, 'Settings'), field('Language in the picture', sel), h('label', { class: 'k-check' }, bx, 'Clean up the picture first (helps with phone photos)'),
        h('p', { class: 'k-note' }, 'Works best on printed Naskh-style text and clear scans. Handwriting and decorative Nastaliq are often read wrongly, so always check the result.'),
        pages.length ? h('div', { class: 'oc-acts' },
          btn([icon('download', 17), 'Save all as text'], () => download(all, 'ocr-text.txt', 'text/plain;charset=utf-8'), 'primary'),
          btn('Clear', () => { pages = []; render(); }, 'danger')) : null),
      h('section', {},
        h('div', { class: 'k-card' }, dropZone({ accept: 'image/*,application/pdf,.pdf', title: busy ? 'Reading…' : 'Add photos or scanned PDFs', hint: 'JPG, PNG or PDF. A clear, straight photo gives the best result.', icon: 'image', onFiles: (f) => void read(f) }), ui.bar),
        ...pages.map(result)))));
}

render();
