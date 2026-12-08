import { btn, csv, download, field, h, icon, localToday, mount, on, shell, store, svg, toast } from '../../kit/kit';
import { ampm, between, blankWeek, dec, DAYS, hm, money, parseShift, shiftMinutes, totals, niceDate, type OtRule, type Worker } from './core';
import './style.css';

const META = { name: 'Hours Calculator', tagline: 'Time card with breaks and overtime', slug: 'hours-calculator' };
const KEY = 'vy_hours_v1';

interface State {
  rule: OtRule; step: number; cur: string; project: string; week: string; big: boolean;
  workers: Worker[]; active: number; quick: { a: string; b: string; brk: number };
}
const S: State = store.json<State>(KEY, {
  rule: 'weekly40', step: 1, cur: '$', project: '', week: localToday(), big: false,
  workers: [{ name: '', rate: 0, days: blankWeek() }], active: 0, quick: { a: '09:00', b: '17:30', brk: 30 },
});
if (!S.workers.length) S.workers.push({ name: '', rate: 0, days: blankWeek() });
S.active = Math.min(S.active, S.workers.length - 1);

const RULES: [OtRule, string, string][] = [
  ['weekly40', 'Over 40 hours a week', 'US federal rule (FLSA): hours past 40 in the week are paid 1.5x.'],
  ['daily8', 'Over 8 a day + over 40 a week', 'Hours past 8 in a day, and past 40 in the week, are paid 1.5x.'],
  ['california', 'California', 'Past 8 a day 1.5x, past 12 a day 2x, past 40 a week 1.5x, and the 7th day in a row.'],
  ['none', 'No overtime', 'Every hour at the same rate (common in the UK and for salaried staff).'],
];
const STEPS: [number, string][] = [[1, 'Exact minutes'], [5, 'Nearest 5 min'], [6, 'Nearest 6 min (1/10 hour)'], [15, 'Nearest 15 min (quarter hour)']];

const micIcon = () => { const g = svg('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'aria-hidden': 'true', class: 'ico' });
  for (const d of ['M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3']) g.append(svg('path', { d }));
  return g; };
const save = () => store.set(KEY, JSON.stringify(S));
const W = () => S.workers[S.active]!;
let t = 0;
const later = () => { clearTimeout(t); t = window.setTimeout(() => { save(); paintTotals(); }, 120); };

function inp(attrs: Record<string, string | number>, get: () => string | number, put: (v: string) => void, soft = true): HTMLInputElement {
  const i = h('input', attrs as Record<string, string>);
  i.value = String(get());
  on(i, 'input', () => { put(i.value); soft ? later() : (save(), render()); });
  return i;
}
function sel<T extends string | number>(opts: [T, string][], get: () => T, put: (v: T) => void, label: string): HTMLSelectElement {
  const s = h('select', { 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: String(v) }, l)));
  s.value = String(get());
  on(s, 'change', () => { put((typeof opts[0]![0] === 'number' ? +s.value : s.value) as T); save(); render(); });
  return s;
}

/* ---------- quick: time between two times ---------- */
function quickCard(): HTMLElement {
  const out = h('div', { class: 'hc-qout', 'aria-live': 'polite' });
  const paint = () => {
    const m = between(S.quick.a, S.quick.b, S.quick.brk);
    out.replaceChildren(h('b', {}, `${hm(m)}`), h('span', {}, ' hours and minutes'), h('em', {}, `= ${dec(m)} hours (decimal)`));
  };
  const q = (k: 'a' | 'b') => { const i = h('input', { type: 'time', 'aria-label': k === 'a' ? 'Start time' : 'End time' }); i.value = S.quick[k]; on(i, 'input', () => { S.quick[k] = i.value; save(); paint(); }); return i; };
  const b = h('input', { type: 'number', min: 0, max: 600, step: 5, inputmode: 'numeric', 'aria-label': 'Break in minutes' }); b.value = String(S.quick.brk);
  on(b, 'input', () => { S.quick.brk = Math.max(0, +b.value || 0); save(); paint(); });
  paint();
  return h('section', { class: 'k-card hc-quick', 'aria-labelledby': 'hc-q' },
    h('h2', { id: 'hc-q' }, 'Hours between two times'),
    h('div', { class: 'hc-qrow' }, field('Start', q('a')), field('End', q('b')), field('Break (minutes)', b)),
    out,
    h('p', { class: 'k-muted k-small' }, 'An end time earlier than the start means a night shift that goes past midnight.'));
}

/* ---------- type or say a shift ---------- */
function quickFill(): HTMLElement {
  const box = h('input', { type: 'text', placeholder: 'Type or say a shift: "8 to 5, 30 min lunch"', 'aria-label': 'Type a shift in words', enterkeyhint: 'done' });
  const target = h('select', { 'aria-label': 'Which days' },
    h('option', { value: 'wk' }, 'Mon to Fri'), ...DAYS.map((d, i) => h('option', { value: String(i) }, d)), h('option', { value: 'all' }, 'Every day'));
  const apply = () => {
    const d = parseShift(box.value);
    if (!d) { toast('Could not read that. Try "7:30am to 4pm, 30 min lunch".', 'bad'); return; }
    const idx = target.value === 'wk' ? [0, 1, 2, 3, 4] : target.value === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [+target.value];
    for (const i of idx) W().days[i] = { ...d };
    save(); render(); toast(`${ampm(d.in)} to ${ampm(d.out)}, ${d.brk} min break: ${dec(shiftMinutes(d))} h a day`);
  };
  on(box, 'keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') apply(); });
  const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
  const mic: HTMLButtonElement | null = SR ? btn(micIcon(), () => {
    const r = new SR(); const m = mic!; r.lang = 'en-US'; r.interimResults = false;
    m.classList.add('on');
    r.onresult = (e) => { box.value = e.results[0]![0]!.transcript; apply(); };
    r.onend = () => m.classList.remove('on');
    r.onerror = () => { m.classList.remove('on'); toast('The microphone did not work. Please type the shift.', 'bad'); };
    r.start();
  }, 'icon hc-mic', { 'aria-label': 'Say the shift', title: 'Say the shift' }) : null;
  return h('div', { class: 'hc-fill' }, icon('edit', 18), box, mic, target, btn('Fill', apply, 'primary sm'));
}
interface SpeechRec { lang: string; interimResults: boolean; start(): void; onresult: (e: { results: { transcript: string }[][] }) => void; onend: () => void; onerror: () => void }

/* ---------- weekly time card ---------- */
let totalsBox: HTMLElement | null = null;
const dayCells: HTMLElement[] = [];

function weekCard(): HTMLElement {
  const w = W();
  dayCells.length = 0;
  const rows = DAYS.map((d, i) => {
    const day = w.days[i]!;
    const tin = inp({ type: 'time', 'aria-label': `${d} in` }, () => day.in, (v) => { day.in = v; });
    const tout = inp({ type: 'time', 'aria-label': `${d} out` }, () => day.out, (v) => { day.out = v; });
    const br = inp({ type: 'number', min: 0, max: 600, step: 5, inputmode: 'numeric', 'aria-label': `${d} break minutes`, placeholder: 'Break' }, () => day.brk || '', (v) => { day.brk = Math.max(0, +v || 0); });
    const cell = h('td', { class: 'hc-dh' });
    dayCells.push(cell);
    const clear = btn(icon('close', 14), () => { w.days[i] = { in: '', out: '', brk: 0 }; save(); render(); }, 'icon sm', { 'aria-label': `Clear ${d}` });
    return h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'hc-dl' }, d), h('span', { class: 'hc-ds' }, d.slice(0, 3))), h('td', {}, tin), h('td', {}, tout), h('td', {}, br), cell, h('td', {}, clear));
  });
  totalsBox = h('div', { class: 'hc-tot', 'aria-live': 'polite' });
  const copyMon = btn([icon('copy', 15), 'Copy Monday to Tue–Fri'], () => { for (let i = 1; i < 5; i++) w.days[i] = { ...w.days[0]! }; save(); render(); }, 'sm');
  const clearAll = btn([icon('trash', 15), 'Clear week'], () => { if (window.confirm('Clear all times for this person?')) { w.days = blankWeek(); save(); render(); } }, 'sm danger');
  const card = h('section', { class: 'k-card hc-week', 'aria-labelledby': 'hc-w' },
    h('div', { class: 'hc-head' }, h('h2', { id: 'hc-w' }, 'Weekly time card'), crewBar()),
    h('div', { class: 'hc-set' },
      field('Name', inp({ type: 'text', placeholder: 'Worker name', maxlength: 60 }, () => w.name, (v) => { w.name = v; paintCrewNames(); })),
      field(`Hourly rate (${S.cur})`, inp({ type: 'number', min: 0, step: 0.25, inputmode: 'decimal', placeholder: '0.00' }, () => w.rate || '', (v) => { w.rate = Math.max(0, +v || 0); })),
      field('Overtime rule', sel(RULES.map(([v, l]) => [v, l] as [OtRule, string]), () => S.rule, (v) => { S.rule = v; }, 'Overtime rule'), RULES.find((r) => r[0] === S.rule)![2]),
      field('Rounding', sel(STEPS, () => S.step, (v) => { S.step = v; }, 'Rounding'))),
    quickFill(),
    h('div', { class: 'hc-tablewrap' }, h('table', { class: 'hc-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Day'), h('th', {}, 'Time in'), h('th', {}, 'Time out'), h('th', {}, 'Break (min)'), h('th', {}, 'Hours'), h('th', {}, h('span', { class: 'k-sr' }, 'Clear')))),
      h('tbody', {}, ...rows))),
    h('div', { class: 'k-row hc-rowacts' }, copyMon, clearAll),
    totalsBox);
  return card;
}

function paintTotals() {
  const w = W();
  w.days.forEach((d, i) => { const m = shiftMinutes(d, S.step); dayCells[i]?.replaceChildren(m ? h('span', {}, h('b', {}, dec(m)), h('small', {}, hm(m))) : h('small', { class: 'k-muted' }, 'off')); });
  const T = totals(w, S.rule, S.step);
  const pay = w.rate > 0;
  totalsBox?.replaceChildren(
    h('div', { class: 'hc-big' }, h('small', {}, 'Total this week'), h('b', {}, `${dec(T.minutes)} h`), h('span', {}, `${hm(T.minutes)} hours:minutes`)),
    h('div', { class: 'hc-split' },
      h('div', {}, h('small', {}, 'Regular'), h('b', {}, dec(T.reg)), pay ? h('span', {}, money((T.reg / 60) * w.rate, S.cur)) : null),
      h('div', { class: T.ot ? 'ot' : '' }, h('small', {}, 'Overtime 1.5x'), h('b', {}, dec(T.ot)), pay ? h('span', {}, money((T.ot / 60) * w.rate * 1.5, S.cur)) : null),
      S.rule === 'california' ? h('div', { class: T.dt ? 'dt' : '' }, h('small', {}, 'Double time 2x'), h('b', {}, dec(T.dt)), pay ? h('span', {}, money((T.dt / 60) * w.rate * 2, S.cur)) : null) : null,
      h('div', { class: 'pay' }, h('small', {}, 'Gross pay'), h('b', {}, pay ? money(T.pay, S.cur) : '—'), pay ? null : h('span', {}, 'Add an hourly rate'))));
  paintCrew();
}

/* ---------- crew ---------- */
let crewBox: HTMLElement | null = null;
function crewBar(): HTMLElement {
  const tabs = h('div', { class: 'hc-crew', role: 'tablist', 'aria-label': 'Crew' },
    ...S.workers.map((w, i) => on(h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === S.active), class: 'hc-tab', 'data-i': i }, w.name || `Worker ${i + 1}`), 'click', () => { S.active = i; save(); render(); })),
    btn([icon('plus', 15), 'Add worker'], () => { S.workers.push({ name: '', rate: W().rate, days: blankWeek() }); S.active = S.workers.length - 1; save(); render(); }, 'sm'),
    S.workers.length > 1 ? btn(icon('trash', 15), () => { if (window.confirm(`Remove ${W().name || 'this worker'} from the crew?`)) { S.workers.splice(S.active, 1); S.active = Math.max(0, S.active - 1); save(); render(); } }, 'icon sm danger', { 'aria-label': 'Remove this worker' }) : null);
  return tabs;
}
function paintCrewNames() { document.querySelectorAll<HTMLElement>('.hc-tab').forEach((b) => { const i = +b.dataset.i!; b.textContent = S.workers[i]!.name || `Worker ${i + 1}`; }); }

function paintCrew() {
  if (!crewBox) return;
  if (S.workers.length < 2) { crewBox.hidden = true; return; }
  crewBox.hidden = false;
  let sum = 0, sumPay = 0, sumOt = 0;
  const rows = S.workers.map((w, i) => {
    const T = totals(w, S.rule, S.step); sum += T.minutes; sumPay += T.pay; sumOt += T.ot + T.dt;
    return h('tr', {}, h('td', {}, w.name || `Worker ${i + 1}`), h('td', {}, dec(T.reg)), h('td', {}, dec(T.ot + T.dt)), h('td', {}, dec(T.minutes)), h('td', {}, w.rate ? money(T.pay, S.cur) : '—'));
  });
  crewBox.replaceChildren(h('h2', {}, `Crew total: ${S.workers.length} people`),
    h('div', { class: 'hc-tablewrap' }, h('table', { class: 'hc-table hc-crewt' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Regular'), h('th', {}, 'Overtime'), h('th', {}, 'Total hours'), h('th', {}, 'Gross pay'))),
      h('tbody', {}, ...rows),
      h('tfoot', {}, h('tr', {}, h('th', {}, 'Crew'), h('td', {}, ''), h('td', {}, dec(sumOt)), h('td', {}, dec(sum)), h('td', {}, money(sumPay, S.cur)))))));
}

/* ---------- signatures, print, export ---------- */
const sigs: Record<string, string> = store.json<Record<string, string>>(KEY + '_sig', {});
function sigPad(key: string, label: string): HTMLElement {
  const c = h('canvas', { width: 600, height: 160, class: 'hc-sig', 'aria-label': `${label} signature pad` });
  const g = c.getContext('2d')!;
  const draw = () => { g.clearRect(0, 0, 600, 160); if (sigs[key]) { const i = new Image(); i.onload = () => g.drawImage(i, 0, 0); i.src = sigs[key]!; } };
  draw();
  let down = false;
  const pt = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (600 / r.width), (e.clientY - r.top) * (160 / r.height)] as const; };
  on(c, 'pointerdown', (e) => { const p = e as PointerEvent; down = true; c.setPointerCapture(p.pointerId); const [x, y] = pt(p); g.beginPath(); g.moveTo(x, y); g.lineWidth = 3; g.lineCap = 'round'; g.strokeStyle = '#fff'; });
  on(c, 'pointermove', (e) => { if (!down) return; const [x, y] = pt(e as PointerEvent); g.lineTo(x, y); g.stroke(); });
  on(c, 'pointerup', () => { down = false; sigs[key] = c.toDataURL('image/png'); store.set(KEY + '_sig', JSON.stringify(sigs)); });
  return h('div', { class: 'hc-sigbox' }, h('div', { class: 'hc-sigh' }, h('b', {}, label), btn('Clear', () => { delete sigs[key]; store.set(KEY + '_sig', JSON.stringify(sigs)); draw(); }, 'sm')), c);
}

function printSheet() {
  const old = document.getElementById('hc-print'); old?.remove();
  const list = S.workers.length > 1 && window.confirm('Print the whole crew? (Cancel prints only this worker.)') ? S.workers : [W()];
  const rule = RULES.find((r) => r[0] === S.rule)!;
  const sheet = (w: Worker) => {
    const T = totals(w, S.rule, S.step);
    return h('section', { class: 'hcp-sheet' },
      h('header', {}, h('h1', {}, 'Weekly Timesheet'), h('p', {}, `${w.name || 'Worker'}${S.project ? ` · ${S.project}` : ''} · Week of ${niceDate(S.week)}`)),
      h('table', {}, h('thead', {}, h('tr', {}, ...['Day', 'In', 'Out', 'Break', 'Hours'].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...w.days.map((d, i) => { const m = shiftMinutes(d, S.step); return h('tr', {}, h('td', {}, DAYS[i]!), h('td', {}, ampm(d.in)), h('td', {}, ampm(d.out)), h('td', {}, d.brk ? `${d.brk} min` : '—'), h('td', {}, m ? `${dec(m)} (${hm(m)})` : 'off')); }))),
      h('p', { class: 'hcp-sum' }, `Total ${dec(T.minutes)} h · Regular ${dec(T.reg)} · Overtime ${dec(T.ot)}${T.dt ? ` · Double time ${dec(T.dt)}` : ''}${w.rate ? ` · Rate ${money(w.rate, S.cur)}/h · Gross pay ${money(T.pay, S.cur)}` : ''}`),
      h('p', { class: 'hcp-rule' }, `Overtime rule: ${rule[1]}. ${S.step > 1 ? `Times rounded to the nearest ${S.step} minutes.` : ''}`),
      h('div', { class: 'hcp-signs' },
        h('div', {}, sigs.emp && list.length === 1 ? h('img', { src: sigs.emp, alt: '' }) : h('span', {}), h('p', {}, 'Employee signature and date')),
        h('div', {}, sigs.sup ? h('img', { src: sigs.sup, alt: '' }) : h('span', {}), h('p', {}, 'Supervisor signature and date'))),
      h('footer', {}, 'Made free with vynoriq.com/tools/hours-calculator'));
  };
  document.body.append(h('div', { id: 'hc-print' }, ...list.map(sheet)));
  window.print();
}

function exportCsv() {
  const rows: (string | number)[][] = [['Name', 'Project', 'Week of', 'Day', 'In', 'Out', 'Break (min)', 'Hours (decimal)', 'Hours (h:mm)']];
  for (const w of S.workers) {
    w.days.forEach((d, i) => { const m = shiftMinutes(d, S.step); rows.push([w.name, S.project, S.week, DAYS[i]!, d.in, d.out, d.brk || 0, dec(m), hm(m)]); });
    const T = totals(w, S.rule, S.step);
    rows.push([w.name, S.project, S.week, 'TOTAL', '', '', '', dec(T.minutes), hm(T.minutes)], [w.name, '', '', 'Regular / Overtime / Double', '', '', '', `${dec(T.reg)} / ${dec(T.ot)} / ${dec(T.dt)}`, w.rate ? `Gross ${money(T.pay, S.cur)}` : ''], []);
  }
  download(csv(rows), `timesheet-${S.week}.csv`, 'text/csv');
  toast('Saved. It opens in Excel and Google Sheets.');
}

async function share() {
  const w = W(), T = totals(w, S.rule, S.step);
  const lines = [`Timesheet: ${w.name || 'Worker'}${S.project ? ` (${S.project})` : ''}, week of ${niceDate(S.week)}`,
    ...w.days.map((d, i) => { const m = shiftMinutes(d, S.step); return m ? `${DAYS[i]!.slice(0, 3)}: ${ampm(d.in)} to ${ampm(d.out)}, break ${d.brk || 0}m = ${dec(m)} h` : ''; }).filter(Boolean),
    `Total ${dec(T.minutes)} h (regular ${dec(T.reg)}, overtime ${dec(T.ot + T.dt)})${w.rate ? `, gross ${money(T.pay, S.cur)}` : ''}`];
  const text = lines.join('\n');
  try { if (navigator.share) { await navigator.share({ title: 'Timesheet', text }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into WhatsApp, a text or an email.'); } catch { toast('Could not copy on this browser.', 'bad'); }
}

function sendCard(): HTMLElement {
  return h('section', { class: 'k-card hc-send', 'aria-labelledby': 'hc-s' },
    h('h2', { id: 'hc-s' }, 'Sign and send the timesheet'),
    h('div', { class: 'hc-set hc-set2' },
      field('Project or job site (optional)', inp({ type: 'text', placeholder: 'e.g. 42 Oak St remodel', maxlength: 80 }, () => S.project, (v) => { S.project = v; })),
      field('Week starting', inp({ type: 'date' }, () => S.week, (v) => { S.week = v || localToday(); })),
      field('Currency', sel([['$', '$ Dollar'], ['£', '£ Pound'], ['€', '€ Euro'], ['A$', 'A$ Australian'], ['C$', 'C$ Canadian'], ['R', 'R Rand'], ['₹', '₹ Rupee']], () => S.cur, (v) => { S.cur = v; }, 'Currency'))),
    h('div', { class: 'hc-sigs' }, sigPad('emp', 'Employee signs here'), sigPad('sup', 'Supervisor signs here')),
    h('div', { class: 'k-row hc-out' },
      btn([icon('print', 18), 'Print or save as PDF'], printSheet, 'primary'),
      btn([icon('download', 18), 'Excel / CSV'], exportCsv),
      btn([icon('copy', 18), 'Share by text or WhatsApp'], () => void share())),
    h('p', { class: 'k-muted k-small' }, 'Everything is saved on this device only. No account, nothing is sent to us.'));
}

/* ---------- minutes to decimal hours chart (what payroll uses) ---------- */
function chartCard(): HTMLElement {
  const cells = Array.from({ length: 60 }, (_, i) => i + 1).map((m) => h('li', {}, h('span', {}, `${m} min`), h('b', {}, (m / 60).toFixed(2))));
  return h('section', { class: 'k-card hc-chart', 'aria-labelledby': 'hc-c' },
    h('h2', { id: 'hc-c' }, 'Minutes to decimal hours chart'),
    h('p', { class: 'k-muted k-small' }, 'Payroll uses decimal hours. Divide the minutes by 60: 15 minutes is 0.25 hours, 30 minutes is 0.50 and 45 minutes is 0.75, so 7 hours 45 minutes is 7.75 hours.'),
    h('ol', { class: 'hc-grid' }, ...cells));
}

function render() {
  document.documentElement.classList.toggle('hc-bigmode', S.big);
  crewBox = h('section', { class: 'k-card hc-crewbox', 'aria-live': 'polite' });
  const big = on(h('label', { class: 'hc-bigsw' }, h('input', { type: 'checkbox', ...(S.big ? { checked: '' } : {}) }), 'Big buttons (gloves, sunlight)'), 'change', (e) => { S.big = (e.target as HTMLInputElement).checked; save(); render(); });
  mount(shell(META, { title: 'Hours Calculator: time card with breaks and overtime', lead: 'Work out hours between two times, add up a full week with lunch breaks, and get regular, overtime and gross pay in one place. Type or say "8 to 5, 30 min lunch", track a whole crew, sign the timesheet and print it, save a PDF or send it by text. Free, no sign-up, works offline.' },
    h('div', { class: 'hc-wrap' }, h('div', { class: 'hc-tools' },
      h('ul', { class: 'hc-free', 'aria-label': 'Always free' }, ...['100% free, no paid plan', 'No sign-up', 'Works offline', 'Overtime worked out for you', 'Data stays on your device'].map((x) => h('li', {}, icon('check', 14), x))),
      big), quickCard(), weekCard(), crewBox, sendCard(), chartCard())));
  paintTotals();
  noBlink();
}

// The site fades the page in once (#app>*:first-child). Every button redraws the tool, so stop that
// fade on redraws, or the whole screen blinks on each click.
let drawnOnce = false;
function noBlink() {
  const first = document.getElementById('app')?.firstElementChild as HTMLElement | null;
  if (drawnOnce && first) first.style.animation = 'none';
  drawnOnce = true;
}

render();
