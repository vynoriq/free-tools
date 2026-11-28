import { addDays, daysBetween, dueDate, ics, stateOf, type Notice } from '../src/tools/notice-tracker/core';

const n = (o: Partial<Notice>): Notice => ({ id: 'a', ref: 'NOT-1', subject: 'Late access', rule: 'f17-20.2.1', clause: '20.2.1', days: 28, eventDate: '2026-11-01', sentDate: '', closed: false, party: '', notes: '', ...o });

describe('Notice Tracker', () => {
  it('adds days across months and leap years', () => {
    expect(addDays('2026-11-01', 28)).toBe('2026-11-29');
    expect(addDays('2028-02-20', 10)).toBe('2028-03-01');
    expect(daysBetween('2026-11-28', '2026-12-05')).toBe(7);
    expect(dueDate(n({}))).toBe('2026-11-29');
  });
  it('works out the status', () => {
    expect(stateOf(n({}), '2026-11-30').s).toBe('overdue');
    expect(stateOf(n({}), '2026-11-29').s).toBe('today');
    expect(stateOf(n({}), '2026-11-25')).toMatchObject({ s: 'soon', left: 4 });
    expect(stateOf(n({}), '2026-11-02').s).toBe('open');
    expect(stateOf(n({ sentDate: '2026-11-20' }), '2026-12-30').s).toBe('sent-ok');
    expect(stateOf(n({ sentDate: '2026-12-02' }), '2026-12-30').text).toBe('Sent 3 days late');
    expect(stateOf(n({ closed: true }), '2026-12-30').s).toBe('closed');
  });
  it('writes a calendar file for open notices only', () => {
    const out = ics([n({}), n({ id: 'b', sentDate: '2026-11-10' })], new Date('2026-11-28T00:00:00Z'));
    expect(out.match(/BEGIN:VEVENT/g)?.length).toBe(1);
    expect(out).toContain('DTSTART;VALUE=DATE:20261129');
    expect(out).toContain('TRIGGER:-P3D');
  });
});
