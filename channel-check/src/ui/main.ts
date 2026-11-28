import './styles.css';
import { audit } from '../core/audit';
import type { Channel, Finding, Report, Video } from '../core/types';
import { channelFromCsv, channelFromList } from '../data/csv';
import { demoHealthy, demoRepetitive } from '../data/demo';
import { fetchChannel, YouTubeError } from '../data/youtube';
import { DICTS, type Dict, type Lang } from './i18n';

/* ---------- tiny DOM helper (always textContent, never innerHTML, so video titles can't inject markup) ---------- */
type Kids = (Node | string | null | undefined | false)[];
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...kids: Kids): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
const SVG = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/* ---------- safe storage (can throw in some embeds) ---------- */
const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k: string, v: string | null) {
    try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ }
  },
};

/* ---------- state ---------- */
type Tab = 'youtube' | 'csv' | 'list';
const urlLang = new URLSearchParams(location.search).get('lang');
const state = {
  lang: ((urlLang === 'ur' || urlLang === 'en' ? urlLang : store.get('cc_lang')) as Lang) || (navigator.language.startsWith('ur') ? 'ur' : 'en'),
  tab: 'youtube' as Tab,
  channel: '',
  key: store.get('cc_key') ?? '',
  remember: store.get('cc_key') !== null,
  list: '',
  csvName: '',
  csvText: '',
  busy: false,
  status: '' as string,
  statusErr: false,
  report: null as Report | null,
  source: null as Channel | null,
};
let abort: AbortController | null = null;
const t = (): Dict => DICTS[state.lang];

/* ---------- actions ---------- */
function run(channel: Channel) {
  if (channel.videos.length < 3) return fail('too-few');
  state.source = channel;
  state.report = audit(channel);
  state.status = '';
  state.statusErr = false;
  render();
  document.getElementById('report')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function fail(code: string) {
  state.busy = false;
  state.status = t().errors[code] ?? t().errors.api!;
  state.statusErr = true;
  render();
}

async function submit() {
  state.status = '';
  state.statusErr = false;
  try {
    if (state.tab === 'youtube') {
      state.remember ? store.set('cc_key', state.key) : store.set('cc_key', null);
      abort?.abort();
      abort = new AbortController();
      state.busy = true;
      state.status = t().checking(0, 0);
      render();
      const ch = await fetchChannel(state.channel, state.key, {
        signal: abort.signal,
        onProgress: (d, total) => {
          state.status = t().checking(d, total);
          const el = document.getElementById('status');
          if (el) el.textContent = state.status;
        },
      });
      state.busy = false;
      run(ch);
    } else if (state.tab === 'csv') {
      if (!state.csvText) return fail('csv-empty');
      run(channelFromCsv(state.csvText, state.csvName || 'CSV'));
    } else {
      const ch = channelFromList(state.list);
      if (ch.videos.length < 3) return fail('list-empty');
      run(ch);
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    if (e instanceof YouTubeError) return fail(e.code);
    return fail((e as Error).message in t().errors ? (e as Error).message : 'api');
  }
}

function setLang(l: Lang) {
  state.lang = l;
  store.set('cc_lang', l);
  render();
}

function downloadJson() {
  if (!state.report || !state.source) return;
  const blob = new Blob([JSON.stringify({ report: state.report, videos: state.source.videos }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `monetization-audit-${(state.report.channel.handle ?? 'report').replace(/[^\w-]/g, '')}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- pieces ---------- */
function logo() {
  return h('img', { src: './logo.svg?v=2', class: 'logo', alt: '', width: '40', height: '40' });
}

/** Hero art: an upload strip where a run of identical bars is highlighted — the thing the tool finds. */
function heroArt() {
  const svg = s('svg', { viewBox: '0 0 420 170', class: 'hero-art', role: 'img', 'aria-label': t().stripTitle });
  const heights = [62, 98, 41, 120, 77, 88, 88, 88, 88, 88, 88, 88, 54, 133, 70, 95];
  heights.forEach((hh, i) => {
    const same = i >= 5 && i <= 11;
    svg.append(s('rect', { x: 10 + i * 25.5, y: 150 - hh, width: 17, height: hh, rx: 4, fill: same ? 'var(--high)' : 'var(--bar)', class: same ? 'rep' : '' }));
  });
  svg.append(s('path', { d: 'M135 50 h182', stroke: 'var(--high)', 'stroke-width': 2, 'stroke-dasharray': '4 4', fill: 'none' }));
  svg.append(s('line', { x1: 0, y1: 151, x2: 420, y2: 151, stroke: 'var(--edge-strong)', 'stroke-width': 1 }));
  return svg;
}

function flaggedSeverity(r: Report): Map<string, Finding['severity']> {
  const rank = { high: 3, medium: 2, low: 1, ok: 0 } as const;
  const m = new Map<string, Finding['severity']>();
  for (const f of r.findings) {
    if (!f.applicable || f.severity === 'ok' || f.id === 'empty-descriptions') continue;
    for (const ev of f.evidence) for (const id of ev.videoIds) {
      const cur = m.get(id);
      if (!cur || rank[f.severity] > rank[cur]) m.set(id, f.severity);
    }
  }
  return m;
}

function uploadStrip(videos: Video[], r: Report) {
  const sorted = [...videos].sort((a, b) => (a.publishedAt ?? '').localeCompare(b.publishedAt ?? ''));
  const flagged = flaggedSeverity(r);
  const W = 640, H = 150, n = sorted.length;
  const gap = n > 80 ? 1 : 3;
  const bw = Math.max(1.5, (W - gap * (n - 1)) / n);
  const maxD = Math.max(60, ...sorted.map((v) => v.durationSec ?? 0));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'strip', role: 'img', 'aria-label': t().stripTitle, preserveAspectRatio: 'none' });
  const rtl = t().dir === 'rtl';
  sorted.forEach((v, i) => {
    const hh = v.durationSec ? Math.max(6, (v.durationSec / maxD) * (H - 8)) : H * 0.4;
    const x = rtl ? W - (i + 1) * bw - i * gap : i * (bw + gap);
    const sev = flagged.get(v.id);
    const rect = s('rect', { x, y: H - hh, width: bw, height: hh, rx: Math.min(3, bw / 3), class: sev ? `f-${sev}` : '' });
    const tip = s('title');
    tip.textContent = `${v.title}${v.publishedAt ? ` · ${v.publishedAt.slice(0, 10)}` : ''}`;
    rect.append(tip);
    svg.append(rect);
  });
  return svg;
}

function findingView(f: Finding, byId: Map<string, Video>) {
  const d = t();
  const txt = d.checks[f.id];
  if (!f.applicable) {
    return h('article', { class: 'finding na' }, h('div', { class: 'rail' }),
      h('div', {}, h('div', { class: 'f-head' }, h('h3', {}, txt.name), h('span', { class: 'sev' }, d.notChecked)), h('p', { class: 'why' }, d.notCheckedWhy)));
  }
  const ids = [...new Set(f.evidence.flatMap((e) => e.videoIds))];
  const showFix = f.severity !== 'ok';
  const evidenceList = h('ul', { class: 'ev' });
  for (const e of f.evidence.slice(0, 6)) {
    for (const id of e.videoIds.slice(0, 12)) {
      const v = byId.get(id);
      if (!v) continue;
      evidenceList.append(h('li', {}, v.title, h('span', { class: 'detail' }, [v.publishedAt?.slice(0, 10), v.durationSec ? `${Math.round(v.durationSec)}s` : ''].filter(Boolean).join(' · '))));
    }
    if (f.evidence.length > 1) evidenceList.append(h('li', { class: 'detail' }, e.detail));
  }
  return h('article', { class: `finding ${f.severity}` },
    h('div', { class: 'rail' }),
    h('div', {},
      h('div', { class: 'f-head' }, h('h3', {}, showFix ? txt.title : txt.name), h('span', { class: 'sev' }, d.severity[f.severity])),
      h('p', {}, showFix ? txt.result(f) : txt.ok),
      showFix && h('p', { class: 'why' }, txt.why),
      showFix && h('h4', {}, d.whatToChange),
      showFix && h('ul', {}, ...txt.fix.map((x) => h('li', {}, x))),
      showFix && ids.length > 0 && h('details', {}, h('summary', {}, d.showVideos(ids.length)), evidenceList),
    ),
  );
}

function reportView(r: Report, ch: Channel) {
  const d = t();
  const byId = new Map(ch.videos.map((v) => [v.id, v]));
  const dot = h('span', { class: 'meter-dot' });
  dot.style.setProperty(d.dir === 'rtl' ? 'right' : 'left', `${Math.min(98, Math.max(2, r.riskScore))}%`);
  if (d.dir === 'rtl') dot.style.left = 'auto';
  return h('section', { class: 'report', id: 'report', 'aria-live': 'polite' },
    h('div', { class: 'verdict' },
      h('p', { class: 'who' }, `${r.channel.name}${r.channel.handle ? ` (${r.channel.handle})` : ''}`),
      h('p', { class: `band ${r.band}` }, d.bands[r.band]),
      h('p', {}, d.bandLine[r.band]),
      h('div', { class: 'meter', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(r.riskScore), 'aria-label': d.score },
        h('div', { class: 'meter-track' }, dot),
        h('div', { class: 'meter-label' }, h('span', {}, `${d.score}: ${r.riskScore} / 100`), h('span', {}, d.videosChecked(r.videoCount, d.sources[r.channel.source]))),
      ),
    ),
    h('div', { class: 'strip-box' }, h('h2', {}, d.stripTitle), h('p', {}, d.stripHelp), uploadStrip(ch.videos, r)),
    h('div', { class: 'findings' }, h('h2', {}, d.findingsTitle), ...r.findings.map((f) => findingView(f, byId))),
    h('div', { class: 'report-actions' },
      btn(d.printReport, () => { document.querySelectorAll<HTMLDetailsElement>('.finding details').forEach((x) => (x.open = true)); window.print(); }),
      btn(d.downloadJson, downloadJson, 'ghost'),
      btn(d.startOver, () => { state.report = null; state.source = null; render(); window.scrollTo({ top: 0 }); }, 'ghost'),
    ),
    h('p', { class: 'disclaimer' }, d.disclaimer),
  );
}

function btn(label: string, onClick: () => void, kind = '', extra: Record<string, string | boolean | undefined> = {}) {
  const b = h('button', { type: 'button', class: `btn ${kind}`.trim(), ...extra }, label);
  b.addEventListener('click', onClick);
  return b;
}

function input(attrs: Record<string, string | boolean | undefined>, onInput: (v: string) => void, area = false) {
  const el = area ? h('textarea', attrs) : h('input', attrs);
  el.value = String(attrs.value ?? '');
  el.addEventListener('input', () => onInput(el.value));
  return el;
}

function emptyView() {
  const d = t();
  const demoBad = h('button', { type: 'button', class: 'btn ghost' }, d.demoBad);
  demoBad.addEventListener('click', () => run(demoRepetitive));
  const demoGood = h('button', { type: 'button', class: 'btn ghost' }, d.demoGood);
  demoGood.addEventListener('click', () => run(demoHealthy));
  return h('section', { class: 'empty' },
    heroArt(),
    h('h2', {}, d.emptyTitle),
    h('p', {}, d.emptyText),
    h('p', { class: 'demo-label' }, d.demoLabel),
    h('div', { class: 'demo' }, demoBad, demoGood),
  );
}

function formView() {
  const d = t();
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  (['youtube', 'csv', 'list'] as Tab[]).forEach((k) => {
    const b = h('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(state.tab === k), id: `tab-${k}`, 'aria-controls': 'tabpanel' }, d.tabs[k]);
    b.addEventListener('click', () => { state.tab = k; state.status = ''; render(); });
    tabs.append(b);
  });

  let body: HTMLElement;
  if (state.tab === 'youtube') {
    const remember = h('input', { type: 'checkbox', id: 'remember', checked: state.remember });
    remember.addEventListener('change', () => { state.remember = remember.checked; if (!remember.checked) store.set('cc_key', null); });
    body = h('div', {},
      h('div', { class: 'grid2' },
        h('div', {}, h('label', { class: 'f', for: 'ch' }, d.channelLabel), input({ id: 'ch', class: 'in ltr', placeholder: d.channelPh, value: state.channel, autocomplete: 'off', spellcheck: 'false' }, (v) => (state.channel = v))),
        h('div', {}, h('label', { class: 'f', for: 'key' }, d.keyLabel), input({ id: 'key', class: 'in ltr', type: 'password', placeholder: d.keyPh, value: state.key, autocomplete: 'off', spellcheck: 'false' }, (v) => (state.key = v.trim()))),
      ),
      h('label', { class: 'check', for: 'remember' }, remember, d.rememberKey),
      h('details', { class: 'help' }, h('summary', {}, d.keyHelpTitle), h('ol', {}, ...d.keyHelp.map((x) => h('li', {}, x)))),
    );
  } else if (state.tab === 'csv') {
    const file = h('input', { type: 'file', accept: '.csv,.tsv,text/csv', class: 'sr', id: 'csv' });
    const drop = h('label', { class: 'drop', for: 'csv' }, state.csvName || d.csvDrop);
    const load = (f: File | undefined) => {
      if (!f) return;
      f.text().then((txt) => { state.csvText = txt; state.csvName = f.name; render(); });
    };
    file.addEventListener('change', () => load(file.files?.[0]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer?.files[0]); });
    body = h('div', {}, h('span', { class: 'f' }, d.csvLabel), file, drop, h('p', { class: 'hint' }, d.csvHelp));
  } else {
    body = h('div', {}, h('label', { class: 'f', for: 'list' }, d.listLabel), input({ id: 'list', class: 'in', placeholder: d.listPh, value: state.list }, (v) => (state.list = v), true));
  }

  const form = h('form', { class: 'panel', id: 'tabpanel', role: 'tabpanel', 'aria-labelledby': `tab-${state.tab}` },
    tabs, body,
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn', disabled: state.busy }, d.check),
    ),
    h('div', { class: `status${state.statusErr ? ' err' : ''}`, id: 'status', role: state.statusErr ? 'alert' : 'status' }, state.status),
  );
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!state.busy) void submit(); });
  return form;
}

/* ---------- render ---------- */
function render() {
  const d = t();
  document.documentElement.lang = state.lang;
  document.documentElement.dir = d.dir;
  document.title = `${d.appName}`;

  const langBtn = (l: Lang, label: string) => {
    const b = h('button', { type: 'button', class: 'pill', 'aria-pressed': String(state.lang === l), lang: l }, label);
    b.addEventListener('click', () => setLang(l));
    return b;
  };

  const focusId = document.activeElement?.id;
  const app = document.getElementById('app')!;
  app.replaceChildren(
    h('div', { class: 'wrap' },
      h('header', { class: 'top' },
        h('div', { class: 'top-l' }, h('a', { class: 'back', href: '../', 'aria-label': state.lang === 'ur' ? 'تمام ٹولز پر واپس' : 'Back to all tools' }, h('span', { class: 'back-a', 'aria-hidden': 'true' }, '‹'), h('span', { class: 'back-t' }, state.lang === 'ur' ? 'تمام ٹولز' : 'All tools')),
          h('a', { class: 'brand', href: './' }, logo(), h('span', {}, h('span', { class: 'brand-name' }, d.appName), h('small', {}, d.tagline)))),
        h('div', { class: 'tools' }, langBtn('en', 'English'), langBtn('ur', 'اردو')),
      ),
      h('main', {},
        h('section', { class: 'hero' }, h('h1', {}, d.h1), h('p', { class: 'lead' }, d.lead)),
        h('div', { class: 'workspace' },
          h('aside', { class: 'side' }, formView(), h('p', { class: 'privacy' }, d.privacy)),
          h('div', { class: 'results' }, state.report && state.source ? reportView(state.report, state.source) : emptyView()),
        ),
      ),
      h('footer', {}, h('span', {}, d.footer), h('a', { class: 'gh', href: 'https://github.com/vynoriq/monetization-auditor' }, 'GitHub')),
    ),
  );
  if (focusId) document.getElementById(focusId)?.focus();
}

render();
