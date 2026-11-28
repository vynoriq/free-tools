/* GitHub Profile Check: scoring and README building. Pure functions, no network (tested in tests/github-profile.test.ts). */

export interface GhUser {
  login: string; name: string | null; bio: string | null; blog: string | null; company: string | null;
  location: string | null; twitter_username: string | null; social_accounts?: number; public_repos: number; followers: number; html_url: string;
}
export interface GhRepo {
  name: string; description: string | null; fork: boolean; archived?: boolean; stargazers_count: number; forks_count: number;
  topics?: string[]; license: { spdx_id?: string | null; name?: string } | null; homepage: string | null; pushed_at: string;
  html_url: string; language: string | null;
}
export interface Check { id: string; label: string; ok: boolean; points: number; max: number; fix: string; link?: string }
export interface Report { score: number; grade: string; checks: Check[]; repos: RepoRow[] }
export interface RepoRow { name: string; url: string; stars: number; description: boolean; topics: number; license: boolean; homepage: boolean; fresh: boolean; tips: string[] }

const SETTINGS = 'https://github.com/settings/profile';
const BAD_NAMES = /^(test|testing|demo\d*|untitled|new[-_]?repo|my[-_]?project|project\d*|repo\d*|hello[-_]?world|temp|tmp|asdf|abc|sample)$/i;
const DAY = 86400000;

/** Own, public, not archived repositories, best first (stars, then most recent work). */
export function ownRepos(repos: GhRepo[], login = ''): GhRepo[] {
  return repos.filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== login.toLowerCase())
    .sort((a, b) => b.stargazers_count - a.stargazers_count || Date.parse(b.pushed_at) - Date.parse(a.pushed_at));
}

export function grade(score: number): string {
  return score >= 90 ? 'Excellent' : score >= 75 ? 'Strong' : score >= 55 ? 'Good start' : score >= 35 ? 'Needs work' : 'Just started';
}

export function analyse(user: GhUser, repos: GhRepo[], hasProfileReadme: boolean, defaultAvatar: boolean | null, now = Date.now()): Report {
  const own = ownRepos(repos, user.login);
  const top = own.slice(0, 6);
  const share = (f: (r: GhRepo) => boolean) => (top.length ? top.filter(f).length / top.length : 0);
  const bio = (user.bio ?? '').trim();
  const forks = repos.filter((r) => r.fork).length;
  const lastPush = own.reduce((m, r) => Math.max(m, Date.parse(r.pushed_at) || 0), 0);
  const c = (id: string, label: string, max: number, ratio: number, fix: string, link?: string): Check => {
    const r = Math.max(0, Math.min(1, ratio));
    return { id, label, ok: r >= 0.999, points: Math.round(max * r), max, fix, link };
  };
  const checks: Check[] = [
    c('avatar', 'A real profile picture (your face or logo)', 10, defaultAvatar === null ? 0.5 : defaultAvatar ? 0 : 1,
      defaultAvatar === null ? 'Could not check the picture automatically. Make sure it is your photo or logo, not the default pattern.' :
        'Upload a clear photo of yourself or your logo (square, at least 400×400). The default pattern looks like an unused account.', SETTINGS),
    c('name', 'Your real or brand name', 5, user.name?.trim() ? 1 : 0, 'Add the name people know you by, so search and recruiters can find you.', SETTINGS),
    c('bio', 'A clear bio (what you do, in one line)', 14, bio.length >= 30 && bio.length <= 160 ? 1 : bio ? 0.5 : 0,
      bio ? (bio.length < 30 ? 'Make the bio a little longer: what you build and for whom (30–160 characters).' : 'Shorten the bio to one strong line (under 160 characters).')
        : 'Add a one-line bio, for example: "I build free tools for small businesses · Python · TypeScript".', SETTINGS),
    c('site', 'A website or portfolio link', 5, user.blog?.trim() ? 1 : 0, 'Link your website, portfolio or best project page.', SETTINGS),
    c('social', 'A social account linked', 3, user.twitter_username || (user.social_accounts ?? 0) > 0 ? 1 : 0, 'Add LinkedIn, X or another social account under "Social accounts".', SETTINGS),
    c('readme', 'A profile README (the big intro on your page)', 15, hasProfileReadme ? 1 : 0,
      `Create a public repository named exactly "${user.login}" with a README.md. The generator below writes one for you.`, 'https://github.com/new'),
    c('repos', 'At least 3 of your own projects', 5, own.length / 3, 'Publish a few of your own projects; even small tools count.'),
    c('desc', 'Every top project has a description', 10, share((r) => !!r.description?.trim()),
      'Open each repository, click the gear next to "About" and write one sentence: what it does and for whom.'),
    c('topics', 'Top projects have topics (tags)', 8, share((r) => (r.topics?.length ?? 0) >= 3),
      'Add 3–6 topics to each repository in "About" (language, area, what it replaces). Topics make projects show up in GitHub search.'),
    c('license', 'Top projects have a licence', 8, share((r) => !!r.license && r.license.spdx_id !== 'NOASSERTION'),
      'Add a LICENSE file (MIT is the simplest). Without one, people may not legally use your code.'),
    c('homepage', 'Projects link to a demo or website', 4, share((r) => !!r.homepage?.trim()) / 0.5,
      'Put a live demo or project page in the "Website" field of About for your main projects.'),
    c('active', 'Worked on something in the last 30 days', 5, lastPush && now - lastPush < 30 * DAY ? 1 : lastPush && now - lastPush < 90 * DAY ? 0.5 : 0,
      'Push a small update now and then; a recent date tells visitors the work is alive.'),
    c('names', 'Clean project names', 4, own.length ? 1 - own.filter((r) => BAD_NAMES.test(r.name)).length / own.length : 1,
      'Rename or archive repositories called "test", "demo" or "untitled" so your real work stands out.'),
    c('forks', 'More own projects than forks', 4, own.length >= forks ? 1 : own.length / Math.max(1, forks),
      'Forks you never changed make the profile look empty. Delete or archive the ones you do not use.'),
  ];
  const score = checks.reduce((s, x) => s + x.points, 0);
  const rows: RepoRow[] = top.map((r) => {
    const tips: string[] = [];
    if (!r.description?.trim()) tips.push('add a description');
    if ((r.topics?.length ?? 0) < 3) tips.push('add topics');
    if (!r.license) tips.push('add a licence');
    if (!r.homepage?.trim()) tips.push('link a demo');
    return {
      name: r.name, url: r.html_url, stars: r.stargazers_count, description: !!r.description?.trim(), topics: r.topics?.length ?? 0,
      license: !!r.license, homepage: !!r.homepage?.trim(), fresh: now - Date.parse(r.pushed_at) < 90 * DAY, tips,
    };
  });
  return { score, grade: grade(score), checks, repos: rows };
}

/** Default GitHub avatars ("identicons") are a 5×5 pattern of one colour on #f0f0f0: almost every pixel is one of two colours. */
export function looksLikeIdenticon(rgba: Uint8ClampedArray): boolean {
  const counts = new Map<string, number>();
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const k = `${rgba[i]! >> 3},${rgba[i + 1]! >> 3},${rgba[i + 2]! >> 3}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const share = top.reduce((s, [, v]) => s + v, 0) / n;
  const hasGrey = top.some(([k]) => k === `${0xf0 >> 3},${0xf0 >> 3},${0xf0 >> 3}`);
  return share > 0.97 && hasGrey;
}

export interface ReadmeInput {
  name: string; headline: string; intro: string; login: string;
  projects: { name: string; url: string; text: string }[];
  skills: string[]; website: string; email: string; linkedin: string; x: string;
  now: string; stats: boolean;
}

const enc = (s: string) => encodeURIComponent(s.replace(/-/g, '--').replace(/_/g, '__'));
const mdText = (s: string) => s.replace(/[<>]/g, '').replace(/\|/g, '\\|').trim();
const safeHref = (s: string) => (/^https?:\/\/[^\s"<>]+$/i.test(s.trim()) ? s.trim() : '');

/** A clean, professional profile README in GitHub Markdown. */
export function buildReadme(d: ReadmeInput): string {
  const out: string[] = [];
  out.push(`# ${mdText(d.name || d.login)}`);
  if (d.headline.trim()) out.push(`### ${mdText(d.headline)}`);
  const badges: string[] = [];
  const site = safeHref(d.website);
  if (site) badges.push(`[![Website](https://img.shields.io/badge/website-${enc(site.replace(/^https?:\/\//, '').replace(/\/$/, ''))}-0a66c2?style=flat-square)](${site})`);
  const li = safeHref(d.linkedin);
  if (li) badges.push(`[![LinkedIn](https://img.shields.io/badge/LinkedIn-connect-0a66c2?style=flat-square&logo=linkedin&logoColor=white)](${li})`);
  const x = d.x.trim().replace(/^@/, '');
  if (/^\w{1,15}$/.test(x)) badges.push(`[![X](https://img.shields.io/badge/X-@${enc(x)}-000000?style=flat-square&logo=x&logoColor=white)](https://x.com/${x})`);
  const email = d.email.trim();
  if (/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(email)) badges.push(`[![Email](https://img.shields.io/badge/email-write%20to%20me-ea4335?style=flat-square&logo=gmail&logoColor=white)](mailto:${email})`);
  if (badges.length) out.push(badges.join(' '));
  if (d.intro.trim()) out.push(mdText(d.intro));
  if (d.now.trim()) out.push(`**Now:** ${mdText(d.now)}`);
  const projects = d.projects.filter((p) => p.name.trim());
  if (projects.length) {
    out.push('## Projects');
    out.push('| Project | What it does |\n| --- | --- |\n' +
      projects.map((p) => `| ${safeHref(p.url) ? `**[${mdText(p.name)}](${safeHref(p.url)})**` : `**${mdText(p.name)}**`} | ${mdText(p.text) || '—'} |`).join('\n'));
  }
  const skills = d.skills.map((s) => s.trim()).filter(Boolean);
  if (skills.length) {
    out.push('## Tools I use');
    out.push(skills.map((s) => `![${mdText(s)}](https://img.shields.io/badge/${enc(s)}-1f2937?style=flat-square)`).join(' '));
  }
  if (d.stats && /^[\w-]+$/.test(d.login)) {
    out.push('## GitHub stats');
    out.push(`![${d.login}'s GitHub stats](https://github-readme-stats.vercel.app/api?username=${d.login}&show_icons=true&hide_border=true)`);
  }
  return out.join('\n\n') + '\n';
}
