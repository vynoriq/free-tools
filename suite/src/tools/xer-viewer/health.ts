/* Schedule health check in the style of the DCMA 14-point assessment (the checks that need only one XER file).
 * Thresholds are the commonly used DCMA ones. This is guidance, not a contract requirement. */
import { type Act, type Project, isMilestone, toMs } from './xer';

export interface Check { id: string; name: string; what: string; limit: string; value: string; pass: boolean | null; acts: string[] }

const HARD = new Set(['CS_MSO', 'CS_MEO', 'CS_MANDSTART', 'CS_MANDFIN']);
export const CSTR: Record<string, string> = {
  CS_MSO: 'Start On', CS_MEO: 'Finish On', CS_MANDSTART: 'Mandatory Start', CS_MANDFIN: 'Mandatory Finish',
  CS_MSOA: 'Start On or After', CS_MSOB: 'Start On or Before', CS_MEOA: 'Finish On or After', CS_MEOB: 'Finish On or Before', CS_ALAP: 'As Late As Possible',
};
const pctTxt = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '0%');

export function health(p: Project): Check[] {
  const open = p.acts.filter((a) => a.status !== 'complete' && a.type !== 'loe' && a.type !== 'wbs');
  const openIds = new Set(open.map((a) => a.id));
  const rels = p.rels.filter((r) => openIds.has(r.succ) || openIds.has(r.pred));
  const n = open.length;

  // 1 Missing logic: no predecessor or no successor (one start and one finish milestone are allowed)
  const noPred = open.filter((a) => !(p.preds.get(a.id) ?? []).length);
  const noSucc = open.filter((a) => !(p.succs.get(a.id) ?? []).length);
  const firstStart = noPred.filter((a) => a.type === 'start-ms').slice(0, 1).map((a) => a.id);
  const lastFinish = noSucc.filter((a) => a.type === 'finish-ms').slice(-1).map((a) => a.id);
  const missing = [...new Set([...noPred.filter((a) => !firstStart.includes(a.id)), ...noSucc.filter((a) => !lastFinish.includes(a.id))].map((a) => a.id))];

  const leads = rels.filter((r) => r.lagDays < 0);
  const lags = rels.filter((r) => r.lagDays > 0);
  const fs = rels.filter((r) => r.type === 'FS');
  const sf = rels.filter((r) => r.type === 'SF');
  const hard = open.filter((a) => HARD.has(a.cstr));
  const highFloat = open.filter((a) => (a.tfDays ?? 0) > 44);
  const negFloat = open.filter((a) => (a.tfDays ?? 0) < 0);
  const highDur = open.filter((a) => !isMilestone(a) && a.odDays > 44);
  const dd = p.dataDate ? toMs(p.dataDate) : 0;
  const invalid = p.acts.filter((a) => dd && ((a.actStart && toMs(a.actStart) > dd) || (a.actFinish && toMs(a.actFinish) > dd)
    || (a.status === 'not-started' && a.start && toMs(a.start) < dd - 60000)));
  const hasRsrc = p.acts.some((a) => a.rsrc.length);
  const noRsrc = hasRsrc ? open.filter((a) => !isMilestone(a) && !a.rsrc.length) : [];

  const ids = (l: (Act | { succ: string })[]) => [...new Set(l.map((x) => ('id' in x ? x.id : x.succ)))];
  const rate = (k: number, d: number, max: number) => (d ? k / d <= max : true);
  return [
    { id: 'logic', name: 'Missing logic', what: 'Open activities without a predecessor or a successor', limit: '≤ 5%', value: `${missing.length} (${pctTxt(missing.length, n)})`, pass: rate(missing.length, n, 0.05), acts: missing },
    { id: 'leads', name: 'Leads', what: 'Relationships with a negative lag', limit: '0', value: String(leads.length), pass: leads.length === 0, acts: ids(leads) },
    { id: 'lags', name: 'Lags', what: 'Relationships with a positive lag', limit: '≤ 5%', value: `${lags.length} (${pctTxt(lags.length, rels.length)})`, pass: rate(lags.length, rels.length, 0.05), acts: ids(lags) },
    { id: 'fs', name: 'Relationship types', what: 'Finish-to-Start share of all relationships', limit: '≥ 90% FS', value: pctTxt(fs.length, rels.length), pass: rels.length ? fs.length / rels.length >= 0.9 : true, acts: ids(rels.filter((r) => r.type !== 'FS')) },
    { id: 'sf', name: 'Start-to-Finish links', what: 'SF relationships (rarely correct)', limit: '0', value: String(sf.length), pass: sf.length === 0, acts: ids(sf) },
    { id: 'hard', name: 'Hard constraints', what: 'Must start / must finish / mandatory constraints', limit: '≤ 5%', value: `${hard.length} (${pctTxt(hard.length, n)})`, pass: rate(hard.length, n, 0.05), acts: ids(hard) },
    { id: 'float', name: 'High float', what: 'Total float above 44 working days', limit: '≤ 5%', value: `${highFloat.length} (${pctTxt(highFloat.length, n)})`, pass: rate(highFloat.length, n, 0.05), acts: ids(highFloat) },
    { id: 'neg', name: 'Negative float', what: 'Activities behind the dates they must meet', limit: '0', value: String(negFloat.length), pass: negFloat.length === 0, acts: ids(negFloat) },
    { id: 'dur', name: 'High duration', what: 'Original duration above 44 working days', limit: '≤ 5%', value: `${highDur.length} (${pctTxt(highDur.length, n)})`, pass: rate(highDur.length, n, 0.05), acts: ids(highDur) },
    { id: 'dates', name: 'Invalid dates', what: 'Actuals after the data date, or forecasts before it', limit: '0', value: dd ? String(invalid.length) : 'no data date', pass: dd ? invalid.length === 0 : null, acts: ids(invalid) },
    { id: 'rsrc', name: 'Resources', what: 'Open activities with no resource assigned', limit: 'info', value: hasRsrc ? `${noRsrc.length} (${pctTxt(noRsrc.length, n)})` : 'not resource loaded', pass: null, acts: ids(noRsrc) },
  ];
}
