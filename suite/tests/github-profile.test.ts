import { analyse, buildReadme, grade, looksLikeIdenticon, ownRepos, type GhRepo, type GhUser } from '../src/tools/github-profile/core';

const NOW = Date.parse('2026-05-01T00:00:00Z');
const user: GhUser = { login: 'demo-dev', name: 'Demo Dev', bio: 'I build small, useful tools for shop owners · TypeScript', blog: 'https://example.com', company: null, location: null, twitter_username: 'demodev', public_repos: 4, followers: 3, html_url: 'https://github.com/demo-dev' };
const repo = (name: string, extra: Partial<GhRepo> = {}): GhRepo => ({
  name, description: 'Does one thing well', fork: false, stargazers_count: 1, forks_count: 0, topics: ['a', 'b', 'c'], license: { spdx_id: 'MIT' },
  homepage: 'https://example.com', pushed_at: '2026-04-20T00:00:00Z', html_url: `https://github.com/demo-dev/${name}`, language: 'TypeScript', ...extra,
});

describe('GitHub Profile Check', () => {
  it('gives a complete profile full marks', () => {
    const r = analyse(user, [repo('one'), repo('two'), repo('three')], true, false, NOW);
    expect(r.score).toBe(100);
    expect(r.grade).toBe('Excellent');
    expect(r.checks.every((c) => c.ok)).toBe(true);
  });

  it('finds what is missing', () => {
    const empty: GhUser = { ...user, name: null, bio: '', blog: '', twitter_username: null };
    const r = analyse(empty, [repo('test', { description: null, topics: [], license: null, homepage: null, pushed_at: '2025-01-01T00:00:00Z' }), repo('fork1', { fork: true }), repo('fork2', { fork: true })], false, true, NOW);
    const bad = r.checks.filter((c) => !c.ok).map((c) => c.id);
    for (const id of ['avatar', 'name', 'bio', 'site', 'social', 'readme', 'repos', 'desc', 'topics', 'license', 'homepage', 'active', 'names', 'forks']) expect(bad).toContain(id);
    expect(r.score).toBeLessThan(20);
    expect(r.repos[0]!.tips).toEqual(['add a description', 'add topics', 'add a licence', 'link a demo']);
  });

  it('orders own repos by stars and skips forks and archives', () => {
    const list = ownRepos([repo('a', { stargazers_count: 1 }), repo('b', { stargazers_count: 9 }), repo('c', { fork: true }), repo('d', { archived: true })]);
    expect(list.map((r) => r.name)).toEqual(['b', 'a']);
    expect(ownRepos([repo('Demo-Dev'), repo('x')], 'demo-dev').map((r) => r.name)).toEqual(['x']);
  });

  it('grades', () => {
    expect(grade(30)).toBe('Just started');
    expect(grade(80)).toBe('Strong');
  });

  it('spots the default identicon', () => {
    const px = (cols: number[][]) => new Uint8ClampedArray(cols.flatMap((c) => [...c, 255]));
    const identicon = px([...Array(60).fill([240, 240, 240]), ...Array(40).fill([94, 200, 180])]);
    const photo = px(Array.from({ length: 100 }, (_, i) => [i * 2, 255 - i, (i * 7) % 255]));
    expect(looksLikeIdenticon(identicon)).toBe(true);
    expect(looksLikeIdenticon(photo)).toBe(false);
  });

  it('writes a safe README', () => {
    const md = buildReadme({ name: 'Demo <Dev>', headline: 'Builder', intro: 'Hi | there', login: 'demo-dev', now: '', stats: false,
      projects: [{ name: 'One', url: 'https://github.com/demo-dev/one', text: 'Tool' }, { name: 'Bad', url: 'javascript:alert(1)', text: '' }],
      skills: ['Type-Script'], website: 'https://example.com/', email: 'me@example.com', linkedin: '', x: '@demodev' });
    expect(md).toContain('# Demo Dev');
    expect(md).toContain('Hi \\| there');
    expect(md).toContain('**[One](https://github.com/demo-dev/one)**');
    expect(md).not.toContain('javascript:');
    expect(md).toContain('badge/Type--Script-');
    expect(md).toContain('https://x.com/demodev');
    expect(md).toContain('mailto:me@example.com');
    expect(md).not.toContain('github-readme-stats');
  });
});
