/* Primavera P6 .xer reader (our own code, MIT). An XER file is plain text, tab separated:
 *   ERMHDR ...            header line
 *   %T  TABLE_NAME        a table starts
 *   %F  field  field ...  its column names
 *   %R  value  value ...  one row
 *   %E                    end of file
 * Durations and floats are stored in HOURS; dates as "yyyy-mm-dd hh:mm". */

export type Row = Record<string, string>;
export type Tables = Record<string, Row[]>;

export interface Rel { pred: string; succ: string; type: 'FS' | 'SS' | 'FF' | 'SF'; lagDays: number }
export interface Act {
  id: string;            // task_id (internal)
  code: string;          // Activity ID shown in P6
  name: string;
  wbs: string;           // wbs_id
  type: 'task' | 'start-ms' | 'finish-ms' | 'loe' | 'wbs' | 'rsrc';
  status: 'not-started' | 'in-progress' | 'complete';
  start: string;         // yyyy-mm-dd hh:mm (actual if started, else early/planned)
  finish: string;
  actStart: string; actFinish: string;
  odDays: number;        // original (planned) duration
  rdDays: number;        // remaining duration
  tfDays: number | null; // total float (null when P6 left it empty, e.g. complete)
  ffDays: number | null;
  pct: number;           // physical % complete
  cstr: string;          // constraint type code (CS_...)
  cstrDate: string;
  longest: boolean;      // P6 "driving path" flag
  hpd: number;           // hours per day of its calendar
  rsrc: string[];        // resource names
}
export interface Wbs { id: string; parent: string; code: string; name: string; seq: number; isProject: boolean }
export interface Project {
  id: string; code: string; name: string;
  dataDate: string; start: string; finish: string; mustFinish: string;
  acts: Act[]; wbs: Wbs[]; rels: Rel[];
  byId: Map<string, Act>; preds: Map<string, Rel[]>; succs: Map<string, Rel[]>;
}
export interface XerFile { version: string; exportedBy: string; date: string; projects: Project[]; tables: string[] }

/** Most XER files are Windows-1252; newer ones can be UTF-8. Pick the one that decodes cleanly. */
export function decode(buf: ArrayBuffer | Uint8Array): string {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { return new TextDecoder('windows-1252').decode(u8); }
}

export function parseTables(text: string): { header: string[]; tables: Tables } {
  const tables: Tables = {};
  let header: string[] = [];
  let name = ''; let fields: string[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    if (!raw) continue;
    const parts = raw.split('\t');
    const tag = parts[0];
    if (tag === 'ERMHDR') header = parts.slice(1);
    else if (tag === '%T') { name = (parts[1] ?? '').trim(); fields = []; tables[name] ??= []; }
    else if (tag === '%F') fields = parts.slice(1).map((f) => f.trim());
    else if (tag === '%R' && name) {
      const r: Row = {};
      for (let i = 0; i < fields.length; i++) r[fields[i]!] = parts[i + 1] ?? '';
      tables[name]!.push(r);
    } else if (tag === '%E') break;
  }
  return { header, tables };
}

const num = (s: string | undefined) => { const n = Number(s); return s === undefined || s === '' || !Number.isFinite(n) ? null : n; };
const TYPE: Record<string, Act['type']> = { TT_Task: 'task', TT_Mile: 'start-ms', TT_FinMile: 'finish-ms', TT_LOE: 'loe', TT_WBS: 'wbs', TT_Rsrc: 'rsrc' };
const STATUS: Record<string, Act['status']> = { TK_NotStart: 'not-started', TK_Active: 'in-progress', TK_Complete: 'complete' };
const PRED: Record<string, Rel['type']> = { PR_FS: 'FS', PR_SS: 'SS', PR_FF: 'FF', PR_SF: 'SF' };
const round = (n: number) => Math.round(n * 10) / 10;

export function parseXer(text: string): XerFile {
  if (!/^ERMHDR/.test(text.replace(/^﻿/, ''))) throw new Error('This is not a Primavera P6 .xer file (it should start with ERMHDR).');
  const { header, tables } = parseTables(text.replace(/^﻿/, ''));
  const T = (n: string) => tables[n] ?? [];
  if (!T('TASK').length) throw new Error('No activities were found in this file (TASK table is empty).');

  const hpdByCal = new Map<string, number>();
  for (const c of T('CALENDAR')) { const d = num(c.day_hr_cnt); hpdByCal.set(c.clndr_id ?? '', d && d > 0 ? d : 8); }
  const rsrcName = new Map(T('RSRC').map((r) => [r.rsrc_id ?? '', r.rsrc_name || r.rsrc_short_name || '']));
  const rsrcByTask = new Map<string, string[]>();
  for (const tr of T('TASKRSRC')) { const n = rsrcName.get(tr.rsrc_id ?? ''); if (!n) continue; const a = rsrcByTask.get(tr.task_id ?? '') ?? []; if (!a.includes(n)) a.push(n); rsrcByTask.set(tr.task_id ?? '', a); }

  const projects: Project[] = T('PROJECT').map((p) => ({
    id: p.proj_id ?? '', code: p.proj_short_name ?? '', name: '',
    dataDate: p.last_recalc_date || p.next_data_date || '', start: p.plan_start_date || '', finish: p.scd_end_date || '', mustFinish: p.plan_end_date || '',
    acts: [], wbs: [], rels: [], byId: new Map(), preds: new Map(), succs: new Map(),
  }));
  const pById = new Map(projects.map((p) => [p.id, p]));

  for (const w of T('PROJWBS')) {
    const p = pById.get(w.proj_id ?? ''); if (!p) continue;
    const isProject = w.proj_node_flag === 'Y';
    if (isProject && !p.name) p.name = w.wbs_name ?? '';
    p.wbs.push({ id: w.wbs_id ?? '', parent: w.parent_wbs_id ?? '', code: w.wbs_short_name ?? '', name: w.wbs_name ?? '', seq: num(w.seq_num) ?? 0, isProject });
  }

  for (const t of T('TASK')) {
    const p = pById.get(t.proj_id ?? ''); if (!p) continue;
    const hpd = hpdByCal.get(t.clndr_id ?? '') ?? 8;
    const d = (s: string | undefined) => { const n = num(s); return n === null ? null : round(n / hpd); };
    const status = STATUS[t.status_code ?? ''] ?? 'not-started';
    const actStart = t.act_start_date ?? ''; const actFinish = t.act_end_date ?? '';
    const start = actStart || t.early_start_date || t.restart_date || t.target_start_date || '';
    const finish = actFinish || t.early_end_date || t.reend_date || t.target_end_date || '';
    const a: Act = {
      id: t.task_id ?? '', code: t.task_code ?? '', name: t.task_name ?? '', wbs: t.wbs_id ?? '',
      type: TYPE[t.task_type ?? ''] ?? 'task', status, start, finish, actStart, actFinish,
      odDays: d(t.target_drtn_hr_cnt) ?? 0, rdDays: d(t.remain_drtn_hr_cnt) ?? 0,
      tfDays: status === 'complete' ? null : d(t.total_float_hr_cnt), ffDays: status === 'complete' ? null : d(t.free_float_hr_cnt),
      pct: num(t.phys_complete_pct) ?? (status === 'complete' ? 100 : 0),
      cstr: t.cstr_type ?? '', cstrDate: t.cstr_date ?? '', longest: t.driving_path_flag === 'Y', hpd,
      rsrc: rsrcByTask.get(t.task_id ?? '') ?? [],
    };
    p.acts.push(a); p.byId.set(a.id, a);
  }

  for (const r of T('TASKPRED')) {
    const p = pById.get(r.proj_id ?? '') ?? projects.find((x) => x.byId.has(r.task_id ?? ''));
    if (!p) continue;
    const succ = p.byId.get(r.task_id ?? ''); const pred = p.byId.get(r.pred_task_id ?? '');
    if (!succ) continue;
    const hpd = succ.hpd || 8;
    const rel: Rel = { pred: r.pred_task_id ?? '', succ: r.task_id ?? '', type: PRED[r.pred_type ?? ''] ?? 'FS', lagDays: round((num(r.lag_hr_cnt) ?? 0) / hpd) };
    p.rels.push(rel);
    (p.preds.get(rel.succ) ?? p.preds.set(rel.succ, []).get(rel.succ)!).push(rel);
    if (pred) (p.succs.get(rel.pred) ?? p.succs.set(rel.pred, []).get(rel.pred)!).push(rel);
  }

  for (const p of projects) {
    if (!p.name) p.name = p.code;
    if (!p.finish) p.finish = p.acts.reduce((m, a) => (a.finish > m ? a.finish : m), '');
    if (!p.start) p.start = p.acts.reduce((m, a) => (a.start && (!m || a.start < m) ? a.start : m), '');
  }
  return { version: header[0] ?? '', exportedBy: header[3] ?? '', date: header[1] ?? '', projects: projects.filter((p) => p.acts.length), tables: Object.keys(tables) };
}

/* ---------- date helpers (strings stay "yyyy-mm-dd hh:mm") ---------- */
export const day = (s: string) => s.slice(0, 10);
export function toMs(s: string): number { const [d, t] = s.split(' '); const [y, m, dd] = (d ?? '').split('-').map(Number); const [hh, mm] = (t ?? '0:0').split(':').map(Number); return Date.UTC(y ?? 1970, (m ?? 1) - 1, dd ?? 1, hh ?? 0, mm ?? 0); }
export function calDays(a: string, b: string): number { return Math.round((toMs(b) - toMs(a)) / 86400000); }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "05-Mar-26" like P6. */
export function fmt(s: string): string { if (!s) return ''; const [y, m, d] = day(s).split('-'); return `${d}-${MON[Number(m) - 1] ?? '?'}-${(y ?? '').slice(2)}`; }

export const isMilestone = (a: Act) => a.type === 'start-ms' || a.type === 'finish-ms';
/** Ordinary work for checks: not LOE / WBS summary / milestone-free filters handled by callers. */
export const isWork = (a: Act) => a.type === 'task' || a.type === 'rsrc' || isMilestone(a);
export const critical = (a: Act) => a.status !== 'complete' && a.tfDays !== null && a.tfDays <= 0;

/** WBS path like "PRJ.CIV.FND". */
export function wbsPath(p: Project, wbsId: string): string {
  const byId = new Map(p.wbs.map((w) => [w.id, w]));
  const parts: string[] = []; let w = byId.get(wbsId); let guard = 0;
  while (w && !w.isProject && guard++ < 50) { parts.unshift(w.code); w = byId.get(w.parent); }
  return parts.join('.');
}
