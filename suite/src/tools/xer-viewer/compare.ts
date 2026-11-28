/* Compare two versions of the same schedule (e.g. last month's update and this month's). Activities match by Activity ID. */
import { type Act, type Project, calDays, day } from './xer';

export type Kind = 'added' | 'deleted' | 'changed';
export interface Diff { kind: Kind; code: string; name: string; a?: Act; b?: Act; notes: string[]; startShift: number; finishShift: number }
export interface CompareResult {
  finishShift: number; dataDateA: string; dataDateB: string; finishA: string; finishB: string;
  added: number; deleted: number; changed: number; logicAdded: number; logicRemoved: number; diffs: Diff[];
}

const relKey = (p: Project, r: { pred: string; succ: string; type: string; lagDays: number }) =>
  `${p.byId.get(r.pred)?.code ?? r.pred}>${p.byId.get(r.succ)?.code ?? r.succ}:${r.type}:${r.lagDays}`;

export function compare(a: Project, b: Project): CompareResult {
  const A = new Map(a.acts.map((x) => [x.code, x]));
  const B = new Map(b.acts.map((x) => [x.code, x]));
  const diffs: Diff[] = [];
  for (const [code, y] of B) {
    const x = A.get(code);
    if (!x) { diffs.push({ kind: 'added', code, name: y.name, b: y, notes: ['New activity'], startShift: 0, finishShift: 0 }); continue; }
    const notes: string[] = [];
    const ss = x.start && y.start ? calDays(day(x.start), day(y.start)) : 0;
    const fs = x.finish && y.finish ? calDays(day(x.finish), day(y.finish)) : 0;
    if (x.name !== y.name) notes.push('Name changed');
    if (x.odDays !== y.odDays) notes.push(`Duration ${x.odDays} → ${y.odDays} d`);
    if (ss) notes.push(`Start ${ss > 0 ? '+' : ''}${ss} d`);
    if (fs) notes.push(`Finish ${fs > 0 ? '+' : ''}${fs} d`);
    if ((x.tfDays ?? null) !== (y.tfDays ?? null) && y.tfDays !== null && x.tfDays !== null) notes.push(`Float ${x.tfDays} → ${y.tfDays} d`);
    if (x.status !== y.status) notes.push(`Status ${x.status.replace('-', ' ')} → ${y.status.replace('-', ' ')}`);
    if (x.cstr !== y.cstr) notes.push('Constraint changed');
    if (x.wbs !== y.wbs && a.wbs.find((w) => w.id === x.wbs)?.code !== b.wbs.find((w) => w.id === y.wbs)?.code) notes.push('Moved to another WBS');
    if (notes.length) diffs.push({ kind: 'changed', code, name: y.name, a: x, b: y, notes, startShift: ss, finishShift: fs });
  }
  for (const [code, x] of A) if (!B.has(code)) diffs.push({ kind: 'deleted', code, name: x.name, a: x, notes: ['Deleted'], startShift: 0, finishShift: 0 });

  const ra = new Set(a.rels.map((r) => relKey(a, r)));
  const rb = new Set(b.rels.map((r) => relKey(b, r)));
  let logicAdded = 0; let logicRemoved = 0;
  for (const k of rb) if (!ra.has(k)) logicAdded++;
  for (const k of ra) if (!rb.has(k)) logicRemoved++;

  const order: Record<Kind, number> = { added: 1, deleted: 2, changed: 0 };
  diffs.sort((p, q) => order[p.kind] - order[q.kind] || Math.abs(q.finishShift) - Math.abs(p.finishShift) || p.code.localeCompare(q.code));
  return {
    finishShift: a.finish && b.finish ? calDays(day(a.finish), day(b.finish)) : 0,
    dataDateA: a.dataDate, dataDateB: b.dataDate, finishA: a.finish, finishB: b.finish,
    added: diffs.filter((d) => d.kind === 'added').length, deleted: diffs.filter((d) => d.kind === 'deleted').length,
    changed: diffs.filter((d) => d.kind === 'changed').length, logicAdded, logicRemoved, diffs,
  };
}
