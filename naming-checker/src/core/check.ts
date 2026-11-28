import type { Charset, Convention } from './convention';

export type IssueCode =
  | 'empty'
  | 'spaces'
  | 'illegal-chars'
  | 'lower-case'
  | 'double-separator'
  | 'too-few-fields'
  | 'too-many-fields'
  | 'length'
  | 'charset'
  | 'unknown-code'
  | 'bad-suffix'
  | 'duplicate';

export interface Issue {
  code: IssueCode;
  /** Index of the field the issue belongs to, or -1 for the whole name. */
  field: number;
  /** The offending value, when there is one. */
  value?: string;
  /** Plain-English message. */
  message: string;
}

export interface Result {
  /** Original file name as given. */
  name: string;
  /** Name without extension. */
  stem: string;
  extension: string;
  ok: boolean;
  /** Split parts mapped to field keys (best effort, also when invalid). */
  parts: Record<string, string>;
  suffix: string;
  issues: Issue[];
  /** A corrected name when the fix is mechanical (case, spaces, separators); otherwise empty. */
  suggestion: string;
}

const CHARSET_RE: Record<Charset, RegExp> = {
  letters: /^[A-Za-z]+$/,
  digits: /^[0-9]+$/,
  alphanumeric: /^[A-Za-z0-9]+$/,
};
const CHARSET_WORD: Record<Charset, string> = { letters: 'letters only', digits: 'digits only', alphanumeric: 'letters and digits only' };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits "name.pdf" → ["name", "pdf"]; keeps dots inside the stem when the tail is not a short extension. */
export function splitExtension(name: string): [string, string] {
  const base = name.split(/[\\/]/).pop() ?? name;
  const m = /^(.*)\.([A-Za-z0-9]{1,5})$/.exec(base);
  return m && m[1] ? [m[1], m[2]!.toLowerCase()] : [base, ''];
}

/** Check one file name against a convention. Pure function, no I/O. */
export function checkName(name: string, conv: Convention): Result {
  const [stem, extension] = splitExtension(name.trim());
  const issues: Issue[] = [];
  const sep = conv.separator;
  const fields = conv.fields;
  const result: Result = { name, stem, extension, ok: false, parts: {}, suffix: '', issues, suggestion: '' };

  if (!stem) {
    issues.push({ code: 'empty', field: -1, message: 'The file name is empty.' });
    return result;
  }
  if (/\s/.test(stem)) issues.push({ code: 'spaces', field: -1, message: 'Contains spaces.' });
  const illegal = stem.replace(new RegExp(`[A-Za-z0-9${escapeRe(sep)}_.\\s]`, 'g'), '');
  if (illegal) issues.push({ code: 'illegal-chars', field: -1, value: [...new Set(illegal)].join(' '), message: `Contains characters that are not allowed: ${[...new Set(illegal)].join(' ')}` });
  if (conv.upperCase && /[a-z]/.test(stem)) issues.push({ code: 'lower-case', field: -1, message: 'Contains lower-case letters; codes must be upper case.' });
  if (stem.includes(sep + sep)) issues.push({ code: 'double-separator', field: -1, message: `Contains an empty field (“${sep}${sep}”).` });

  // Split the main code from a trailing suffix ("_P01", " P01", "-P01" beyond the last field).
  let main = stem;
  let suffix = '';
  const tail = /^(.*?)\s*_+\s*([^_]+?)\s*$/.exec(stem);
  if (tail && tail[1]) {
    main = tail[1];
    suffix = tail[2]!;
  }
  let parts = main.split(sep).map((p) => p.trim());
  const required = fields.filter((f) => !f.optional).length;
  if (!suffix && parts.length === fields.length + 1 && conv.suffixPattern) {
    suffix = parts.pop()!;
  }
  result.suffix = suffix;

  const countWrong = parts.length < required || parts.length > fields.length;
  if (parts.length === 1 && fields.length > 1) {
    issues.push({ code: 'too-few-fields', field: -1, message: `Does not follow the convention: no “${sep}” separated fields (expected ${fields.map((f) => f.label).join(` ${sep} `)}).` });
  } else if (parts.length < required) {
    issues.push({ code: 'too-few-fields', field: -1, message: `Has ${parts.length} fields; the convention needs ${required} (${fields.map((f) => f.label).join(` ${sep} `)}).` });
  } else if (parts.length > fields.length) {
    issues.push({ code: 'too-many-fields', field: -1, message: `Has ${parts.length} fields; the convention allows ${fields.length}.` });
  }

  parts.forEach((value, i) => {
    const f = fields[i];
    if (!f) return;
    result.parts[f.key] = value;
    // With the wrong number of fields, values sit under the wrong labels; checking them would only add noise.
    if (!value || countWrong) return;
    const v = conv.upperCase ? value.toUpperCase() : value;
    if (v.length < f.minLength || v.length > f.maxLength) {
      const want = f.minLength === f.maxLength ? `${f.minLength}` : `${f.minLength}–${f.maxLength}`;
      issues.push({ code: 'length', field: i, value, message: `${f.label} “${value}” has ${v.length} characters; expected ${want}.` });
    }
    if (!CHARSET_RE[f.charset].test(v)) {
      issues.push({ code: 'charset', field: i, value, message: `${f.label} “${value}” must be ${CHARSET_WORD[f.charset]}.` });
    } else if (f.codes.length && !f.codes.some((c) => c.code === v)) {
      issues.push({ code: 'unknown-code', field: i, value, message: `${f.label} “${value}” is not an allowed code.` });
    }
  });

  if (suffix) {
    const ok = conv.suffixPattern && new RegExp(conv.suffixPattern, conv.upperCase ? '' : 'i').test(conv.upperCase ? suffix.toUpperCase() : suffix);
    if (!ok) issues.push({ code: 'bad-suffix', field: -1, value: suffix, message: conv.suffixPattern ? `“${suffix}” does not match the rule for what follows the number (${conv.suffixLabel}).` : `Nothing may follow the number (found “${suffix}”).` });
  }

  result.ok = issues.length === 0;

  // Mechanical suggestion: fix case, spaces and separators only when that alone would make it valid.
  if (!result.ok) {
    const fixed = stem
      .trim()
      .replace(new RegExp(`\\s*${escapeRe(sep)}\\s*`, 'g'), sep)
      .replace(new RegExp(`${escapeRe(sep)}{2,}`, 'g'), sep)
      .replace(/[\s_]+(?=[^\s_]+$)/, '_')
      .replace(/\s+/g, sep);
    const candidate = (conv.upperCase ? fixed.toUpperCase() : fixed) + (extension ? `.${extension}` : '');
    if (candidate !== name && checkName(candidate, conv).ok) result.suggestion = candidate;
  }
  return result;
}

export interface Summary {
  total: number;
  ok: number;
  failed: number;
  duplicates: number;
  /** How many names fail on each field (by field index) and on the whole name (-1). */
  byField: Record<number, number>;
  byCode: Partial<Record<IssueCode, number>>;
}

/** Check many names; also flags duplicate document codes (same stem, any extension or suffix). */
export function checkAll(names: string[], conv: Convention): { results: Result[]; summary: Summary } {
  const results = names.filter((n) => n.trim()).map((n) => checkName(n, conv));
  const seen = new Map<string, Result[]>();
  for (const r of results) {
    const key = Object.values(r.parts).join(conv.separator).toUpperCase() || r.stem.toUpperCase();
    seen.set(key, [...(seen.get(key) ?? []), r]);
  }
  let duplicates = 0;
  for (const [, group] of seen) {
    // Same code with different revisions is normal; only flag when the suffix (revision) is also equal.
    const bySuffix = new Map<string, Result[]>();
    for (const r of group) bySuffix.set(`${r.suffix.toUpperCase()}.${r.extension}`, [...(bySuffix.get(`${r.suffix.toUpperCase()}.${r.extension}`) ?? []), r]);
    for (const [, same] of bySuffix) {
      if (same.length < 2) continue;
      for (const r of same) {
        duplicates++;
        r.issues.push({ code: 'duplicate', field: -1, message: `Same document code and revision appears ${same.length} times.` });
        r.ok = false;
      }
    }
  }
  const summary: Summary = { total: results.length, ok: 0, failed: 0, duplicates, byField: {}, byCode: {} };
  for (const r of results) {
    r.ok ? summary.ok++ : summary.failed++;
    for (const i of r.issues) {
      summary.byField[i.field] = (summary.byField[i.field] ?? 0) + 1;
      summary.byCode[i.code] = (summary.byCode[i.code] ?? 0) + 1;
    }
  }
  return { results, summary };
}

/** CSV export (Excel-friendly, UTF-8 BOM). */
export function toCsv(results: Result[], conv: Convention): string {
  const head = ['File name', 'Status', ...conv.fields.map((f) => f.label), 'Suffix', 'Problems', 'Suggested name'];
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = results.map((r) =>
    [r.name, r.ok ? 'OK' : 'Fix', ...conv.fields.map((f) => r.parts[f.key] ?? ''), r.suffix, r.issues.map((i) => i.message).join(' | '), r.suggestion].map(q).join(','),
  );
  return '﻿' + [head.map(q).join(','), ...rows].join('\r\n');
}
