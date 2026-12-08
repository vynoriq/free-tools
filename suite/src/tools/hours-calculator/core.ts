/* Hours Calculator: pure maths (no DOM), so it can be tested. Times are "HH:MM" 24h strings. */

export type OtRule = 'weekly40' | 'daily8' | 'california' | 'none';
export interface Day { in: string; out: string; brk: number }   // brk = unpaid break in minutes
export interface Worker { name: string; rate: number; days: Day[] }
export interface Totals { minutes: number; reg: number; ot: number; dt: number; pay: number }   // reg/ot/dt in minutes

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const blankDay = (): Day => ({ in: '', out: '', brk: 0 });
export const blankWeek = (): Day[] => DAYS.map(blankDay);

export function toMin(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = +m[1]!, mi = +m[2]!;
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}
export function fromMin(n: number): string {
  const v = ((Math.round(n) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}
export function roundTo(n: number, step: number): number { return step > 1 ? Math.round(n / step) * step : n; }

/** Minutes worked in one shift. End before start = overnight shift (goes past midnight). */
export function shiftMinutes(d: Day, step = 1): number {
  const a = toMin(d.in), b = toMin(d.out);
  if (a === null || b === null) return 0;
  const s = roundTo(a, step), e = roundTo(b, step);
  let span = e - s;
  if (span <= 0) span += 1440;
  return Math.max(0, span - Math.max(0, d.brk || 0));
}

/** "7:45" style hours and minutes. */
export function hm(min: number): string {
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
/** 7.75 style decimal hours (2 places), what payroll uses. */
export function dec(min: number): string { return (Math.round((min / 60) * 100) / 100).toFixed(2); }

/** Split a week of daily minutes into regular, overtime (1.5x) and double time (2x). */
export function splitWeek(daily: number[], rule: OtRule): { reg: number; ot: number; dt: number } {
  const total = daily.reduce((a, b) => a + b, 0);
  if (rule === 'none') return { reg: total, ot: 0, dt: 0 };
  if (rule === 'weekly40') { const reg = Math.min(total, 2400); return { reg, ot: total - reg, dt: 0 }; }
  const seventh = rule === 'california' && daily.length === 7 && daily.every((m) => m > 0);
  let reg = 0, ot = 0, dt = 0;
  daily.forEach((m, i) => {
    let r: number, o: number, d = 0;
    if (seventh && i === 6) { r = 0; o = Math.min(m, 480); d = Math.max(0, m - 480); }
    else if (rule === 'california') { r = Math.min(m, 480); o = Math.max(0, Math.min(m, 720) - 480); d = Math.max(0, m - 720); }
    else { r = Math.min(m, 480); o = Math.max(0, m - 480); }
    // weekly 40: regular hours past 40 in the week become overtime
    const room = Math.max(0, 2400 - reg);
    if (r > room) { o += r - room; r = room; }
    reg += r; ot += o; dt += d;
  });
  return { reg, ot, dt };
}

export function totals(w: Worker, rule: OtRule, step = 1, otRate = 1.5, dtRate = 2): Totals {
  const daily = w.days.map((d) => shiftMinutes(d, step));
  const s = splitWeek(daily, rule);
  const r = Math.max(0, w.rate || 0) / 60;
  const pay = s.reg * r + s.ot * r * otRate + s.dt * r * dtRate;
  return { minutes: s.reg + s.ot + s.dt, ...s, pay: Math.round(pay * 100) / 100 };
}

/**
 * Read a shift typed or spoken in plain English:
 * "8 to 5 with 30 minute lunch", "7:30am - 4pm, 1 hour break", "22:00 to 6:00", "9-5:30 45m".
 */
export function parseShift(text: string): Day | null {
  let s = ' ' + text.toLowerCase().replace(/\bnoon\b/g, '12:00pm').replace(/\bmidnight\b/g, '12:00am').replace(/o'?clock/g, '')
    .replace(/(\d)\.(\d\d)\b(?!\s*(?:hours?|hrs?|h)\b)/g, '$1:$2').replace(/half an hour|half hour/g, '30 min').replace(/an hour/g, '1 hour') + ' ';
  let brk = 0;
  const bm = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/.exec(s);
  if (bm) {
    const n = parseFloat(bm[1]!);
    brk = bm[2]!.startsWith('h') ? Math.round(n * 60) : Math.round(n);
    s = s.replace(bm[0], ' ');
  }
  const tm = [...s.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.?m\.?|p\.?m\.?|a|p)?(?![\d:])/g)].slice(0, 2);
  if (tm.length < 2) return null;
  const conv = (m: RegExpMatchArray) => {
    let h = +m[1]!; const mi = m[2] ? +m[2] : 0; const ap = m[3]?.[0];
    if (h > 23 || mi > 59) return null;
    if (ap === 'p' && h < 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
    return { v: h * 60 + mi, fixed: !!ap || h > 12 || h === 0 };
  };
  const a = conv(tm[0]!), b = conv(tm[1]!);
  if (!a || !b) return null;
  let end = b.v;
  // "8 to 5": no am/pm given and the end looks earlier, so the end is in the afternoon
  if (!b.fixed && end <= a.v && end < 720 && end + 720 > a.v) end += 720;
  return { in: fromMin(a.v), out: fromMin(end), brk };
}

/** Time between two clock times, for the quick calculator. */
export function between(a: string, b: string, brk = 0): number { return shiftMinutes({ in: a, out: b, brk }); }

export function money(n: number, cur: string): string {
  return `${cur}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "17:30" -> "5:30 PM" for printed sheets (US and UK readers). */
export function ampm(t: string): string {
  const m = toMin(t);
  if (m === null) return '—';
  const h = Math.floor(m / 60), mi = m % 60;
  return `${h % 12 || 12}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "2026-12-08" -> "Dec 8, 2026". */
export function niceDate(iso: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!d) return iso;
  return new Date(+d[1]!, +d[2]! - 1, +d[3]!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
