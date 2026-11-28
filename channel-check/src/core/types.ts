/** One video as the auditor sees it. Only `title` is required; every other field is optional
 *  so the same engine works with the YouTube API, a Studio CSV export or a pasted list. */
export interface Video {
  id: string;
  title: string;
  description?: string;
  /** Length in seconds. */
  durationSec?: number;
  /** ISO date-time string. */
  publishedAt?: string;
  tags?: string[];
  views?: number;
  privacy?: 'public' | 'unlisted' | 'private';
}

export interface Channel {
  name: string;
  handle?: string;
  videos: Video[];
  /** Where the data came from, shown in the report. */
  source: 'youtube-api' | 'csv' | 'demo' | 'manual';
}

export type Severity = 'ok' | 'low' | 'medium' | 'high';
export type CheckId =
  | 'title-templates'
  | 'description-boilerplate'
  | 'reuse-disclaimers'
  | 'duration-uniformity'
  | 'upload-bursts'
  | 'empty-descriptions'
  | 'tag-repetition';

/** A piece of evidence: which videos, and what about them. */
export interface Evidence {
  videoIds: string[];
  /** Short machine-friendly detail, e.g. the repeated sentence or the date. */
  detail: string;
}

export interface Finding {
  id: CheckId;
  severity: Severity;
  /** 0..1 — how much of the channel the problem touches. */
  share: number;
  /** Numbers shown in the report, keyed for i18n templates. */
  metrics: Record<string, number | string>;
  evidence: Evidence[];
  /** False when the data needed for this check was missing (e.g. no durations in a CSV). */
  applicable: boolean;
}

export interface Report {
  channel: Pick<Channel, 'name' | 'handle' | 'source'>;
  videoCount: number;
  /** 0 (no visible risk) .. 100 (very high risk). */
  riskScore: number;
  band: 'low' | 'medium' | 'high';
  findings: Finding[];
  generatedAt: string;
  engineVersion: string;
}
