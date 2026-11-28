/* A made-up DEMO schedule (no real project) written as a real XER file, so people can try the viewer without a file.
 * A tiny forward/backward pass (calendar days, 8 h/day) fills in dates and float, so everything is consistent. */

interface S { code: string; name: string; wbs: string; dur: number; preds: [string, 'FS' | 'SS', number][]; ms?: 'start' | 'finish'; rsrc?: string; cstr?: string }

const WBS = [['1', 'DEMO', 'Demo Tower — sample schedule', ''], ['2', 'PRE', 'Pre-construction', '1'], ['3', 'SUB', 'Substructure', '1'], ['4', 'SUP', 'Superstructure', '1'], ['5', 'MEP', 'MEP services', '1'], ['6', 'FIN', 'Finishes and handover', '1']] as const;

const BASE: S[] = [
  { code: 'MS-1000', name: 'Notice to proceed', wbs: '2', dur: 0, preds: [], ms: 'start' },
  { code: 'PRE-1010', name: 'Mobilisation and site set-up', wbs: '2', dur: 14, preds: [['MS-1000', 'FS', 0]], rsrc: 'General labour' },
  { code: 'PRE-1020', name: 'Shop drawings — foundations', wbs: '2', dur: 21, preds: [['MS-1000', 'FS', 0]], rsrc: 'Design team' },
  { code: 'PRE-1030', name: 'Approval of foundation drawings', wbs: '2', dur: 14, preds: [['PRE-1020', 'FS', 0]] },
  { code: 'SUB-2010', name: 'Excavation and shoring', wbs: '3', dur: 20, preds: [['PRE-1010', 'FS', 0], ['PRE-1030', 'FS', 0]], rsrc: 'Excavator crew' },
  { code: 'SUB-2020', name: 'Blinding and waterproofing', wbs: '3', dur: 8, preds: [['SUB-2010', 'FS', 0]], rsrc: 'General labour' },
  { code: 'SUB-2030', name: 'Raft foundation — rebar and pour', wbs: '3', dur: 18, preds: [['SUB-2020', 'FS', 0]], rsrc: 'Concrete crew' },
  { code: 'SUB-2040', name: 'Basement walls', wbs: '3', dur: 16, preds: [['SUB-2030', 'FS', 3]], rsrc: 'Concrete crew' },
  { code: 'SUB-2050', name: 'Backfilling', wbs: '3', dur: 7, preds: [['SUB-2040', 'FS', 0]], rsrc: 'Excavator crew' },
  { code: 'SUP-3010', name: 'Ground floor columns and slab', wbs: '4', dur: 15, preds: [['SUB-2040', 'FS', 0]], rsrc: 'Concrete crew' },
  { code: 'SUP-3020', name: 'First floor frame', wbs: '4', dur: 14, preds: [['SUP-3010', 'FS', 0]], rsrc: 'Concrete crew' },
  { code: 'SUP-3030', name: 'Second floor frame', wbs: '4', dur: 14, preds: [['SUP-3020', 'FS', 0]], rsrc: 'Concrete crew' },
  { code: 'SUP-3040', name: 'Roof slab', wbs: '4', dur: 12, preds: [['SUP-3030', 'FS', 0]], rsrc: 'Concrete crew' },
  { code: 'SUP-3050', name: 'Blockwork — all floors', wbs: '4', dur: 30, preds: [['SUP-3020', 'SS', 10]], rsrc: 'Masons' },
  { code: 'MEP-4010', name: 'MEP shop drawings and approval', wbs: '5', dur: 35, preds: [['MS-1000', 'FS', 0]], rsrc: 'Design team' },
  { code: 'MEP-4020', name: 'Electrical first fix', wbs: '5', dur: 25, preds: [['SUP-3050', 'SS', 7], ['MEP-4010', 'FS', 0]], rsrc: 'Electricians' },
  { code: 'MEP-4030', name: 'Plumbing and drainage first fix', wbs: '5', dur: 22, preds: [['SUP-3050', 'SS', 7], ['MEP-4010', 'FS', 0]], rsrc: 'Plumbers' },
  { code: 'MEP-4040', name: 'HVAC ducting', wbs: '5', dur: 28, preds: [['SUP-3040', 'FS', 0]], rsrc: 'HVAC crew' },
  { code: 'FIN-5010', name: 'Plaster and screed', wbs: '6', dur: 24, preds: [['MEP-4020', 'FS', 0], ['MEP-4030', 'FS', 0]], rsrc: 'Masons' },
  { code: 'FIN-5020', name: 'Tiling and flooring', wbs: '6', dur: 20, preds: [['FIN-5010', 'FS', 0]], rsrc: 'Finishing crew' },
  { code: 'FIN-5030', name: 'Painting', wbs: '6', dur: 18, preds: [['FIN-5020', 'SS', 6], ['MEP-4040', 'FS', 0]], rsrc: 'Painters' },
  { code: 'FIN-5040', name: 'Testing and commissioning', wbs: '6', dur: 14, preds: [['FIN-5030', 'FS', 0]], rsrc: 'Electricians' },
  { code: 'FIN-5050', name: 'Snagging and authority inspection', wbs: '6', dur: 10, preds: [['FIN-5040', 'FS', 0]] },
  { code: 'MS-9000', name: 'Practical completion', wbs: '6', dur: 0, preds: [['FIN-5050', 'FS', 0]], ms: 'finish' },
];

const DAY = 86400000;
const iso = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:00`; };

function cpm(acts: S[], start: number, progressDays: number, slip: Record<string, number>) {
  const es = new Map<string, number>(); const ef = new Map<string, number>();
  for (const a of acts) {
    let s = 0;
    for (const [p, t, lag] of a.preds) { const v = (t === 'SS' ? es.get(p)! : ef.get(p)!) + lag; if (v > s) s = v; }
    const d = a.dur + (slip[a.code] ?? 0);
    es.set(a.code, s); ef.set(a.code, s + d);
  }
  const end = Math.max(...ef.values());
  const lf = new Map<string, number>();
  for (const a of [...acts].reverse()) {
    let f = end;
    for (const b of acts) for (const [p, t, lag] of b.preds) if (p === a.code) {
      const d = a.dur + (slip[a.code] ?? 0);
      const v = t === 'SS' ? lf.get(b.code)! - (b.dur + (slip[b.code] ?? 0)) - lag + d : lf.get(b.code)! - (b.dur + (slip[b.code] ?? 0)) - lag;
      if (v < f) f = v;
    }
    lf.set(a.code, f);
  }
  return acts.map((a) => {
    const s = es.get(a.code)!; const f = ef.get(a.code)!; const d = a.dur + (slip[a.code] ?? 0);
    const tf = lf.get(a.code)! - f;
    const status = d === 0 ? (s <= progressDays && progressDays > 0 ? 'TK_Complete' : 'TK_NotStart') : f <= progressDays ? 'TK_Complete' : s < progressDays ? 'TK_Active' : 'TK_NotStart';
    const done = status === 'TK_Complete' ? d : status === 'TK_Active' ? progressDays - s : 0;
    return { a, d, status, s: start + s * DAY + 8 * 3600000, f: start + f * DAY + 17 * 3600000, tf, rem: d - done, pct: d ? Math.round((done / d) * 100) : status === 'TK_Complete' ? 100 : 0 };
  });
}

/** version 1 = baseline-style update, version 2 = a later update with progress, a slip and a new activity. */
export function sampleXer(version: 1 | 2 = 1): string {
  const start = Date.UTC(2026, 0, 5);
  const acts = version === 1 ? BASE : [...BASE.slice(0, 19), { code: 'FIN-5015', name: 'Ceiling grid and boards', wbs: '6', dur: 12, preds: [['FIN-5010', 'SS', 8]] as [string, 'FS' | 'SS', number][], rsrc: 'Finishing crew' }, ...BASE.slice(19)];
  const progress = version === 1 ? 30 : 75;
  const slip: Record<string, number> = version === 2 ? { 'SUB-2030': 6, 'SUP-3020': 4 } : {};
  const rows = cpm(acts, start, progress, slip);
  const dataDate = iso(start + progress * DAY + 8 * 3600000);
  const L: string[] = [];
  const T = (name: string, fields: string[], recs: (string | number)[][]) => { L.push(`%T\t${name}`, `%F\t${fields.join('\t')}`); for (const r of recs) L.push(`%R\t${r.join('\t')}`); };
  L.push(`ERMHDR\t23.12\t${iso(start + progress * DAY).slice(0, 10)}\tProject\tDEMO\tDemo User\tdbxDatabaseNoName\tProject Management\tUSD`);
  T('CALENDAR', ['clndr_id', 'clndr_name', 'day_hr_cnt'], [['1', 'Standard 8h', '8']]);
  T('PROJECT', ['proj_id', 'proj_short_name', 'plan_start_date', 'last_recalc_date', 'scd_end_date', 'plan_end_date'],
    [['1', 'DEMO-TOWER', iso(start), dataDate, iso(Math.max(...rows.map((r) => r.f))), '']]);
  T('PROJWBS', ['wbs_id', 'proj_id', 'parent_wbs_id', 'wbs_short_name', 'wbs_name', 'seq_num', 'proj_node_flag'],
    WBS.map(([id, code, name, parent], i) => [id, '1', parent, code, name, i, id === '1' ? 'Y' : 'N']));
  const res = [...new Set(acts.map((a) => a.rsrc).filter(Boolean))] as string[];
  T('RSRC', ['rsrc_id', 'rsrc_name', 'rsrc_short_name'], res.map((r, i) => [String(i + 1), r, r.toUpperCase().slice(0, 8)]));
  const id = (code: string) => String(acts.findIndex((a) => a.code === code) + 100);
  T('TASK', ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'phys_complete_pct', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt',
    'total_float_hr_cnt', 'free_float_hr_cnt', 'act_start_date', 'act_end_date', 'early_start_date', 'early_end_date', 'target_start_date', 'target_end_date', 'cstr_type', 'cstr_date', 'driving_path_flag'],
  rows.map(({ a, d, status, s, f, tf, rem, pct }) => [id(a.code), '1', a.wbs, '1', a.code, a.name, a.ms === 'start' ? 'TT_Mile' : a.ms === 'finish' ? 'TT_FinMile' : 'TT_Task', status, pct,
    d * 8, rem * 8, status === 'TK_Complete' ? '' : tf * 8, status === 'TK_Complete' ? '' : Math.max(0, tf) * 8,
    status !== 'TK_NotStart' ? iso(s) : '', status === 'TK_Complete' ? iso(f) : '', status === 'TK_Complete' ? '' : iso(s), status === 'TK_Complete' ? '' : iso(f), iso(s), iso(f),
    a.cstr ?? '', '', tf <= 0 && status !== 'TK_Complete' ? 'Y' : 'N']));
  T('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'],
    acts.flatMap((a, i) => a.preds.map(([p, t, lag], j) => [`${i}${j}`, id(a.code), id(p), '1', '1', `PR_${t}`, lag * 8])));
  T('TASKRSRC', ['taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id'], acts.filter((a) => a.rsrc).map((a, i) => [String(i + 1), id(a.code), '1', String(res.indexOf(a.rsrc!) + 1)]));
  L.push('%E');
  return L.join('\r\n');
}
