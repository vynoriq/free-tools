/** Time-bar rules. Days count from the event (or from when you became aware). Always read your own contract: amendments change these. */
export interface Rule { id: string; book: string; clause: string; label: string; days: number; from: string }

export const RULES: Rule[] = [
  { id: 'f17-20.2.1', book: 'FIDIC 2017', clause: '20.2.1', label: 'Notice of Claim', days: 28, from: 'aware of the event' },
  { id: 'f17-20.2.4', book: 'FIDIC 2017', clause: '20.2.4', label: 'Fully detailed Claim', days: 84, from: 'aware of the event' },
  { id: 'f17-3.7.5', book: 'FIDIC 2017', clause: '3.7.5', label: 'Notice of Dissatisfaction with Engineer\'s determination', days: 28, from: 'receiving the determination' },
  { id: 'f17-21.4.2', book: 'FIDIC 2017', clause: '21.4.2', label: 'Notice of Dissatisfaction with DAAB decision', days: 28, from: 'receiving the decision' },
  { id: 'f17-18.2', book: 'FIDIC 2017', clause: '18.2', label: 'Notice of Exceptional Event', days: 14, from: 'aware of the event' },
  { id: 'f17-16.1', book: 'FIDIC 2017', clause: '16.1', label: 'Notice before suspending work', days: 21, from: 'giving notice (minimum period)' },
  { id: 'f99-20.1', book: 'FIDIC 1999', clause: '20.1', label: 'Notice of Claim', days: 28, from: 'aware of the event' },
  { id: 'f99-20.1d', book: 'FIDIC 1999', clause: '20.1', label: 'Fully detailed Claim', days: 42, from: 'aware of the event' },
  { id: 'f99-20.4', book: 'FIDIC 1999', clause: '20.4', label: 'Notice of Dissatisfaction with DAB decision', days: 28, from: 'receiving the decision' },
  { id: 'f99-19.2', book: 'FIDIC 1999', clause: '19.2', label: 'Notice of Force Majeure', days: 14, from: 'aware of the event' },
  { id: 'f99-16.1', book: 'FIDIC 1999', clause: '16.1', label: 'Notice before suspending work', days: 21, from: 'giving notice (minimum period)' },
  { id: 'custom', book: 'Other', clause: '', label: 'Own rule', days: 14, from: 'the event' },
];

export interface Notice {
  id: string; ref: string; subject: string; rule: string; clause: string; days: number;
  eventDate: string; sentDate: string; closed: boolean; party: string; notes: string;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d!));
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  const p = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y!, m! - 1, d!); };
  return Math.round((p(b) - p(a)) / 86400000);
}
export const dueDate = (n: Pick<Notice, 'eventDate' | 'days'>) => addDays(n.eventDate, n.days);

export type State = 'closed' | 'sent-ok' | 'sent-late' | 'overdue' | 'today' | 'soon' | 'open';
export function stateOf(n: Notice, today: string): { s: State; text: string; left: number } {
  const due = dueDate(n);
  const left = daysBetween(today, due);
  if (n.sentDate) {
    const late = daysBetween(due, n.sentDate);
    return late > 0 ? { s: 'sent-late', text: `Sent ${late} day${late === 1 ? '' : 's'} late`, left } : { s: 'sent-ok', text: 'Sent in time', left };
  }
  if (n.closed) return { s: 'closed', text: 'Closed', left };
  if (left < 0) return { s: 'overdue', text: `${-left} day${left === -1 ? '' : 's'} past the time bar`, left };
  if (left === 0) return { s: 'today', text: 'Time bar is today', left };
  if (left <= 7) return { s: 'soon', text: `${left} day${left === 1 ? '' : 's'} left`, left };
  return { s: 'open', text: `${left} days left`, left };
}

/** Calendar file with one all-day reminder per open notice (on the time-bar date, with an alarm 3 days before). */
export function ics(list: Notice[], stamp = new Date()): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const d = (iso: string) => iso.replace(/-/g, '');
  const dt = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ev = list.filter((n) => !n.sentDate && !n.closed).map((n) => {
    const due = dueDate(n);
    return ['BEGIN:VEVENT', `UID:${n.id}@vynoriq-notice-tracker`, `DTSTAMP:${dt}`, `DTSTART;VALUE=DATE:${d(due)}`, `DTEND;VALUE=DATE:${d(addDays(due, 1))}`,
      `SUMMARY:${esc(`Time bar: ${n.ref ? n.ref + ' ' : ''}${n.subject}`)}`,
      `DESCRIPTION:${esc(`Clause ${n.clause || '-'} · ${n.days} days from ${n.eventDate}${n.party ? ' · ' + n.party : ''}`)}`,
      'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Notice due in 3 days')}`, 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vynoriq//Notice Tracker//EN', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
