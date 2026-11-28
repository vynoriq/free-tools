import { btn, csv, download, field, h, icon, localToday, mount, on, pickFiles, shell, store, toast } from '../../kit/kit';
import { dueDate, ics, RULES, stateOf, type Notice, type State } from './core';
import './style.css';

const META = { name: 'Notice Tracker', tagline: 'Contract notices and time bars', slug: 'notice-tracker' };
const KEY = 'vy_nt_v1';
const today = () => localToday();
let list: Notice[] = store.json<Notice[]>(KEY, []);
let editing: Notice | null = null;
let filter: 'all' | 'action' | 'done' = 'action';
const save = () => store.set(KEY, JSON.stringify(list));
const blank = (): Notice => ({ id: Math.random().toString(36).slice(2, 10), ref: '', subject: '', rule: RULES[0]!.id, clause: RULES[0]!.clause, days: RULES[0]!.days, eventDate: today(), sentDate: '', closed: false, party: '', notes: '' });

const PILL: Record<State, string> = { overdue: 'bad', today: 'bad', soon: 'warn', open: 'info', 'sent-ok': 'good', 'sent-late': 'warn', closed: 'good' };
const RANK: Record<State, number> = { overdue: 0, today: 1, soon: 2, open: 3, 'sent-late': 4, 'sent-ok': 5, closed: 6 };

function form(): HTMLElement {
  const n = editing ?? blank();
  const ref = h('input', { value: n.ref, placeholder: 'e.g. NOT-012' });
  const subject = h('input', { value: n.subject, placeholder: 'e.g. Late access to Zone B' });
  const rule = h('select', {}, ...['FIDIC 2017', 'FIDIC 1999', 'Other'].map((b) => h('optgroup', { label: b },
    ...RULES.filter((r) => r.book === b).map((r) => h('option', { value: r.id, selected: n.rule === r.id }, r.clause ? `${r.clause} ${r.label} — ${r.days} days` : r.label)))));
  const clause = h('input', { value: n.clause, placeholder: 'Clause' });
  const days = h('input', { type: 'number', min: 0, value: n.days, inputmode: 'numeric' });
  const ev = h('input', { type: 'date', value: n.eventDate });
  const sent = h('input', { type: 'date', value: n.sentDate });
  const party = h('input', { value: n.party, placeholder: 'e.g. Engineer, Employer' });
  const notes = h('textarea', { rows: 2, placeholder: 'Optional' }); notes.value = n.notes;
  const fromLbl = h('small', {}, `Counted from ${RULES.find((r) => r.id === n.rule)?.from ?? 'the event'}.`);
  const dueOut = h('b', { class: 'nt-due' });
  const upd = () => { dueOut.textContent = ev.value ? `Time bar: ${dueDate({ eventDate: ev.value, days: Number(days.value) || 0 })}` : ''; };
  on(rule, 'change', () => { const r = RULES.find((x) => x.id === rule.value)!; clause.value = r.clause; days.value = String(r.days); fromLbl.textContent = `Counted from ${r.from}.`; upd(); });
  on(days, 'input', upd); on(ev, 'input', upd); upd();
  const submit = () => {
    if (!subject.value.trim()) { toast('Write what the notice is about.', 'bad'); return; }
    if (!ev.value) { toast('Pick the event date.', 'bad'); return; }
    const item: Notice = { ...n, ref: ref.value.trim(), subject: subject.value.trim(), rule: rule.value, clause: clause.value.trim(), days: Math.max(0, Math.round(Number(days.value) || 0)),
      eventDate: ev.value, sentDate: sent.value, party: party.value.trim(), notes: notes.value.trim() };
    list = [item, ...list.filter((x) => x.id !== item.id)];
    save(); editing = null; toast('Saved.'); render();
  };
  return h('aside', { class: 'k-card' },
    h('h2', {}, editing ? 'Edit notice' : 'Add a notice'),
    h('div', { class: 'nt-two' }, field('Reference', ref), field('To / from', party)),
    field('Subject', subject),
    field('Rule', rule),
    h('div', { class: 'nt-two' }, field('Clause', clause), field('Days', days)),
    h('div', { class: 'k-field' }, h('label', { for: 'nt-ev' }, 'Event date (or the day you became aware)'), Object.assign(ev, { id: 'nt-ev' }), fromLbl),
    dueOut,
    field('Date the notice was sent', sent, 'Leave empty until it is sent.'),
    field('Notes', notes),
    h('div', { class: 'k-row' }, btn([icon('check', 17), editing ? 'Save changes' : 'Add notice'], submit, 'primary'),
      editing ? btn('Cancel', () => { editing = null; render(); }) : null),
    h('p', { class: 'k-muted k-small nt-law' }, 'Periods are the standard FIDIC ones. Particular Conditions often change them, so check your contract.'));
}

function summary(): HTMLElement {
  const t = today();
  const st = list.map((n) => stateOf(n, t).s);
  const c = (s: State[]) => st.filter((x) => s.includes(x)).length;
  const tile = (n: number, label: string, cls: string) => h('div', { class: `nt-tile ${cls}` }, h('b', {}, String(n)), h('span', {}, label));
  return h('div', { class: 'nt-tiles' }, tile(c(['overdue', 'today']), 'Past or at the time bar', 'bad'), tile(c(['soon']), 'Due within 7 days', 'warn'), tile(c(['open']), 'Open', 'info'), tile(c(['sent-ok', 'sent-late', 'closed']), 'Sent or closed', 'good'));
}

function table(): HTMLElement {
  const t = today();
  const rows = list.map((n) => ({ n, st: stateOf(n, t) }))
    .filter(({ st }) => filter === 'all' || (filter === 'action' ? ['overdue', 'today', 'soon', 'open'].includes(st.s) : !['overdue', 'today', 'soon', 'open'].includes(st.s)))
    .sort((a, b) => RANK[a.st.s] - RANK[b.st.s] || dueDate(a.n).localeCompare(dueDate(b.n)));
  const seg = h('div', { class: 'k-seg' }, ...(['action', 'all', 'done'] as const).map((f) => on(h('button', { type: 'button', 'aria-pressed': String(filter === f) }, f === 'action' ? 'Needs action' : f === 'all' ? 'All' : 'Sent / closed'), 'click', () => { filter = f; render(); })));
  return h('section', { class: 'k-card' },
    h('div', { class: 'k-row' }, h('h2', { class: 'k-grow' }, `Notices (${list.length})`), seg),
    rows.length ? h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' },
      h('thead', {}, h('tr', {}, ...['Ref', 'Subject', 'Clause', 'Event', 'Time bar', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, ...rows.map(({ n, st }) => h('tr', {},
        h('td', {}, h('b', {}, n.ref || '-')), h('td', {}, n.subject, n.party ? h('small', { class: 'nt-sub' }, n.party) : null), h('td', {}, n.clause || '-'),
        h('td', {}, n.eventDate), h('td', {}, h('b', {}, dueDate(n))), h('td', {}, h('span', { class: `k-pill ${PILL[st.s]}` }, st.text)),
        h('td', { class: 'nt-acts' },
          !n.sentDate && !n.closed ? btn('Mark sent', () => { n.sentDate = today(); save(); render(); }, 'sm') : null,
          btn(icon('edit', 15), () => { editing = { ...n }; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }, 'icon sm', { 'aria-label': 'Edit' }),
          btn(icon('trash', 15), () => { if (window.confirm(`Delete "${n.subject}"?`)) { list = list.filter((x) => x.id !== n.id); save(); render(); } }, 'icon sm danger', { 'aria-label': 'Delete' })))))))
      : h('div', { class: 'k-empty' }, icon('clock', 28), h('b', {}, list.length ? 'Nothing here' : 'No notices yet'), h('span', {}, list.length ? 'Try another filter.' : 'Add the first notice on the left. Everything is kept in this browser only.')),
    h('div', { class: 'k-row nt-foot' },
      btn([icon('download', 16), 'Excel (CSV)'], () => download(csv([['Ref', 'Subject', 'To / from', 'Clause', 'Days', 'Event date', 'Time bar', 'Sent', 'Status', 'Notes'],
        ...list.map((n) => [n.ref, n.subject, n.party, n.clause, n.days, n.eventDate, dueDate(n), n.sentDate, stateOf(n, today()).text, n.notes])]), 'notice-register.csv', 'text/csv;charset=utf-8'), 'sm', { disabled: !list.length }),
      btn([icon('clock', 16), 'Add to calendar (.ics)'], () => download(ics(list), 'notice-time-bars.ics', 'text/calendar'), 'sm', { disabled: !list.some((n) => !n.sentDate && !n.closed) }),
      btn('Backup', () => download(JSON.stringify(list, null, 1), `notice-tracker-backup-${today()}.json`, 'application/json'), 'sm', { disabled: !list.length }),
      btn('Restore', () => void pickFiles('.json,application/json', false).then(async (f) => {
        if (!f[0]) return;
        try { const v = JSON.parse(await f[0].text()) as Notice[]; if (!Array.isArray(v)) throw new Error(); const ids = new Set(list.map((x) => x.id)); list = [...list, ...v.filter((x) => x && x.id && !ids.has(x.id))]; save(); render(); toast('Backup loaded.'); }
        catch { toast('That is not a Notice Tracker backup file.', 'bad'); }
      }), 'sm')));
}

function render() {
  mount(shell(META, { title: 'Never miss a contract time bar.', lead: 'Log every notice with its event date and clause. The tracker works out the time-bar date, shows what is overdue or due this week, and puts reminders in your calendar. FIDIC 1999 and 2017 periods are built in. Everything stays in this browser.' },
    summary(), h('div', { class: 'k-grid2 nt-grid' }, form(), table())));
}

render();
