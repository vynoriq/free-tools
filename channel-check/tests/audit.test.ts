import { audit, scoreFindings } from '../src/core/audit';
import { checkDurationUniformity, checkTitleTemplates, checkUploadBursts } from '../src/core/checks';
import { formatDuration, parseDuration, skeleton } from '../src/core/text';
import { demoHealthy, demoRepetitive } from '../src/data/demo';

describe('text helpers', () => {
  it('parses durations in every format we accept', () => {
    expect(parseDuration('10:01')).toBe(601);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('PT10M1S')).toBe(601);
    expect(parseDuration('PT1H')).toBe(3600);
    expect(parseDuration('601')).toBe(601);
    expect(parseDuration('')).toBeUndefined();
    expect(parseDuration('abc')).toBeUndefined();
    expect(formatDuration(3723)).toBe('1:02:03');
  });
  it('masks numbers in title skeletons', () => {
    expect(skeleton('Episode 12 | Part 3')).toBe(skeleton('Episode 13 | Part 4'));
  });
});

describe('demo channels', () => {
  const bad = audit(demoRepetitive, new Date('2026-11-27T00:00:00Z'));
  const good = audit(demoHealthy, new Date('2026-11-27T00:00:00Z'));

  it('rates the repetitive channel as high risk', () => {
    expect(bad.band).toBe('high');
    expect(bad.riskScore).toBeGreaterThanOrEqual(55);
    const sev = Object.fromEntries(bad.findings.map((f) => [f.id, f.severity]));
    expect(['medium', 'high']).toContain(sev['title-templates']);
    expect(sev['description-boilerplate']).toBe('high');
    expect(sev['duration-uniformity']).toBe('high');
    expect(sev['reuse-disclaimers']).toBe('high');
    expect(sev['upload-bursts']).toBe('high');
  });

  it('rates the original channel as low risk with no high findings', () => {
    expect(good.band).toBe('low');
    expect(good.riskScore).toBeLessThan(28);
    expect(good.findings.filter((f) => f.severity === 'high')).toHaveLength(0);
  });

  it('puts the worst findings first', () => {
    expect(bad.findings.at(0)!.severity).toBe('high');
  });
});

describe('edge cases', () => {
  it('marks checks not applicable when data is missing', () => {
    const r = audit({ name: 'x', source: 'manual', videos: [{ id: '1', title: 'a b' }, { id: '2', title: 'c d' }] });
    expect(r.findings.every((f) => !f.applicable)).toBe(true);
    expect(r.riskScore).toBe(0);
  });

  it('does not flag varied durations', () => {
    const vids = [100, 400, 900, 1500, 2400, 60].map((d, i) => ({ id: String(i), title: `t${i}`, durationSec: d }));
    expect(checkDurationUniformity(vids).severity).toBe('ok');
  });

  it('spots one burst day', () => {
    const vids = Array.from({ length: 10 }, (_, i) => ({
      id: String(i),
      title: `t${i}`,
      publishedAt: i < 6 ? '2026-05-01T10:00:00Z' : `2026-05-${10 + i}T10:00:00Z`,
    }));
    const f = checkUploadBursts(vids);
    expect(f.metrics.maxPerDay).toBe(6);
    expect(f.severity).toBe('high');
  });

  it('groups near-identical titles even with numbers changed', () => {
    const vids = Array.from({ length: 6 }, (_, i) => ({ id: String(i), title: `Daily Motivation Quote ${i + 1} | Success Mindset` }));
    expect(checkTitleTemplates(vids).severity).toBe('high');
  });

  it('two strong signals make the band high', () => {
    const f = (id: Parameters<typeof scoreFindings>[0][number]['id'], severity: 'high' | 'ok') => ({
      id, severity, share: 1, metrics: {}, evidence: [], applicable: true,
    });
    const r = scoreFindings([f('upload-bursts', 'high'), f('reuse-disclaimers', 'high'), f('title-templates', 'ok'), f('description-boilerplate', 'ok'), f('duration-uniformity', 'ok')]);
    expect(r.band).toBe('high');
  });

  it('one signal from a titles-only list is capped at medium', () => {
    const vids = Array.from({ length: 6 }, (_, i) => ({ id: String(i), title: `Daily Motivation Quote ${i + 1} | Success Mindset` }));
    const r = audit({ name: 'list', source: 'manual', videos: vids });
    expect(r.band).toBe('medium');
  });
});
