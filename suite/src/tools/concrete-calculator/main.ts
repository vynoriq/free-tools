import { btn, field, h, icon, mount, on, shell, store, toast } from '../../kit/kit';
import { BAGS_METRIC, BAGS_US, fmt, M3_PER_YD3, MIX_KG_PER_M3, pieceM3, rebarGrid, total, FT3_PER_M3, type Piece, type Shape, type Units } from './core';
import './style.css';

const META = { name: 'Concrete Calculator', tagline: 'Yards, bags and cost for any pour', slug: 'concrete-calculator' };
const KEY = 'vy_concrete_v1';

interface State { units: Units; waste: number; cur: string; bagPrice: Record<string, number>; mixPrice: number; spacing: number; pieces: Piece[] }
const blank = (shape: Shape = 'slab'): Piece => ({ shape, name: '', qty: 1, a: 0, b: 0, c: 0, d: 0 });
const S: State = store.json<State>(KEY, {
  units: 'imperial', waste: 10, cur: '$', bagPrice: {}, mixPrice: 0, spacing: 12,
  pieces: [{ shape: 'slab', name: 'Patio', qty: 1, a: 10, b: 10, c: 4, d: 0 }],
});
if (!S.pieces.length) S.pieces.push(blank());

const SHAPES: [Shape, string][] = [['slab', 'Slab / patio'], ['footing', 'Footing'], ['wall', 'Wall'], ['column', 'Round column / post hole'], ['stairs', 'Stairs']];
const imp = () => S.units === 'imperial';
/** Field labels for each shape: [label, unit kind] where kind L = long (ft/m), S = short (in/mm), N = a count. */
const FIELDS: Record<Shape, [keyof Piece, string, 'L' | 'S' | 'N'][]> = {
  slab: [['a', 'Length', 'L'], ['b', 'Width', 'L'], ['c', 'Thickness', 'S']],
  footing: [['a', 'Length', 'L'], ['b', 'Width', 'L'], ['c', 'Depth', 'S']],
  wall: [['a', 'Length', 'L'], ['b', 'Height', 'L'], ['c', 'Thickness', 'S']],
  column: [['a', 'Diameter', 'S'], ['b', 'Height or depth', 'L']],
  stairs: [['a', 'Width', 'L'], ['b', 'Number of steps', 'N'], ['c', 'Rise per step', 'S'], ['d', 'Run (tread) per step', 'S']],
};
const unit = (k: 'L' | 'S' | 'N') => (k === 'N' ? '' : k === 'L' ? (imp() ? 'ft' : 'm') : imp() ? 'in' : 'mm');

const save = () => store.set(KEY, JSON.stringify(S));
let t = 0;
const later = () => { clearTimeout(t); t = window.setTimeout(() => { save(); paint(); }, 100); };

function num(get: () => number, put: (v: number) => void, attrs: Record<string, string | number> = {}): HTMLInputElement {
  const i = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', ...attrs });
  i.value = get() ? String(get()) : '';
  on(i, 'input', () => { put(Math.max(0, parseFloat(i.value) || 0)); later(); });
  return i;
}

/* ---------- the parts of the pour ---------- */
const pieceOut: HTMLElement[] = [];
function pieceCard(p: Piece, i: number): HTMLElement {
  const shapes = h('div', { class: 'k-seg cc-shapes', role: 'group', 'aria-label': 'Shape' },
    ...SHAPES.map(([s, l]) => on(h('button', { type: 'button', 'aria-pressed': String(p.shape === s) }, l), 'click', () => { p.shape = s; save(); render(); })));
  const name = h('input', { type: 'text', placeholder: 'Name, e.g. driveway', maxlength: 50, 'aria-label': 'Name of this part' }); name.value = p.name;
  on(name, 'input', () => { p.name = name.value; later(); });
  const out = h('div', { class: 'cc-pout', 'aria-live': 'polite' }); pieceOut[i] = out;
  return h('div', { class: 'cc-piece' },
    h('div', { class: 'cc-phead' }, h('span', { class: 'cc-num' }, String(i + 1)), name,
      S.pieces.length > 1 ? btn(icon('trash', 15), () => { S.pieces.splice(i, 1); save(); render(); }, 'icon sm danger', { 'aria-label': 'Remove this part' }) : null),
    shapes,
    h('div', { class: 'cc-fields' },
      ...FIELDS[p.shape].map(([k, l, kind]) => field(kind === 'N' ? l : `${l} (${unit(kind)})`, num(() => p[k] as number, (v) => { (p[k] as number) = v; }, { placeholder: '0' }))),
      field('How many', num(() => p.qty, (v) => { p.qty = Math.round(v); }, { step: 1, placeholder: '1' }))),
    p.shape === 'stairs' ? h('p', { class: 'k-muted k-small' }, 'Solid stairs poured on the ground. A typical step is a 7 in (180 mm) rise and an 11 in (280 mm) run.') : null,
    out);
}

/* ---------- results ---------- */
let resBox: HTMLElement | null = null, rebarBox: HTMLElement | null = null;
function paint() {
  S.pieces.forEach((p, i) => {
    const m3 = pieceM3(p, S.units);
    pieceOut[i]?.replaceChildren(m3 ? h('span', {}, 'This part: ', h('b', {}, imp() ? `${fmt(m3 / M3_PER_YD3)} yd³` : `${fmt(m3)} m³`), imp() ? ` · ${fmt(m3 * FT3_PER_M3)} ft³` : '') : h('span', { class: 'k-muted' }, 'Enter the sizes to see this part.'));
  });
  const R = total(S.pieces, S.units, S.waste);
  const bagDefs = imp() ? BAGS_US.map((b) => b.id) : BAGS_METRIC.map((b) => b.id);
  const mixUnit = imp() ? 'yd³' : 'm³';
  const mixQty = imp() ? R.yd3 : R.withWaste;
  resBox?.replaceChildren(
    h('div', { class: 'cc-big' },
      h('small', {}, `Concrete needed${S.waste ? ` (with ${S.waste}% extra)` : ''}`),
      h('b', {}, imp() ? `${fmt(R.yd3)} cubic yards` : `${fmt(R.withWaste)} m³`),
      h('span', {}, imp() ? `${fmt(R.ft3, 1)} cubic feet · ${fmt(R.withWaste)} m³` : `${fmt(R.withWaste * FT3_PER_M3 / 27)} cubic yards`),
      h('span', { class: 'cc-weight' }, weightText(R))),
    h('div', { class: 'cc-bags' },
      ...R.bags.map((b, i) => {
        const id = bagDefs[i]!, price = S.bagPrice[id] || 0;
        const pi = num(() => S.bagPrice[id] || 0, (v) => { S.bagPrice[id] = v; }, { placeholder: 'Price', 'aria-label': `Price per ${b.label}` });
        return h('div', { class: 'cc-bag' }, h('small', {}, b.label + 's'), h('b', {}, b.count.toLocaleString('en-US')),
          h('label', { class: 'cc-price' }, S.cur, pi, h('span', {}, 'each')),
          price ? h('em', {}, `= ${S.cur}${fmt(price * b.count)}`) : null);
      }),
      h('div', { class: 'cc-bag mix' }, h('small', {}, 'Ready-mix truck'), h('b', {}, `${fmt(mixQty)} ${mixUnit}`),
        h('label', { class: 'cc-price' }, S.cur, num(() => S.mixPrice, (v) => { S.mixPrice = v; }, { placeholder: 'Price', 'aria-label': `Ready-mix price per ${mixUnit}` }), h('span', {}, `per ${mixUnit}`)),
        S.mixPrice ? h('em', {}, `= ${S.cur}${fmt(S.mixPrice * mixQty)}`) : null)),
    h('p', { class: 'k-muted k-small' }, imp()
      ? 'Bags: one 80 lb bag of pre-mixed concrete makes about 0.60 cubic feet, a 60 lb bag 0.45 and a 40 lb bag 0.30. Bigger jobs (over about 1 cubic yard) are usually cheaper as ready-mix.'
      : `Bags: about ${fmt(25 / MIX_KG_PER_M3, 4)} m³ per 25 kg bag of pre-mixed concrete. Bigger jobs (over about 1 m³) are usually cheaper as ready-mix.`));
  // rebar for slabs
  const slabs = S.pieces.filter((p) => p.shape === 'slab');
  if (rebarBox) {
    rebarBox.hidden = !slabs.length;
    let bars = 0, len = 0; for (const p of slabs) { const g = rebarGrid(p, S.units, S.spacing); bars += g.bars; len += g.length; }
    const out = rebarBox.querySelector('.cc-rout');
    out?.replaceChildren(h('b', {}, `${bars} bars`), h('span', {}, ` · ${fmt(len, 0)} ${imp() ? 'ft' : 'm'} of rebar in total`),
      h('small', {}, imp() ? ` (about ${Math.ceil(len / 20)} sticks of 20 ft, before laps)` : ` (about ${Math.ceil(len / 12)} bars of 12 m, before laps)`));
  }
}

function settingsCard(): HTMLElement {
  const waste = h('div', { class: 'k-seg', role: 'group', 'aria-label': 'Extra for waste' },
    ...[0, 5, 10, 15].map((w) => on(h('button', { type: 'button', 'aria-pressed': String(S.waste === w) }, `${w}%`), 'click', () => { S.waste = w; save(); render(); })));
  const cur = h('select', { 'aria-label': 'Currency' }, ...['$', '£', '€', 'A$', 'C$', 'R', '₹'].map((c) => h('option', { value: c }, c)));
  cur.value = S.cur; on(cur, 'change', () => { S.cur = cur.value; save(); render(); });
  return h('div', { class: 'cc-set' },
    h('div', { class: 'k-field' }, h('label', {}, 'Extra for waste and spills'), waste, h('small', {}, '10% is normal; 5% for a careful pour on a flat base.')),
    field('Currency', cur));
}

function rebarCard(): HTMLElement {
  rebarBox = h('section', { class: 'k-card cc-rebar', 'aria-labelledby': 'cc-r' },
    h('h2', { id: 'cc-r' }, 'Rebar grid for your slabs'),
    h('div', { class: 'cc-rrow' }, field(`Bar spacing (${imp() ? 'in' : 'mm'})`, num(() => S.spacing, (v) => { S.spacing = v; }, { placeholder: imp() ? '12' : '300' })),
      h('div', { class: 'cc-rout', 'aria-live': 'polite' })),
    h('p', { class: 'k-muted k-small' }, 'Bars both ways, starting 3 in (75 mm) in from the edges. Add about 10% for laps and cut ends. Ask your engineer for the right bar size and spacing.'));
  return rebarBox;
}

function chartCard(): HTMLElement {
  const rows = imp()
    ? [['1 cubic yard', '45', '60', '90'], ['1/2 cubic yard', '23', '30', '45'], ['10 x 10 ft slab, 4 in', '56', '75', '112'], ['10 x 10 ft slab, 6 in', '84', '112', '167']]
    : [['1 m³', '86', '107', ''], ['0.5 m³', '43', '54', ''], ['3 x 3 m slab, 100 mm', '77', '96', '']];
  const head = imp() ? ['', '80 lb bags', '60 lb bags', '40 lb bags'] : ['', '25 kg bags', '20 kg bags'];
  return h('section', { class: 'k-card cc-chart', 'aria-labelledby': 'cc-c' },
    h('h2', { id: 'cc-c' }, imp() ? 'How many bags of concrete in a yard?' : 'How many bags of concrete in a cubic metre?'),
    h('div', { class: 'cc-tablewrap' }, h('table', { class: 'cc-table' },
      h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))),
      h('tbody', {}, ...rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r[0]!), ...r.slice(1, head.length).map((x) => h('td', {}, x))))))),
    h('p', { class: 'k-muted k-small' }, 'Without extra for waste. 1 cubic yard = 27 cubic feet = 0.76 m³.'));
}

/* ---------- print and share ---------- */
function summaryLines(): string[] {
  const R = total(S.pieces, S.units, S.waste);
  const L = S.pieces.map((p, i) => {
    const m3 = pieceM3(p, S.units); const f = FIELDS[p.shape].map(([k, l, kind]) => `${l.toLowerCase()} ${p[k]}${unit(kind) ? ' ' + unit(kind) : ''}`).join(', ');
    return `${i + 1}. ${p.name || SHAPES.find((s) => s[0] === p.shape)![1]}${p.qty > 1 ? ` x${p.qty}` : ''}: ${f} = ${imp() ? `${fmt(m3 / M3_PER_YD3)} yd³` : `${fmt(m3)} m³`}`;
  });
  return [...L, `Total with ${S.waste}% extra: ${imp() ? `${fmt(R.yd3)} cubic yards (${fmt(R.ft3, 1)} ft³)` : `${fmt(R.withWaste)} m³`}`, weightText(R), `Bags: ${R.bags.map((b) => `${b.count} x ${b.label}`).join(', ')}`];
}
function weightText(R: { kg: number; lb: number }): string {
  return imp() ? `Weighs about ${fmt(R.lb / 2000, 1)} US tons (${Math.round(R.lb).toLocaleString('en-US')} lb)` : `Weighs about ${fmt(R.kg / 1000, 1)} tonnes (${Math.round(R.kg).toLocaleString('en-GB')} kg)`;
}
function fillPrint() {
  document.getElementById('cc-print')?.remove();
  document.body.append(h('div', { id: 'cc-print' }, h('h1', {}, 'Concrete estimate'), ...summaryLines().map((l) => h('p', {}, l)), h('footer', {}, 'Made free with vynoriq.com/tools/concrete-calculator')));
}
function printIt() {
  fillPrint();
  window.print();
}
// Ctrl+P or the browser menu also prints the estimate, not a blank page.
window.addEventListener('beforeprint', fillPrint);
async function share() {
  const text = ['Concrete estimate', ...summaryLines()].join('\n');
  try { if (navigator.share) { await navigator.share({ title: 'Concrete estimate', text }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a text, WhatsApp or an email to your supplier.'); } catch { toast('Could not copy on this browser.', 'bad'); }
}

function render() {
  pieceOut.length = 0;
  const units = h('div', { class: 'k-seg cc-units', role: 'group', 'aria-label': 'Units' },
    ...([['imperial', 'Feet and inches'], ['metric', 'Metres and mm']] as [Units, string][]).map(([u, l]) => on(h('button', { type: 'button', 'aria-pressed': String(S.units === u) }, l), 'click', () => {
      if (S.units !== u) { S.units = u; S.spacing = u === 'imperial' ? 12 : 300; S.pieces = [blank()]; save(); render(); toast(u === 'imperial' ? 'Feet and inches. Sizes cleared.' : 'Metres and millimetres. Sizes cleared.'); }
    })));
  resBox = h('div', { class: 'cc-res', 'aria-live': 'polite' });
  mount(shell(META, { title: 'Concrete Calculator: yards, bags and cost', lead: 'Work out how much concrete you need for a slab, patio, driveway, footing, wall, post holes or stairs. Add every part of the job to one list and get cubic yards or m³, the number of 40, 60 or 80 lb bags, the weight, the cost and a rebar grid. Free, no sign-up, works offline.' },
    h('div', { class: 'cc-wrap' },
      h('div', { class: 'cc-tools' },
        h('ul', { class: 'cc-free', 'aria-label': 'Always free' }, ...['100% free, no paid plan', 'No sign-up', 'Works offline', 'Feet or metres', 'Bags and cost included'].map((x) => h('li', {}, icon('check', 14), x))),
        units),
      h('section', { class: 'k-card', 'aria-labelledby': 'cc-p' },
        h('h2', { id: 'cc-p' }, 'Your pour'),
        h('div', { class: 'cc-pieces' }, ...S.pieces.map(pieceCard)),
        h('div', { class: 'k-row cc-add' },
          btn([icon('plus', 16), 'Add another part'], () => { S.pieces.push(blank()); save(); render(); }),
          h('span', { class: 'k-muted k-small' }, 'For example a driveway plus 6 fence post holes, all in one total.'))),
      h('section', { class: 'k-card', 'aria-labelledby': 'cc-t' },
        h('div', { class: 'cc-head' }, h('h2', { id: 'cc-t' }, 'What to order'), settingsCard()),
        resBox,
        h('div', { class: 'k-row cc-out' },
          btn([icon('print', 18), 'Print or save as PDF'], printIt, 'primary'),
          btn([icon('copy', 18), 'Send to your supplier'], () => void share()))),
      rebarCard(),
      chartCard())));
  paint();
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
