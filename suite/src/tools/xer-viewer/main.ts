import { btn, download, dropZone, h, icon, mount, on, pickFiles, shell, toast } from '../../kit/kit';
import { type Act, type Project, type XerFile, critical, day, decode, fmt, isMilestone, parseXer, toMs, wbsPath } from './xer';
import { CSTR, type Check, health } from './health';
import { type CompareResult, type Kind, compare } from './compare';
import { sampleXer } from './sample';
import './style.css';

const META = { name: 'XER Viewer', tagline: 'Open Primavera P6 schedules free', slug: 'xer-viewer' };
const ROW = 30; const HEAD = 46;

type Tab = 'schedule' | 'health' | 'compare';
type Filter = 'all' | 'critical' | 'active' | 'todo' | 'ms' | 'ids';
type Zoom = 'week' | 'month' | 'quarter';

let file: XerFile | null = null; let fileName = '';
let proj: Project | null = null;
let other: { proj: Project; name: string } | null = null; let cmp: CompareResult | null = null;
let tab: Tab = 'schedule'; let filter: Filter = 'all'; let idFilter: { label: string; ids: Set<string> } | null = null;
let q = ''; let zoom: Zoom = 'month'; let grouped = true; const collapsed = new Set<string>();
let selected: Act | null = null; let cmpKind: Kind | 'all' = 'all';
let checks: Check[] = [];

/* ---------------- load ---------------- */
async function openFile(f: File, asCompare = false) {
  try {
    const x = parseXer(decode(await f.arrayBuffer()));
    if (asCompare) { setOther(x, f.name); return; }
    file = x; fileName = f.name; choose(x.projects[0]!);
    toast(`${x.projects.reduce((n, p) => n + p.acts.length, 0)} activities loaded.`);
  } catch (e) { toast(e instanceof Error ? e.message : 'This file could not be read.', 'bad'); }
}
function openText(text: string, name: string, asCompare = false) {
  const x = parseXer(text);
  if (asCompare) setOther(x, name); else { file = x; fileName = name; choose(x.projects[0]!); }
}
function setOther(x: XerFile, name: string) {
  if (!proj) return;
  const match = x.projects.find((p) => p.code === proj!.code) ?? x.projects[0]!;
  other = { proj: match, name }; cmp = compare(proj, match); tab = 'compare'; render();
  toast('Compared. Activities are matched by Activity ID.');
}
function choose(p: Project) {
  proj = p; selected = null; other = null; cmp = null; idFilter = null; filter = 'all'; q = ''; tab = 'schedule'; collapsed.clear();
  checks = health(p); render();
}

/* ---------------- rows (WBS tree + activities) ---------------- */
type R = { kind: 'wbs'; id: string; depth: number; label: string; start: string; finish: string; count: number } | { kind: 'act'; a: Act; depth: number };

function matches(a: Act): boolean {
  if (q) { const s = q.toLowerCase(); if (!a.code.toLowerCase().includes(s) && !a.name.toLowerCase().includes(s)) return false; }
  switch (filter) {
    case 'critical': return critical(a);
    case 'active': return a.status === 'in-progress';
    case 'todo': return a.status === 'not-started';
    case 'ms': return isMilestone(a);
    case 'ids': return idFilter ? idFilter.ids.has(a.id) : true;
    default: return true;
  }
}
const byStart = (x: Act, y: Act) => (x.start || '9').localeCompare(y.start || '9') || x.code.localeCompare(y.code);

function rows(p: Project): R[] {
  const acts = p.acts.filter(matches);
  if (!grouped) return acts.sort(byStart).map((a) => ({ kind: 'act', a, depth: 0 }));
  const kids = new Map<string, typeof p.wbs>(); const root = p.wbs.find((w) => w.isProject);
  for (const w of p.wbs) if (!w.isProject) { const k = kids.get(w.parent) ?? []; k.push(w); kids.set(w.parent, k); }
  for (const k of kids.values()) k.sort((a, b) => a.seq - b.seq || a.code.localeCompare(b.code));
  const actsBy = new Map<string, Act[]>(); for (const a of acts) { const l = actsBy.get(a.wbs) ?? []; l.push(a); actsBy.set(a.wbs, l); }
  const wById = new Map(p.wbs.map((w) => [w.id, w]));
  const build = (wid: string, depth: number): { rows: R[]; acts: Act[] } => {
    const mine = (actsBy.get(wid) ?? []).sort(byStart);
    const childRows: R[] = []; let all: Act[] = [...mine];
    for (const c of kids.get(wid) ?? []) { const r = build(c.id, depth + 1); if (!r.acts.length) continue; childRows.push(...r.rows); all = all.concat(r.acts); }
    if (!all.length) return { rows: [], acts: [] };
    const w = wById.get(wid);
    const own: R[] = mine.map((a) => ({ kind: 'act', a, depth: depth + 1 }));
    if (w && !w.isProject) {
      const s = all.reduce((m, a) => (a.start && (!m || a.start < m) ? a.start : m), '');
      const f = all.reduce((m, a) => (a.finish > m ? a.finish : m), '');
      const head: R = { kind: 'wbs', id: wid, depth, label: `${w.code}  ${w.name}`, start: s, finish: f, count: all.length };
      return { rows: collapsed.has(wid) ? [head] : [head, ...own, ...childRows], acts: all };
    }
    return { rows: [...own, ...childRows], acts: all };
  };
  const res = root ? build(root.id, -1) : { rows: [] as R[], acts: [] as Act[] };
  const placed = new Set(res.acts.map((a) => a.id));
  const out = res.rows;
  for (const a of acts.filter((x) => !placed.has(x.id)).sort(byStart)) out.push({ kind: 'act', a, depth: 0 });
  return out;
}

/* ---------------- schedule grid with Gantt (only visible rows are drawn) ---------------- */
function scheduleView(p: Project): HTMLElement {
  const list = rows(p);
  const narrow = window.innerWidth < 760;
  const LEFT = narrow ? 230 : 680;
  const px = zoom === 'week' ? 16 : zoom === 'month' ? 4.2 : 1.5;
  const all = p.acts.filter((a) => a.start || a.finish);
  const t0 = Math.min(...all.map((a) => toMs(a.start || a.finish))) - 10 * 86400000;
  const t1 = Math.max(...all.map((a) => toMs(a.finish || a.start)), p.dataDate ? toMs(p.dataDate) : 0) + 20 * 86400000;
  const x = (s: string) => ((toMs(s) - t0) / 86400000) * px;
  const W = LEFT + ((t1 - t0) / 86400000) * px;

  // timeline header: months (and weeks when zoomed in)
  const head = h('div', { class: 'xv-head', style: `width:${W}px` });
  head.append(h('div', { class: 'xv-hcells', style: `width:${LEFT}px` },
    h('span', { class: 'c-id' }, 'Activity ID'), h('span', { class: 'c-name' }, 'Activity name'),
    narrow ? null : h('span', { class: 'c-n' }, 'Dur'), narrow ? null : h('span', { class: 'c-d' }, 'Start'), narrow ? null : h('span', { class: 'c-d' }, 'Finish'), h('span', { class: 'c-n' }, 'TF')));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const d0 = new Date(t0); let m = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1);
  while (m < t1) {
    const d = new Date(m); const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (zoom === 'quarter' ? 3 : 1), 1);
    const l = LEFT + ((Math.max(m, t0) - t0) / 86400000) * px; const w = ((Math.min(next, t1) - Math.max(m, t0)) / 86400000) * px;
    const label = zoom === 'quarter' ? `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}` : `${MON[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
    head.append(h('div', { class: 'xv-mon', style: `left:${l}px;width:${w}px` }, w > 34 ? label : ''));
    m = next;
  }
  const grid = h('div', { class: 'xv-grid', style: `width:${W}px;height:${HEAD + list.length * ROW + 8}px` });
  if (p.dataDate) grid.append(h('div', { class: 'xv-dd', style: `left:${LEFT + x(p.dataDate)}px`, title: `Data date ${fmt(p.dataDate)}` }));
  const layer = h('div', { class: 'xv-layer' });
  grid.append(head, layer);
  const scroll = h('div', { class: 'xv-scroll', tabindex: 0, 'aria-label': 'Schedule table and Gantt chart' }, grid);

  const draw = () => {
    const top = Math.max(0, Math.floor((scroll.scrollTop - HEAD) / ROW) - 10);
    const end = Math.min(list.length, top + Math.ceil(scroll.clientHeight / ROW) + 25);
    const out: HTMLElement[] = [];
    for (let i = top; i < end; i++) {
      const r = list[i]!; const y = HEAD + i * ROW;
      if (r.kind === 'wbs') {
        const open = !collapsed.has(r.id);
        const cells = h('div', { class: 'xv-cells wbs', style: `width:${LEFT}px` },
          h('span', { class: 'c-wbs', style: `padding-left:${8 + Math.max(0, r.depth) * 14}px` }, h('b', { class: 'tw' }, open ? '▾' : '▸'), r.label, h('small', {}, ` ${r.count}`)),
          narrow ? null : h('span', { class: 'c-d' }, fmt(r.start)), narrow ? null : h('span', { class: 'c-d' }, fmt(r.finish)));
        const row = h('div', { class: 'xv-row wbs', style: `top:${y}px;width:${W}px` }, cells);
        if (r.start && r.finish) row.append(h('div', { class: 'xv-sum', style: `left:${LEFT + x(r.start)}px;width:${Math.max(2, x(r.finish) - x(r.start))}px` }));
        on(cells, 'click', () => { if (open) collapsed.add(r.id); else collapsed.delete(r.id); render(); });
        out.push(row);
      } else {
        const a = r.a; const crit = critical(a);
        const cls = `xv-row${selected?.id === a.id ? ' sel' : ''}${a.status === 'complete' ? ' done' : ''}`;
        const cells = h('div', { class: 'xv-cells', style: `width:${LEFT}px` },
          h('span', { class: 'c-id' }, a.code), h('span', { class: 'c-name', style: `padding-left:${Math.max(0, r.depth) * 14}px`, title: a.name }, a.name),
          narrow ? null : h('span', { class: 'c-n' }, isMilestone(a) ? '0' : String(a.odDays)), narrow ? null : h('span', { class: 'c-d' }, fmt(a.start), a.actStart ? h('sup', {}, 'A') : null),
          narrow ? null : h('span', { class: 'c-d' }, fmt(a.finish), a.actFinish ? h('sup', {}, 'A') : null), h('span', { class: `c-n ${a.tfDays !== null && a.tfDays < 0 ? 'neg' : crit ? 'crit' : ''}` }, a.tfDays === null ? '' : String(a.tfDays)));
        const row = h('div', { class: cls, style: `top:${y}px;width:${W}px` }, cells);
        if (a.start && a.finish) {
          if (isMilestone(a)) row.append(h('div', { class: `xv-ms${crit ? ' crit' : ''}${a.status === 'complete' ? ' done' : ''}`, style: `left:${LEFT + x(a.type === 'finish-ms' ? a.finish : a.start) - 7}px` }));
          else {
            const l = x(a.start); const w = Math.max(3, x(a.finish) - l);
            const bar = h('div', { class: `xv-bar${crit ? ' crit' : ''}${a.status === 'complete' ? ' done' : ''}`, style: `left:${LEFT + l}px;width:${w}px` });
            if (a.status === 'in-progress' && p.dataDate) bar.append(h('i', { style: `width:${Math.min(100, Math.max(0, ((x(p.dataDate) - l) / w) * 100))}%` }));
            row.append(bar);
          }
        }
        on(row, 'click', () => { selected = a; render(true); });
        out.push(row);
      }
    }
    layer.replaceChildren(...out);
  };
  let raf = 0;
  on(scroll, 'scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }, { passive: true });
  requestAnimationFrame(() => {
    scroll.scrollTop = scrollMemory.top; scroll.scrollLeft = scrollMemory.left; draw();
    on(scroll, 'scroll', () => { scrollMemory.top = scroll.scrollTop; scrollMemory.left = scroll.scrollLeft; }, { passive: true });
  });
  draw();

  const search = h('input', { type: 'search', placeholder: 'Search ID or name…', value: q, class: 'xv-search', 'aria-label': 'Search activities' });
  on(search, 'input', () => { q = search.value.trim(); scrollMemory.top = 0; render(); requestAnimationFrame(() => (document.querySelector('.xv-search') as HTMLInputElement | null)?.focus()); });
  const fl = h('div', { class: 'k-seg' }, ...([['all', 'All'], ['critical', 'Critical'], ['active', 'In progress'], ['todo', 'Not started'], ['ms', 'Milestones']] as [Filter, string][])
    .map(([k, t]) => on(h('button', { type: 'button', 'aria-pressed': String(filter === k) }, t), 'click', () => { filter = k; idFilter = null; scrollMemory.top = 0; render(); })));
  const zm = h('div', { class: 'k-seg' }, ...([['week', 'Weeks'], ['month', 'Months'], ['quarter', 'Quarters']] as [Zoom, string][])
    .map(([k, t]) => on(h('button', { type: 'button', 'aria-pressed': String(zoom === k) }, t), 'click', () => { zoom = k; render(); })));
  const grp = on(h('button', { type: 'button', class: 'k-btn sm', 'aria-pressed': String(grouped) }, grouped ? 'Grouped by WBS' : 'Flat list'), 'click', () => { grouped = !grouped; render(); });
  return h('section', { class: 'k-card xv-sched' },
    h('div', { class: 'xv-tools' }, search, fl, h('span', { class: 'k-grow' }), grp, zm),
    idFilter ? h('div', { class: 'xv-chip' }, icon('alert', 15), `Showing: ${idFilter.label} (${idFilter.ids.size})`, btn('Show all', () => { idFilter = null; filter = 'all'; render(); }, 'sm')) : null,
    list.length ? scroll : h('div', { class: 'k-empty' }, icon('eye', 28), h('b', {}, 'Nothing matches'), h('span', {}, 'Try another filter or search.')),
    h('div', { class: 'xv-legend' }, h('span', {}, h('i', { class: 'lg crit' }), 'Critical (float ≤ 0)'), h('span', {}, h('i', { class: 'lg norm' }), 'Has float'),
      h('span', {}, h('i', { class: 'lg done' }), 'Complete'), h('span', {}, h('i', { class: 'lg ms' }), 'Milestone'), h('span', {}, h('i', { class: 'lg dd' }), 'Data date'), h('span', {}, '"A" = actual date')));
}
const scrollMemory = { top: 0, left: 0 };

/* ---------------- side panel ---------------- */
function detail(p: Project, a: Act): HTMLElement {
  const link = (id: string, extra: string) => {
    const t = p.byId.get(id);
    return on(h('button', { type: 'button', class: 'xv-link' }, h('b', {}, t?.code ?? id), h('span', {}, t?.name ?? ''), h('small', {}, extra)), 'click', () => { if (t) { selected = t; render(true); } });
  };
  const lag = (n: number) => (n ? ` ${n > 0 ? '+' : ''}${n}d` : '');
  const kv = (k: string, v: string) => (v ? h('div', { class: 'xv-kv' }, h('span', {}, k), h('b', {}, v)) : null);
  return h('aside', { class: 'xv-panel', role: 'dialog', 'aria-label': `Activity ${a.code}` },
    h('div', { class: 'k-row' }, h('div', { class: 'k-grow' }, h('small', { class: 'k-muted' }, a.code), h('h3', {}, a.name)),
      btn(icon('close', 17), () => { selected = null; render(true); }, 'icon sm', { 'aria-label': 'Close' })),
    h('div', { class: 'xv-tags' }, h('span', { class: `k-pill ${a.status === 'complete' ? 'good' : a.status === 'in-progress' ? 'info' : ''}` }, a.status.replace('-', ' ')),
      critical(a) ? h('span', { class: 'k-pill bad' }, 'Critical') : null, isMilestone(a) ? h('span', { class: 'k-pill' }, 'Milestone') : null, a.type === 'loe' ? h('span', { class: 'k-pill' }, 'Level of effort') : null),
    kv('WBS', wbsPath(p, a.wbs)), kv('Start', fmt(a.start) + (a.actStart ? ' (actual)' : '')), kv('Finish', fmt(a.finish) + (a.actFinish ? ' (actual)' : '')),
    kv('Original duration', `${a.odDays} d`), kv('Remaining duration', `${a.rdDays} d`), kv('Total float', a.tfDays === null ? '' : `${a.tfDays} d`), kv('Free float', a.ffDays === null ? '' : `${a.ffDays} d`),
    kv('% complete', `${a.pct}%`), kv('Constraint', a.cstr ? `${CSTR[a.cstr] ?? a.cstr}${a.cstrDate ? ` ${fmt(a.cstrDate)}` : ''}` : ''), kv('Resources', a.rsrc.join(', ')),
    h('h4', {}, `Predecessors (${(p.preds.get(a.id) ?? []).length})`), ...(p.preds.get(a.id) ?? []).map((r) => link(r.pred, `${r.type}${lag(r.lagDays)}`)),
    h('h4', {}, `Successors (${(p.succs.get(a.id) ?? []).length})`), ...(p.succs.get(a.id) ?? []).map((r) => link(r.succ, `${r.type}${lag(r.lagDays)}`)));
}

/* ---------------- health ---------------- */
function healthView(): HTMLElement {
  const pass = checks.filter((c) => c.pass === true).length; const graded = checks.filter((c) => c.pass !== null).length;
  return h('section', { class: 'k-card' },
    h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, 'Schedule health check'), h('span', { class: `k-pill ${pass === graded ? 'good' : pass >= graded - 2 ? 'warn' : 'bad'}` }, `${pass} of ${graded} passed`)),
    h('p', { class: 'k-muted k-small' }, 'Checks in the style of the DCMA 14-point assessment, on open activities (LOE and WBS summaries left out). Use it as a guide — your contract or planner may set other limits.'),
    h('div', { class: 'xv-checks' }, ...checks.map((c) => h('div', { class: `xv-check ${c.pass === true ? 'ok' : c.pass === false ? 'no' : 'info'}` },
      h('div', { class: 'k-row' }, h('span', { class: 'xv-dot' }, icon(c.pass === false ? 'alert' : 'check', 15)), h('b', { class: 'k-grow' }, c.name), h('span', { class: 'xv-val' }, c.value)),
      h('p', {}, c.what), h('small', {}, `Limit: ${c.limit}`),
      c.acts.length ? btn(`Show ${c.acts.length} activit${c.acts.length === 1 ? 'y' : 'ies'}`, () => { idFilter = { label: c.name, ids: new Set(c.acts) }; filter = 'ids'; tab = 'schedule'; scrollMemory.top = 0; render(); }, 'sm') : null))));
}

/* ---------------- compare ---------------- */
function compareView(p: Project): HTMLElement {
  if (!other || !cmp) {
    return h('section', { class: 'k-card' }, h('h2', {}, 'Compare two updates'),
      h('p', { class: 'k-muted' }, 'Open another .xer of the same project (for example last month’s update). You will see the finish date movement, new and deleted activities, slipped dates, duration and float changes, and logic changes. Activities are matched by Activity ID.'),
      dropZone({ accept: '.xer', multiple: false, title: 'Open the other update (.xer)', hint: 'Read in your browser. Nothing is uploaded.', icon: 'file', onFiles: (f) => void openFile(f[0]!, true) }),
      h('div', { class: 'k-row', style: 'margin-top:12px' }, btn('Try with the demo update', () => openText(sampleXer(proj?.code === 'DEMO-TOWER' ? 2 : 1), 'demo-update-2.xer', true), 'sm')));
  }
  const c = cmp;
  const shift = c.finishShift;
  const tile = (n: string, l: string, cls = '') => h('div', { class: `xv-tile ${cls}` }, h('b', {}, n), h('span', {}, l));
  const list = c.diffs.filter((d) => cmpKind === 'all' || d.kind === cmpKind);
  const seg = h('div', { class: 'k-seg' }, ...([['all', 'All'], ['changed', 'Changed'], ['added', 'Added'], ['deleted', 'Deleted']] as [Kind | 'all', string][])
    .map(([k, t]) => on(h('button', { type: 'button', 'aria-pressed': String(cmpKind === k) }, t), 'click', () => { cmpKind = k; render(); })));
  return h('section', { class: 'k-card' },
    h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, `Compared with ${other.name}`), btn('Clear', () => { other = null; cmp = null; render(); }, 'sm')),
    h('p', { class: 'k-muted k-small' }, `This file: data date ${fmt(p.dataDate)} · other file: data date ${fmt(other.proj.dataDate)}. Shifts show how the other file moved compared with this one (+ = later).`),
    h('div', { class: 'xv-tiles' }, tile(`${shift > 0 ? '+' : ''}${shift} d`, `Finish ${fmt(c.finishA)} → ${fmt(c.finishB)}`, shift > 0 ? 'bad' : shift < 0 ? 'good' : ''),
      tile(String(c.changed), 'Changed'), tile(String(c.added), 'Added'), tile(String(c.deleted), 'Deleted'), tile(`+${c.logicAdded} / −${c.logicRemoved}`, 'Logic links added / removed')),
    h('div', { class: 'k-row', style: 'margin:14px 0 10px' }, h('h3', { class: 'k-grow', style: 'margin:0' }, `${list.length} activities`), seg),
    list.length ? h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' },
      h('thead', {}, h('tr', {}, ...['Activity', 'Change', 'Start shift', 'Finish shift', 'What changed'].map((t) => h('th', {}, t)))),
      h('tbody', {}, ...list.slice(0, 1500).map((d) => h('tr', {},
        h('td', {}, h('b', {}, d.code), h('small', { class: 'xv-sub' }, d.name)),
        h('td', {}, h('span', { class: `k-pill ${d.kind === 'added' ? 'info' : d.kind === 'deleted' ? 'bad' : 'warn'}` }, d.kind)),
        h('td', { class: d.startShift > 0 ? 'neg' : '' }, d.startShift ? `${d.startShift > 0 ? '+' : ''}${d.startShift} d` : ''),
        h('td', { class: d.finishShift > 0 ? 'neg' : '' }, d.finishShift ? `${d.finishShift > 0 ? '+' : ''}${d.finishShift} d` : ''),
        h('td', {}, d.notes.join(' · '))))))) : h('div', { class: 'k-empty' }, h('b', {}, 'No differences of this kind')));
}

/* ---------------- export ---------------- */
async function exportXlsx(p: Project) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const acts = [...p.acts].sort(byStart).map((a) => ({
    'Activity ID': a.code, 'Activity name': a.name, WBS: wbsPath(p, a.wbs), Status: a.status, Type: a.type,
    'Original duration (d)': a.odDays, 'Remaining duration (d)': a.rdDays, Start: day(a.start), 'Start actual': a.actStart ? 'A' : '',
    Finish: day(a.finish), 'Finish actual': a.actFinish ? 'A' : '', 'Total float (d)': a.tfDays ?? '', 'Free float (d)': a.ffDays ?? '', '% complete': a.pct,
    Critical: critical(a) ? 'Yes' : '', Constraint: a.cstr ? (CSTR[a.cstr] ?? a.cstr) : '', 'Constraint date': day(a.cstrDate),
    Predecessors: (p.preds.get(a.id) ?? []).map((r) => `${p.byId.get(r.pred)?.code ?? r.pred} ${r.type}${r.lagDays ? (r.lagDays > 0 ? '+' : '') + r.lagDays : ''}`).join(', '),
    Resources: a.rsrc.join(', '),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(acts), 'Activities');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(checks.map((c) => ({ Check: c.name, What: c.what, Limit: c.limit, Result: c.value, Pass: c.pass === null ? 'info' : c.pass ? 'Pass' : 'Fail',
    Activities: c.acts.map((id) => p.byId.get(id)?.code ?? id).join(', ') }))), 'Health check');
  if (cmp && other) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cmp.diffs.map((d) => ({ 'Activity ID': d.code, 'Activity name': d.name, Change: d.kind,
    'Start shift (d)': d.startShift || '', 'Finish shift (d)': d.finishShift || '', Details: d.notes.join('; ') }))), 'Compare');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  download(out, `${p.code || 'schedule'}-${day(p.dataDate) || 'export'}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/* ---------------- pages ---------------- */
function landing(): HTMLElement {
  const feat = (ic: string, t: string, d: string) => h('div', { class: 'xv-feat' }, h('span', { class: 'xv-fi' }, icon(ic, 20)), h('b', {}, t), h('span', {}, d));
  return h('div', {},
    dropZone({ accept: '.xer', multiple: false, title: 'Open a Primavera P6 .xer file', hint: 'Drop it here or click to choose. It is read in your browser — nothing is uploaded.', icon: 'file', onFiles: (f) => void openFile(f[0]!) }),
    h('div', { class: 'k-row xv-demo' }, h('span', { class: 'k-muted' }, 'No file at hand?'), btn([icon('eye', 16), 'Open the demo schedule'], () => openText(sampleXer(1), 'demo-tower.xer'), 'sm')),
    h('div', { class: 'xv-feats' },
      feat('eye', 'Gantt chart', 'Activities grouped by WBS with bars, milestones and the data date line.'),
      feat('alert', 'Critical path', 'Critical and negative-float activities in red. One click to list them.'),
      feat('check', 'Health check', 'DCMA-style checks: missing logic, leads, lags, constraints, high float and more.'),
      feat('rotate', 'Compare updates', 'Open last month’s .xer and see the finish slip, new, deleted and changed activities.'),
      feat('download', 'Excel export', 'Activities, logic, health check and comparison in one .xlsx file.'),
      feat('lock', 'Private', 'No account, no upload, no P6 licence. Works offline once loaded.')),
    h('section', { class: 'k-card xv-faq' }, h('h2', {}, 'Questions'),
      ...[['Do I need Primavera P6?', 'No. Export the schedule from P6 as .xer (File → Export → Primavera PM XER) and open it here. The viewer reads it in your browser.'],
        ['Is my schedule uploaded?', 'No. The file never leaves your computer — the page does all the work. You can even disconnect the internet after the page loads.'],
        ['Can I edit the schedule?', 'Not yet. This is a viewer and checker: it shows the dates and float that P6 calculated when the file was exported.'],
        ['What about Microsoft Project files?', 'This version reads P6 .xer files. Support for MS Project XML is planned.']]
        .map(([qq, a]) => h('details', {}, h('summary', {}, qq!), h('p', {}, a!)))));
}

function workspace(p: Project): HTMLElement {
  const n = p.acts.length; const done = p.acts.filter((a) => a.status === 'complete').length; const act = p.acts.filter((a) => a.status === 'in-progress').length;
  const crit = p.acts.filter(critical).length;
  const tile = (v: string, l: string, cls = '') => h('div', { class: `xv-tile ${cls}` }, h('b', {}, v), h('span', {}, l));
  const pick = file && file.projects.length > 1 ? (() => { const s = h('select', { 'aria-label': 'Project' }, ...file.projects.map((x) => h('option', { value: x.id, selected: x.id === p.id }, `${x.code} — ${x.name}`))); on(s, 'change', () => choose(file!.projects.find((x) => x.id === s.value)!)); return s; })() : null;
  const tabs = h('div', { class: 'k-seg xv-tabs', role: 'tablist' }, ...([['schedule', 'Schedule'], ['health', `Health check`], ['compare', other ? 'Compare ✓' : 'Compare']] as [Tab, string][])
    .map(([k, t]) => on(h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), 'aria-pressed': String(tab === k) }, t), 'click', () => { tab = k; render(); })));
  return h('div', {},
    h('div', { class: 'xv-bar-top' },
      h('div', { class: 'k-grow' }, h('small', { class: 'k-muted' }, `${fileName} · P6 ${file?.version ?? ''}`), h('h2', { class: 'xv-pname' }, `${p.code} — ${p.name}`), pick),
      btn([icon('download', 16), 'Excel'], () => void exportXlsx(p), 'sm'),
      btn([icon('upload', 16), 'Open another'], () => void pickFiles('.xer', false).then((f) => f[0] && openFile(f[0])), 'sm')),
    h('div', { class: 'xv-tiles' }, tile(fmt(p.dataDate) || '—', 'Data date'), tile(fmt(p.start), 'Start'), tile(fmt(p.finish), 'Finish', 'accent'),
      tile(String(n), 'Activities'), tile(`${Math.round((done / n) * 100)}%`, `${done} complete · ${act} in progress`), tile(String(crit), 'Critical', crit ? 'bad' : 'good')),
    tabs,
    tab === 'schedule' ? scheduleView(p) : tab === 'health' ? healthView() : compareView(p));
}

function render(keepScroll = false) {
  if (!keepScroll && tab !== 'schedule') scrollMemory.top = 0;
  const body = proj ? workspace(proj) : landing();
  mount(shell(META, proj ? null : { title: 'Open Primavera P6 .xer files free — in your browser.',
    lead: 'See the Gantt chart, critical path and float of any P6 schedule without a Primavera licence. Run a DCMA-style health check and compare two updates. Free instead of P6 or paid XER readers — and your schedule is never uploaded.' }, body,
  proj && selected ? detail(proj, selected) : null));
}

on(window, 'resize', () => { if (proj && tab === 'schedule') render(true); });
render();
