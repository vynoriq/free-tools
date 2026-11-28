import type { Evidence, Finding, Severity, Video } from './types';
import { contentWords, jaccard, median, normalize, sentences, skeleton, words } from './text';

/*
 * Every check is a plain function: videos in, Finding out. No network, no AI, fully explainable.
 * Thresholds are heuristics chosen to flag patterns that YouTube's public "reused content" and
 * "inauthentic (mass-produced / repetitive) content" guidance describes. They are NOT YouTube's
 * internal rules and can never guarantee a monetization decision.
 */

const MAX_EVIDENCE = 6;

function sev(share: number, high: number, medium: number, low: number): Severity {
  if (share >= high) return 'high';
  if (share >= medium) return 'medium';
  if (share >= low) return 'low';
  return 'ok';
}

function notApplicable(id: Finding['id']): Finding {
  return { id, severity: 'ok', share: 0, metrics: {}, evidence: [], applicable: false };
}

/* ---------- 1. Title templates ---------- */

/** Groups titles that are near-identical after numbers are masked (union-find on Jaccard ≥ 0.5). */
export function checkTitleTemplates(videos: Video[]): Finding {
  const n = videos.length;
  if (n < 3) return notApplicable('title-templates');
  const sets = videos.map((v) => contentWords(v.title));
  const parent = videos.map((_, i) => i);
  const find = (i: number): number => {
    while (parent.at(i)! !== i) i = parent.at(i)!;
    return i;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const sim = skeleton(videos.at(i)!.title) === skeleton(videos.at(j)!.title) ? 1 : jaccard(sets.at(i)!, sets.at(j)!);
      if (sim >= 0.5) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, number[]>();
  videos.forEach((_, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  });
  const clusters = [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
  const inClusters = clusters.reduce((s, g) => s + g.length, 0);

  // Shared title segments: "... | Free Fire", "Clash Squad Rank ..." split on | - : •
  const segCount = new Map<string, Set<number>>();
  videos.forEach((v, i) => {
    for (const seg of v.title.split(/\s*[|•:\-–—]\s*/)) {
      const k = normalize(seg);
      if (k.split(' ').length < 2) continue;
      segCount.set(k, (segCount.get(k) ?? new Set()).add(i));
    }
  });
  const sharedSegs = [...segCount.entries()]
    .filter(([, s]) => s.size >= Math.max(3, Math.ceil(n * 0.25)))
    .sort((a, b) => b[1].size - a[1].size);

  const share = inClusters / n;
  const evidence: Evidence[] = clusters.slice(0, MAX_EVIDENCE).map((g) => ({
    videoIds: g.map((i) => videos.at(i)!.id),
    detail: videos.at(g.at(0)!)!.title,
  }));
  for (const [seg, s] of sharedSegs.slice(0, 2)) {
    evidence.push({ videoIds: [...s].map((i) => videos.at(i)!.id), detail: `“${seg}”` });
  }
  const segShare = sharedSegs.length ? sharedSegs.at(0)![1].size / n : 0;

  // Same 3-word opening on many titles ("Clash Squad Rank …"). Two words would just be a game or show name.
  const openings = new Map<string, string[]>();
  for (const v of videos) {
    const w = words(skeleton(v.title));
    if (w.length < 4) continue;
    const k = w.slice(0, 3).join(' ');
    openings.set(k, [...(openings.get(k) ?? []), v.id]);
  }
  const topOpening = [...openings.entries()].sort((a, b) => b[1].length - a[1].length).at(0);
  const openShare = topOpening && topOpening[1].length >= 3 ? topOpening[1].length / n : 0;
  if (openShare >= 0.25 && topOpening) evidence.push({ videoIds: topOpening[1], detail: `${topOpening[0]} …` });

  const effective = Math.max(share, segShare * 0.8, openShare * 0.85);
  return {
    id: 'title-templates',
    severity: sev(effective, 0.6, 0.35, 0.15),
    share: effective,
    metrics: {
      similarTitles: inClusters,
      groups: clusters.length,
      total: n,
      sharedSegment: sharedSegs.at(0)?.[0] ?? '',
      opening: openShare >= 0.25 ? topOpening![0] : '',
      openingCount: openShare >= 0.25 ? topOpening![1].length : 0,
    },
    evidence,
    applicable: true,
  };
}

/* ---------- 2. Description boilerplate ---------- */

export function checkDescriptionBoilerplate(videos: Video[]): Finding {
  const withDesc = videos.filter((v) => (v.description ?? '').trim().length >= 15);
  const n = withDesc.length;
  if (n < 3) return notApplicable('description-boilerplate');

  // Exact repeated sentences (normalized, ≥ 5 words).
  const seen = new Map<string, Set<string>>();
  // Template labels: "Note:", "Disclaimer:", "Follow me:" at the start of a sentence.
  const labels = new Map<string, Set<string>>();
  for (const v of withDesc) {
    for (const s of sentences(v.description!)) {
      const k = normalize(s);
      if (k.split(' ').length >= 5) seen.set(k, (seen.get(k) ?? new Set()).add(v.id));
      const lab = /^([\p{L}][\p{L} ]{1,24}):/u.exec(s.trim());
      if (lab) {
        const key = normalize(lab[1]!);
        labels.set(key, (labels.get(key) ?? new Set()).add(v.id));
      }
    }
  }
  const minRepeat = Math.max(3, Math.ceil(n * 0.3));
  const boiler = [...seen.entries()].filter(([, s]) => s.size >= minRepeat).sort((a, b) => b[1].size - a[1].size);
  const boilerSet = new Set(boiler.map(([k]) => k));
  const templ = [...labels.entries()].filter(([, s]) => s.size >= Math.ceil(n * 0.5)).sort((a, b) => b[1].size - a[1].size);

  let heavy = 0;
  const uniqueCounts: number[] = [];
  for (const v of withDesc) {
    let total = 0;
    let rep = 0;
    for (const s of sentences(v.description!)) {
      const wc = words(s).length;
      total += wc;
      if (boilerSet.has(normalize(s))) rep += wc;
    }
    uniqueCounts.push(total - rep);
    if (total > 0 && rep / total >= 0.4) heavy++;
  }
  const medUnique = median(uniqueCounts);
  const boilerShare = heavy / n;
  const templShare = templ.length ? templ.at(0)![1].size / n : 0;
  // A labelled template only counts strongly when the unique part is short.
  const effective = Math.max(boilerShare, medUnique < 45 ? templShare : templShare * 0.5);

  const evidence: Evidence[] = [
    ...boiler.slice(0, 3).map(([k, s]) => ({ videoIds: [...s], detail: `“${k.slice(0, 140)}”` })),
    ...templ.slice(0, 3).map(([k, s]) => ({ videoIds: [...s], detail: `${k}:` })),
  ];
  return {
    id: 'description-boilerplate',
    severity: sev(effective, 0.6, 0.3, 0.15),
    share: effective,
    metrics: {
      repeatedSentences: boiler.length,
      templateLabels: templ.map(([k]) => k).join(', '),
      medianUniqueWords: Math.round(medUnique),
      total: n,
    },
    evidence,
    applicable: true,
  };
}

/* ---------- 3. "Fair use / copyright disclaimer" phrases ---------- */

const REUSE_PATTERNS: RegExp[] = [
  /section\s*107/i,
  /fair\s*use/i,
  /copyright\s+disclaimer/i,
  /no\s+copyright\s+infringement\s+intended/i,
  /all\s+rights?\s+(?:go|belong|reserved)\s+to\s+(?:the\s+)?(?:respective|original)/i,
  /i\s+do\s+not\s+own/i,
  /credits?\s+to\s+(?:the\s+)?(?:original|respective)/i,
];

export function checkReuseDisclaimers(videos: Video[]): Finding {
  const withDesc = videos.filter((v) => (v.description ?? '').trim().length > 0);
  if (withDesc.length < 2) return notApplicable('reuse-disclaimers');
  const hits = withDesc.filter((v) => REUSE_PATTERNS.some((r) => r.test(v.description!)));
  const share = hits.length / withDesc.length;
  const phrase = REUSE_PATTERNS.map((r) => hits.map((v) => r.exec(v.description!)?.[0]).find(Boolean)).find(Boolean) ?? '';
  return {
    id: 'reuse-disclaimers',
    severity: sev(share, 0.5, 0.2, 0.01),
    share,
    metrics: { videos: hits.length, total: withDesc.length, phrase },
    evidence: hits.length ? [{ videoIds: hits.slice(0, 20).map((v) => v.id), detail: `“${phrase}”` }] : [],
    applicable: true,
  };
}

/* ---------- 4. Same length every time ---------- */

export function checkDurationUniformity(videos: Video[]): Finding {
  const d = videos.filter((v) => typeof v.durationSec === 'number' && v.durationSec! > 0);
  if (d.length < 5) return notApplicable('duration-uniformity');
  const med = median(d.map((v) => v.durationSec!));
  const tol = Math.max(15, med * 0.03);
  const near = d.filter((v) => Math.abs(v.durationSec! - med) <= tol);
  const share = near.length / d.length;
  return {
    id: 'duration-uniformity',
    severity: sev(share, 0.7, 0.5, 0.35),
    share,
    metrics: { near: near.length, total: d.length, medianSec: Math.round(med), toleranceSec: Math.round(tol) },
    evidence: [{ videoIds: near.slice(0, 20).map((v) => v.id), detail: `${Math.round(med)}s ± ${Math.round(tol)}s` }],
    applicable: true,
  };
}

/* ---------- 5. Many uploads on one day ---------- */

export function checkUploadBursts(videos: Video[]): Finding {
  const dated = videos.filter((v) => v.publishedAt && !Number.isNaN(Date.parse(v.publishedAt)));
  if (dated.length < 5) return notApplicable('upload-bursts');
  const byDay = new Map<string, string[]>();
  for (const v of dated) {
    const day = new Date(v.publishedAt!).toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), v.id]);
  }
  const days = [...byDay.entries()].sort((a, b) => b[1].length - a[1].length);
  const maxPerDay = days.at(0)![1].length;
  const burstDays = days.filter(([, ids]) => ids.length >= 4);
  const inBursts = burstDays.reduce((s, [, ids]) => s + ids.length, 0);
  const share = inBursts / dated.length;
  let severity = sev(share, 0.5, 0.3, 0.01);
  if (severity === 'high' && maxPerDay < 5) severity = 'medium';
  return {
    id: 'upload-bursts',
    severity,
    share,
    metrics: { maxPerDay, burstDays: burstDays.length, inBursts, total: dated.length },
    evidence: burstDays.slice(0, MAX_EVIDENCE).map(([day, ids]) => ({ videoIds: ids, detail: day })),
    applicable: true,
  };
}

/* ---------- 6. Empty descriptions ---------- */

export function checkEmptyDescriptions(videos: Video[], descriptionsKnown: boolean): Finding {
  if (!descriptionsKnown || videos.length < 3) return notApplicable('empty-descriptions');
  const empty = videos.filter((v) => (v.description ?? '').trim().length < 15);
  const share = empty.length / videos.length;
  const s = sev(share, 2, 0.5, 0.2); // never "high": an empty description alone is a weak signal
  return {
    id: 'empty-descriptions',
    severity: s,
    share,
    metrics: { empty: empty.length, total: videos.length },
    evidence: empty.length ? [{ videoIds: empty.slice(0, 20).map((v) => v.id), detail: '' }] : [],
    applicable: true,
  };
}

/* ---------- 7. Same tags on every video ---------- */

export function checkTagRepetition(videos: Video[]): Finding {
  const tagged = videos.filter((v) => (v.tags?.length ?? 0) >= 3);
  if (tagged.length < 3) return notApplicable('tag-repetition');
  const sets = tagged.map((v) => new Set(v.tags!.map((t) => normalize(t))));
  let same = 0;
  sets.forEach((s, i) => {
    if (sets.some((o, j) => j !== i && jaccard(s, o) >= 0.85)) same++;
  });
  const share = same / tagged.length;
  return {
    id: 'tag-repetition',
    severity: sev(share, 2, 0.6, 0.3),
    share,
    metrics: { same, total: tagged.length },
    evidence: [],
    applicable: true,
  };
}
