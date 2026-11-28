import { btn, download, field, h, icon, mount, on, shell, store, toast } from '../../kit/kit';
import { analyse, buildReadme, ownRepos, looksLikeIdenticon, type GhRepo, type GhUser, type ReadmeInput, type Report } from './core';
import './style.css';

const META = { name: 'GitHub Profile Check', tagline: 'Score and fix your GitHub profile', slug: 'github-profile' };
const API = 'https://api.github.com';

let report: Report | null = null;
let user: GhUser | null = null;
let busy = false;
const input = h('input', { placeholder: 'GitHub username, e.g. torvalds', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'GitHub username' });
input.value = store.get('vy_gh_user') ?? '';
on(input, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' && !busy) void check(); });

async function gh<T>(path: string): Promise<T | null> {
  const r = await fetch(API + path, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 404) return null;
  if (r.status === 403 || r.status === 429) throw new Error('GitHub allows 60 checks an hour from one connection. Please try again a little later.');
  if (!r.ok) throw new Error(`GitHub answered ${r.status}. Please try again.`);
  return r.json() as Promise<T>;
}

/** Draw the avatar small and look at its colours; null when the browser may not read it. */
async function defaultAvatar(login: string): Promise<boolean | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = `https://avatars.githubusercontent.com/${encodeURIComponent(login)}?s=60`;
    await img.decode();
    const c = h('canvas', { width: 60, height: 60 });
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 60, 60);
    return looksLikeIdenticon(g.getImageData(0, 0, 60, 60).data);
  } catch { return null; }
}

async function check() {
  const login = input.value.trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//i, '').replace(/\/.*$/, '');
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login)) { toast('Type a GitHub username (letters, numbers and dashes).', 'bad'); return; }
  busy = true; render();
  try {
    const u = await gh<GhUser>(`/users/${login}`);
    if (!u) throw new Error(`There is no GitHub account called "${login}".`);
    const [repos, readme, avatar, social] = await Promise.all([
      gh<GhRepo[]>(`/users/${login}/repos?per_page=100&sort=pushed`),
      gh<unknown>(`/repos/${login}/${login}/readme`),
      defaultAvatar(login),
      gh<unknown[]>(`/users/${login}/social_accounts`).catch(() => null),
    ]);
    u.social_accounts = social?.length ?? 0;
    user = u;
    report = analyse(u, repos ?? [], !!readme, avatar);
    store.set('vy_gh_user', login);
    fillReadme(u, repos ?? []);
  } catch (e) { toast((e as Error).message, 'bad'); }
  busy = false; render();
}

/* ---------- README generator state ---------- */
const R: ReadmeInput = { name: '', headline: '', intro: '', login: '', projects: [], skills: [], website: '', email: '', linkedin: '', x: '', now: '', stats: false };
function fillReadme(u: GhUser, repos: GhRepo[]) {
  const own = ownRepos(repos, u.login);
  const langs = [...new Set(own.map((r) => r.language).filter((l): l is string => !!l))].slice(0, 8);
  Object.assign(R, {
    name: u.name || u.login, login: u.login, headline: u.bio ?? '', website: u.blog ? (/^https?:/i.test(u.blog) ? u.blog : `https://${u.blog}`) : '',
    x: u.twitter_username ?? '', skills: langs,
    projects: own.slice(0, 4).map((r) => ({ name: r.name, url: r.html_url, text: r.description ?? '' })),
  });
}

function ring(score: number): HTMLElement {
  const deg = Math.round(score * 3.6);
  const col = score >= 75 ? 'var(--good)' : score >= 45 ? 'var(--amber)' : 'var(--bad)';
  return h('div', { class: 'gp-ring', style: `background:conic-gradient(${col} ${deg}deg, rgba(255,255,255,.08) 0)` },
    h('div', {}, h('b', {}, String(score)), h('small', {}, '/ 100')));
}

function results(): HTMLElement | null {
  if (!report || !user) return null;
  const todo = report.checks.filter((c) => !c.ok).sort((a, b) => (b.max - b.points) - (a.max - a.points));
  return h('section', { class: 'gp-res' },
    h('div', { class: 'k-card gp-sum' },
      ring(report.score),
      h('div', {},
        h('h2', {}, `${report.grade}: @${user.login}`),
        h('p', { class: 'k-muted' }, todo.length ? `${todo.length} ${todo.length === 1 ? 'thing' : 'things'} to fix. The ones that add the most points are at the top.` : 'Everything is in place. Nice work.'),
        h('div', { class: 'k-row' }, h('a', { class: 'k-btn sm', href: user.html_url, target: '_blank', rel: 'noopener' }, icon('eye', 16), 'Open profile'),
          h('a', { class: 'k-btn sm', href: 'https://github.com/settings/profile', target: '_blank', rel: 'noopener' }, icon('edit', 16), 'Edit profile on GitHub')))),
    h('div', { class: 'k-card' }, h('h2', {}, 'Checklist'),
      h('ul', { class: 'gp-list' }, ...[...todo, ...report.checks.filter((c) => c.ok)].map((c) => h('li', { class: c.ok ? 'ok' : 'no' },
        h('span', { class: 'gp-ico' }, icon(c.ok ? 'check' : 'alert', 17)),
        h('div', {}, h('b', {}, c.label), c.ok ? null : h('p', {}, c.fix, c.link ? h('a', { href: c.link, target: '_blank', rel: 'noopener' }, ' Fix it →') : null)),
        h('span', { class: 'gp-pts' }, `${c.points}/${c.max}`))))),
    report.repos.length ? h('div', { class: 'k-card' }, h('h2', {}, 'Your top projects'),
      h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' },
        h('thead', {}, h('tr', {}, ...['Project', '★', 'About', 'Topics', 'Licence', 'Demo', 'To do'].map((t) => h('th', {}, t)))),
        h('tbody', {}, ...report.repos.map((r) => h('tr', {},
          h('td', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.name)), h('td', {}, String(r.stars)),
          h('td', {}, r.description ? '✓' : '—'), h('td', {}, String(r.topics)), h('td', {}, r.license ? '✓' : '—'), h('td', {}, r.homepage ? '✓' : '—'),
          h('td', { class: 'k-muted' }, r.tips.join(', ') || 'all good')))))))
      : null,
    readmeCard());
}

function txt(get: () => string, put: (v: string) => void, attrs: Record<string, string> = {}, area = false) {
  const i = area ? h('textarea', { rows: 3, ...attrs }) : h('input', attrs);
  i.value = get();
  on(i, 'input', () => { put(i.value); out.value = buildReadme(R); });
  return i;
}
const out = h('textarea', { class: 'gp-md', rows: 16, readonly: true, 'aria-label': 'Your README' });

function readmeCard(): HTMLElement {
  out.value = buildReadme(R);
  const projects = h('div', { class: 'gp-projects' }, ...R.projects.map((p) => h('div', { class: 'gp-proj' },
    txt(() => p.name, (v) => { p.name = v; }, { 'aria-label': 'Project name' }),
    txt(() => p.text, (v) => { p.text = v; }, { 'aria-label': 'What it does', placeholder: 'What it does, in one line' }))));
  const stats = h('input', { type: 'checkbox' });
  stats.checked = R.stats;
  on(stats, 'change', () => { R.stats = stats.checked; out.value = buildReadme(R); });
  return h('div', { class: 'k-card' },
    h('h2', {}, 'Profile README generator'),
    h('p', { class: 'k-muted' }, `Filled in from your profile. Change anything, then copy it into a new public repository named exactly "${R.login}" as README.md. It shows at the top of your profile.`),
    h('div', { class: 'k-grid2 gp-gen' },
      h('div', {},
        field('Name', txt(() => R.name, (v) => { R.name = v; })),
        field('Headline', txt(() => R.headline, (v) => { R.headline = v; }, { placeholder: 'e.g. I build free tools for small shops' })),
        field('Short intro', txt(() => R.intro, (v) => { R.intro = v; }, { placeholder: 'Two sentences: what you make, for whom, and what makes it different.' }, true)),
        field('Working on now (optional)', txt(() => R.now, (v) => { R.now = v; })),
        h('div', { class: 'k-field' }, h('label', {}, 'Projects'), projects),
        field('Skills (comma separated)', txt(() => R.skills.join(', '), (v) => { R.skills = v.split(','); })),
        h('div', { class: 'gp-two' },
          field('Website', txt(() => R.website, (v) => { R.website = v; }, { placeholder: 'https://…' })),
          field('LinkedIn URL', txt(() => R.linkedin, (v) => { R.linkedin = v; }, { placeholder: 'https://linkedin.com/in/…' })),
          field('X username', txt(() => R.x, (v) => { R.x = v; })),
          field('Public email (optional)', txt(() => R.email, (v) => { R.email = v; }, { placeholder: 'only if you want it public' }))),
        h('label', { class: 'k-check' }, stats, ' Add a GitHub stats card (made by the open-source github-readme-stats service)')),
      h('div', { class: 'gp-outcol' }, out,
        h('div', { class: 'k-row' },
          btn([icon('copy', 16), 'Copy'], () => void navigator.clipboard.writeText(out.value).then(() => toast('Copied. Paste it into README.md.'), () => toast('Select the text and copy it.', 'bad')), 'primary'),
          btn([icon('download', 16), 'README.md'], () => download(out.value, 'README.md', 'text/markdown')),
          h('a', { class: 'k-btn', href: `https://github.com/new?name=${encodeURIComponent(R.login)}&visibility=public`, target: '_blank', rel: 'noopener' }, icon('plus', 16), 'Create the repository')))));
}

function render() {
  const go = btn(busy ? 'Checking…' : [icon('eye', 17), 'Check my profile'], () => void check(), 'primary', { disabled: busy });
  mount(shell(META, { title: 'Is your GitHub profile ready for recruiters and users?', lead: 'Type your username to get a score out of 100, a checklist that puts the biggest wins first, a review of your top projects, and a profile README written for you. It uses GitHub\'s public data only: no sign-in and no token.' },
    h('div', { class: 'k-card gp-ask' }, input, go),
    results()));
}

render();
