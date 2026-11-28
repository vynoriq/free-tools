import { describe, expect, it } from 'vitest';
import { calDays, critical, decode, fmt, parseXer, wbsPath } from '../src/tools/xer-viewer/xer';
import { health } from '../src/tools/xer-viewer/health';
import { compare } from '../src/tools/xer-viewer/compare';
import { sampleXer } from '../src/tools/xer-viewer/sample';

const MINI = ['ERMHDR\t20.12\t2026-01-01\tProject\tadmin', '%T\tCALENDAR', '%F\tclndr_id\tday_hr_cnt', '%R\t1\t10',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tlast_recalc_date', '%R\t7\tP1\t2026-01-10 08:00',
  '%T\tPROJWBS', '%F\twbs_id\tproj_id\tparent_wbs_id\twbs_short_name\twbs_name\tproj_node_flag', '%R\t1\t7\t\tP1\tMy project\tY', '%R\t2\t7\t1\tA\tArea A\tN',
  '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttotal_float_hr_cnt\tearly_start_date\tearly_end_date\tcstr_type',
  '%R\t11\t7\t2\t1\tA100\tDig — café\tTT_Task\tTK_NotStart\t50\t50\t-20\t2026-01-12 08:00\t2026-01-16 17:00\tCS_MSO',
  '%R\t12\t7\t2\t1\tA200\tPour\tTT_Task\tTK_NotStart\t30\t30\t0\t2026-01-19 08:00\t2026-01-21 17:00\t',
  '%T\tTASKPRED', '%F\ttask_id\tpred_task_id\tproj_id\tpred_type\tlag_hr_cnt', '%R\t12\t11\t7\tPR_FS\t-10', '%E'].join('\r\n');

describe('XER parser', () => {
  it('reads projects, WBS, activities, durations in days and relationships', () => {
    const x = parseXer(MINI);
    expect(x.projects).toHaveLength(1);
    const p = x.projects[0]!;
    expect(p.name).toBe('My project');
    expect(p.acts.map((a) => a.code)).toEqual(['A100', 'A200']);
    const a = p.acts[0]!;
    expect(a.odDays).toBe(5); // 50 h / 10 h per day
    expect(a.tfDays).toBe(-2);
    expect(a.name).toBe('Dig — café');
    expect(critical(a)).toBe(true);
    expect(p.rels[0]).toMatchObject({ type: 'FS', lagDays: -1 });
    expect(wbsPath(p, '2')).toBe('A');
  });
  it('rejects files that are not XER', () => { expect(() => parseXer('hello')).toThrow(/not a Primavera/); });
  it('decodes Windows-1252 when the file is not UTF-8', () => { expect(decode(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café'); });
  it('formats dates the P6 way', () => { expect(fmt('2026-03-05 08:00')).toBe('05-Mar-26'); expect(calDays('2026-03-01', '2026-03-11')).toBe(10); });
});

describe('health check', () => {
  it('flags leads, hard constraints and negative float', () => {
    const p = parseXer(MINI).projects[0]!;
    const c = Object.fromEntries(health(p).map((k) => [k.id, k]));
    expect(c.leads!.pass).toBe(false);
    expect(c.hard!.acts).toEqual(['11']);
    expect(c.neg!.pass).toBe(false);
  });
});

describe('sample schedule', () => {
  it('is a valid XER with consistent logic and a critical path', () => {
    const p = parseXer(sampleXer(1)).projects[0]!;
    expect(p.acts.length).toBe(24);
    expect(p.rels.length).toBeGreaterThan(20);
    expect(p.acts.some(critical)).toBe(true);
    expect(p.acts.every((a) => (a.tfDays ?? 0) >= 0)).toBe(true);
    const h = Object.fromEntries(health(p).map((k) => [k.id, k]));
    expect(h.logic!.pass).toBe(true);
  });
  it('compares two updates: new activity, slips and a later finish', () => {
    const a = parseXer(sampleXer(1)).projects[0]!;
    const b = parseXer(sampleXer(2)).projects[0]!;
    const r = compare(a, b);
    expect(r.added).toBe(1);
    expect(r.diffs.find((d) => d.code === 'FIN-5015')?.kind).toBe('added');
    expect(r.finishShift).toBeGreaterThan(0);
    expect(r.diffs.some((d) => d.code === 'SUB-2030' && d.notes.some((n) => n.startsWith('Duration')))).toBe(true);
  });
});
