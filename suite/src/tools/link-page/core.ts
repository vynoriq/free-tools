export interface LinkItem { label: string; url: string }
export interface PageData {
  name: string; bio: string; avatar: string; theme: string;
  links: LinkItem[];
  whatsapp: { number: string; text: string };
  social: { instagram: string; tiktok: string; youtube: string; facebook: string; x: string };
}

export const THEMES: Record<string, { label: string; bg: string; card: string; ink: string; sub: string; btn: string; btnInk: string; line: string }> = {
  aurora: { label: 'Aurora', bg: 'radial-gradient(700px 400px at 10% 0%, #0e4a55, transparent 60%), radial-gradient(700px 500px at 100% 10%, #3b2a7a, transparent 60%), #050414', card: 'rgba(255,255,255,.08)', ink: '#ffffff', sub: '#c7cdea', btn: 'rgba(255,255,255,.10)', btnInk: '#ffffff', line: 'rgba(255,255,255,.18)' },
  light: { label: 'Light', bg: 'linear-gradient(180deg, #f6f7fb, #e9ecf5)', card: '#ffffff', ink: '#0d1020', sub: '#5a6178', btn: '#ffffff', btnInk: '#0d1020', line: '#d9dded' },
  sunset: { label: 'Sunset', bg: 'linear-gradient(160deg, #ff7a59, #c13584 55%, #5b2a86)', card: 'rgba(255,255,255,.14)', ink: '#ffffff', sub: '#ffe6ef', btn: 'rgba(255,255,255,.18)', btnInk: '#ffffff', line: 'rgba(255,255,255,.35)' },
  mint: { label: 'Mint', bg: 'linear-gradient(160deg, #d9fff3, #b8f0e6 50%, #9bd9f0)', card: 'rgba(255,255,255,.7)', ink: '#06302a', sub: '#2f5d56', btn: '#ffffff', btnInk: '#06302a', line: 'rgba(6,48,42,.15)' },
  noir: { label: 'Noir', bg: '#0b0b0d', card: '#151518', ink: '#f5f5f5', sub: '#a0a0a8', btn: '#1e1e22', btnInk: '#f5f5f5', line: '#2c2c32' },
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Only web, mail and phone links; anything else (javascript:, data:) is dropped. Bare "site.com" gets https://. */
export function safeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(https?:|mailto:|tel:)/i.test(s)) { try { new URL(s); return s; } catch { return null; } }
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(s)) return `https://${s}`;
  return null;
}

/** wa.me link from a number in any common format (+92 300 1234567, 0092..., 03001234567 with a country default). */
export function whatsappUrl(number: string, text: string, country = '92'): string | null {
  let d = number.replace(/[^\d+]/g, '');
  if (!d) return null;
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = country + d.slice(1);
  if (d.length < 8 || d.length > 15) return null;
  return `https://wa.me/${d}${text.trim() ? `?text=${encodeURIComponent(text.trim())}` : ''}`;
}

const SOCIAL: [keyof PageData['social'], string, (h: string) => string][] = [
  ['instagram', 'Instagram', (h) => `https://instagram.com/${h}`], ['tiktok', 'TikTok', (h) => `https://www.tiktok.com/@${h}`],
  ['youtube', 'YouTube', (h) => `https://www.youtube.com/@${h}`], ['facebook', 'Facebook', (h) => `https://facebook.com/${h}`], ['x', 'X', (h) => `https://x.com/${h}`],
];

/** The finished page: one self-contained HTML file. */
export function renderPage(d: PageData): string {
  const t = THEMES[d.theme] ?? THEMES.aurora!;
  const links = d.links.map((l) => ({ label: l.label.trim(), url: safeUrl(l.url) })).filter((l) => l.label && l.url);
  const wa = whatsappUrl(d.whatsapp.number, d.whatsapp.text);
  const socials = SOCIAL.map(([k, label, url]) => { const hnd = d.social[k].trim().replace(/^@/, '').replace(/[^\w.-]/g, ''); return hnd ? `<a href="${esc(url(hnd))}" target="_blank" rel="noopener">${label}</a>` : ''; }).filter(Boolean).join('');
  const avatar = /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(d.avatar)
    ? `<img class="av" src="${d.avatar}" alt="${esc(d.name)}" width="104" height="104" />`
    : `<div class="av av-t">${esc((d.name.trim()[0] ?? '?').toUpperCase())}</div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(d.name || 'My links')}</title>
<meta name="description" content="${esc(d.bio.slice(0, 160))}" />
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:${t.bg};color:${t.ink};font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;justify-content:center;padding:48px 18px}
main{width:100%;max-width:520px;text-align:center}
.av{width:104px;height:104px;border-radius:50%;object-fit:cover;border:3px solid ${t.line};box-shadow:0 14px 40px -12px rgba(0,0,0,.5)}
.av-t{display:inline-grid;place-items:center;font:700 44px system-ui;background:${t.card}}
h1{font-size:1.6rem;margin:14px 0 4px;letter-spacing:-.01em}p.bio{color:${t.sub};margin:0 auto 26px;max-width:42ch;white-space:pre-line}
a.l{display:block;margin:12px 0;padding:15px 18px;border-radius:16px;background:${t.btn};color:${t.btnInk};text-decoration:none;font-weight:700;border:1px solid ${t.line};backdrop-filter:blur(10px);transition:transform .12s}
a.l:hover{transform:translateY(-2px)}a.wa{background:#25d366;color:#05301a;border-color:#25d366}
.so{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px}.so a{color:${t.ink};font-size:.9rem;padding:6px 12px;border-radius:999px;border:1px solid ${t.line};text-decoration:none}
footer{margin-top:34px;font-size:.75rem;color:${t.sub}}footer a{color:inherit}
</style>
</head>
<body>
<main>
${avatar}
<h1>${esc(d.name || 'Your name')}</h1>
${d.bio.trim() ? `<p class="bio">${esc(d.bio.trim())}</p>` : ''}
${wa ? `<a class="l wa" href="${esc(wa)}" target="_blank" rel="noopener">Chat on WhatsApp</a>` : ''}
${links.map((l) => `<a class="l" href="${esc(l.url!)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('\n')}
${socials ? `<div class="so">${socials}</div>` : ''}
<footer>Made free with <a href="https://vynoriq.com/tools/link-page/">Vynoriq Link Page</a></footer>
</main>
</body>
</html>
`;
}
