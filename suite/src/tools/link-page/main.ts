import { btn, download, field, h, icon, loadImage, mount, on, pickFiles, shell, store, toast } from '../../kit/kit';
import { renderPage, safeUrl, THEMES, whatsappUrl, type PageData } from './core';
import './style.css';

const META = { name: 'Link Page', tagline: 'A free link-in-bio page', slug: 'link-page' };
const KEY = 'vy_lp_v1';
const d: PageData = store.json<PageData>(KEY, {
  name: '', bio: '', avatar: '', theme: 'aurora',
  links: [{ label: 'My shop', url: '' }, { label: 'Latest video', url: '' }],
  whatsapp: { number: '', text: 'Assalam o Alaikum! I saw your page.' },
  social: { instagram: '', tiktok: '', youtube: '', facebook: '', x: '' },
});
let frame: HTMLIFrameElement | null = null;
let t = 0;
const update = () => { clearTimeout(t); t = window.setTimeout(() => { store.set(KEY, JSON.stringify(d)); if (frame) frame.srcdoc = renderPage(d); }, 150); };

async function setAvatar() {
  const [f] = await pickFiles('image/*', false); if (!f) return;
  try {
    const img = await loadImage(URL.createObjectURL(f));
    const s = 240, c = h('canvas', { width: s, height: s });
    const k = Math.max(s / img.naturalWidth, s / img.naturalHeight);
    c.getContext('2d')!.drawImage(img, (s - img.naturalWidth * k) / 2, (s - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    d.avatar = c.toDataURL('image/jpeg', 0.85); update(); render();
  } catch (e) { toast((e as Error).message, 'bad'); }
}

function text(get: () => string, put: (v: string) => void, attrs: Record<string, string> = {}, area = false) {
  const i = area ? h('textarea', { rows: 3, ...attrs }) : h('input', attrs);
  i.value = get();
  on(i, 'input', () => { put(i.value); update(); });
  return i;
}

function editor(): HTMLElement {
  const themes = h('div', { class: 'k-seg' }, ...Object.entries(THEMES).map(([k, v]) => on(h('button', { type: 'button', 'aria-pressed': String(d.theme === k) }, v.label), 'click', () => { d.theme = k; update(); render(); })));
  const links = h('div', { class: 'lp-links' }, ...d.links.map((l, i) => {
    const bad = l.url.trim() && !safeUrl(l.url);
    return h('div', { class: 'lp-link' },
      text(() => l.label, (v) => { l.label = v; }, { placeholder: 'Button text', 'aria-label': 'Button text' }),
      text(() => l.url, (v) => { l.url = v; }, { placeholder: 'https://…', 'aria-label': 'Link', inputmode: 'url', class: bad ? 'bad' : '' }),
      h('div', { class: 'k-row' },
        btn(icon('left', 15), () => { if (i) { d.links.splice(i - 1, 0, d.links.splice(i, 1)[0]!); update(); render(); } }, 'icon sm', { 'aria-label': 'Move up', disabled: i === 0 }),
        btn(icon('close', 15), () => { d.links.splice(i, 1); update(); render(); }, 'icon sm danger', { 'aria-label': 'Remove link' })));
  }));
  const waOk = !d.whatsapp.number.trim() || whatsappUrl(d.whatsapp.number, '');
  return h('aside', { class: 'k-card' },
    h('h2', {}, 'Your page'),
    h('div', { class: 'lp-av' }, d.avatar ? h('img', { src: d.avatar, alt: '' }) : h('span', {}, icon('image', 22)),
      btn(d.avatar ? 'Change photo' : 'Add a photo', () => void setAvatar(), 'sm'), d.avatar ? btn('Remove', () => { d.avatar = ''; update(); render(); }, 'sm danger') : null),
    field('Name', text(() => d.name, (v) => { d.name = v; }, { placeholder: 'e.g. Ali Bakers', maxlength: '60' })),
    field('Short bio', text(() => d.bio, (v) => { d.bio = v; }, { placeholder: 'What you do, where, and how to order', maxlength: '220' }, true)),
    h('div', { class: 'k-field' }, h('label', {}, 'Look'), themes),
    h('h2', { class: 'lp-h2' }, 'WhatsApp button'),
    h('div', { class: 'lp-two' },
      field('Number', text(() => d.whatsapp.number, (v) => { d.whatsapp.number = v; }, { placeholder: '+92 300 1234567', inputmode: 'tel' }), waOk ? 'With country code, or 03… for Pakistan.' : 'This number does not look right.'),
      field('First message', text(() => d.whatsapp.text, (v) => { d.whatsapp.text = v; }))),
    h('h2', { class: 'lp-h2' }, 'Links'), links,
    btn([icon('plus', 16), 'Add a link'], () => { d.links.push({ label: '', url: '' }); update(); render(); }, 'sm'),
    h('h2', { class: 'lp-h2' }, 'Social (just the username)'),
    h('div', { class: 'lp-two' }, ...(['instagram', 'tiktok', 'youtube', 'facebook', 'x'] as const).map((k) => field(k === 'x' ? 'X (Twitter)' : k[0]!.toUpperCase() + k.slice(1), text(() => d.social[k], (v) => { d.social[k] = v; }, { placeholder: '@username' })))));
}

function preview(): HTMLElement {
  frame = h('iframe', { class: 'lp-frame', title: 'Preview of your page', sandbox: '' });
  frame.srcdoc = renderPage(d);
  return h('section', { class: 'lp-prev' },
    h('div', { class: 'lp-phone' }, frame),
    h('div', { class: 'lp-acts' },
      btn([icon('download', 17), 'Download my page'], () => { download(renderPage(d), 'index.html', 'text/html'); toast('Saved index.html. Upload it to any free host (Netlify Drop, GitHub Pages) and put the link in your bio.'); }, 'primary'),
      btn('Start again', () => { if (window.confirm('Clear everything?')) { localStorage.removeItem(KEY); location.reload(); } }, 'sm danger')),
    h('p', { class: 'k-muted k-small' }, 'Your page is one small file with no tracking. Free hosts: Netlify Drop (drag and drop the file), GitHub Pages or Cloudflare Pages.'));
}

function render() {
  mount(shell(META, { title: 'Your own link-in-bio page, free forever.', lead: 'Add your photo, links, WhatsApp button and social accounts, and watch the page update as you type. Download one small file and put it anywhere. Free instead of Linktree Pro, with no ads and no tracking.' },
    h('div', { class: 'k-grid2 lp-grid' }, editor(), preview())));
}

render();
