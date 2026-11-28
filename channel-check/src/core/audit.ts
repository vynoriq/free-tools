import type { Channel, CheckId, Finding, Report, Severity } from './types';
import {
  checkDescriptionBoilerplate,
  checkDurationUniformity,
  checkEmptyDescriptions,
  checkReuseDisclaimers,
  checkTagRepetition,
  checkTitleTemplates,
  checkUploadBursts,
} from './checks';

export const ENGINE_VERSION = '0.1.0';

/** How much each check counts toward the 0–100 risk score. */
export const WEIGHTS: Record<CheckId, number> = {
  'title-templates': 22,
  'description-boilerplate': 22,
  'duration-uniformity': 16,
  'reuse-disclaimers': 14,
  'upload-bursts': 14,
  'tag-repetition': 7,
  'empty-descriptions': 5,
};

const FACTOR: Record<Severity, number> = { ok: 0, low: 0.33, medium: 0.66, high: 1 };
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, ok: 3 };

export function scoreFindings(findings: Finding[]): { riskScore: number; band: Report['band'] } {
  const used = findings.filter((f) => f.applicable);
  const totalW = used.reduce((s, f) => s + WEIGHTS[f.id], 0);
  if (totalW === 0) return { riskScore: 0, band: 'low' };
  const raw = used.reduce((s, f) => s + WEIGHTS[f.id] * FACTOR[f.severity], 0) / totalW;
  const riskScore = Math.round(raw * 100);
  const highs = used.filter((f) => f.severity === 'high').length;
  let band: Report['band'] = riskScore >= 55 ? 'high' : riskScore >= 28 ? 'medium' : 'low';
  // Two or more independent strong signals together are a high risk even if others are clean.
  if (highs >= 2 && band !== 'high') band = 'high';
  // With fewer than 3 checks able to run (e.g. a pasted list of titles), one signal alone is not enough to call it high.
  if (used.length < 3 && band === 'high') band = 'medium';
  return { riskScore, band };
}

export function audit(channel: Channel, now: Date = new Date()): Report {
  const v = channel.videos.filter((x) => x.title?.trim());
  const descriptionsKnown = v.some((x) => x.description !== undefined);
  const findings = [
    checkTitleTemplates(v),
    checkDescriptionBoilerplate(v),
    checkDurationUniformity(v),
    checkReuseDisclaimers(v),
    checkUploadBursts(v),
    checkTagRepetition(v),
    checkEmptyDescriptions(v, descriptionsKnown),
  ].sort((a, b) => Number(b.applicable) - Number(a.applicable) || ORDER[a.severity] - ORDER[b.severity] || WEIGHTS[b.id] - WEIGHTS[a.id]);
  const { riskScore, band } = scoreFindings(findings);
  return {
    channel: { name: channel.name, handle: channel.handle, source: channel.source },
    videoCount: v.length,
    riskScore,
    band,
    findings,
    generatedAt: now.toISOString(),
    engineVersion: ENGINE_VERSION,
  };
}
