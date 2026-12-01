import { type CloudShape, type Markup } from './types';
import { SYMBOLS } from './symbols';

/**
 * 2.0 Tool Chest: saved tools with their look and settings. Click one and the next markup you draw
 * uses it. Saved in the browser; can be exported and shared as a small JSON file.
 */
export interface ChestProps {
  color?: string; w?: number; fill?: boolean; dash?: boolean; arc?: number; cloud?: CloudShape;
  opacity?: number; fs?: number; text?: string; symbol?: string; group?: string; depth?: number; label?: boolean;
}
export interface ChestItem { id: string; name: string; tool: string; props: ChestProps }

/** Tools a chest item may start (the toolbar names). */
export const CHEST_TOOLS = ['cloud', 'cloud-oval', 'cloud-free', 'cloud-plus', 'callout', 'rect', 'ellipse', 'polygon', 'arrow', 'line',
  'polyline', 'pen', 'highlight', 'text', 'stamp', 'symbol', 'length', 'polylength', 'area', 'perimeter', 'count', 'angle'] as const;

/** Ready-made take-off and review tools, so the chest is useful before anything is saved. */
export const BUILTIN_CHEST: readonly ChestItem[] = [
  { id: 'b-wall', name: 'Blockwork wall (3 m high)', tool: 'polylength', props: { color: '#d97706', w: 2.5, group: 'Blockwork', depth: 3000 } },
  { id: 'b-slab', name: 'Floor slab (150 mm)', tool: 'area', props: { color: '#1f6feb', group: 'Concrete slab', depth: 150 } },
  { id: 'b-tiles', name: 'Floor tiles', tool: 'area', props: { color: '#0891b2', group: 'Floor tiles' } },
  { id: 'b-skirting', name: 'Skirting', tool: 'perimeter', props: { color: '#7c3aed', group: 'Skirting' } },
  { id: 'b-doors', name: 'Doors', tool: 'count', props: { color: '#0e9f6e', group: 'Doors' } },
  { id: 'b-lights', name: 'Light fittings', tool: 'count', props: { color: '#db2777', group: 'Light fittings' } },
  { id: 'b-query', name: 'Query cloud', tool: 'cloud-plus', props: { color: '#d97706', label: true, text: 'QUERY: ' } },
  { id: 'b-clash', name: 'Clash cloud (dashed)', tool: 'cloud', props: { color: '#e5242b', dash: true, w: 2.5, arc: 15 } },
  { id: 'b-hl', name: 'Yellow highlight', tool: 'highlight', props: { color: '#f5d90a' } },
];

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function cleanProps(v: unknown): ChestProps {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const p: ChestProps = {};
  if (/^#[0-9a-f]{6}$/i.test(str(o.color))) p.color = str(o.color);
  if (isNum(o.w) && o.w > 0 && o.w <= 12) p.w = o.w;
  if (o.fill === true) p.fill = true;
  if (o.dash === true) p.dash = true;
  if (isNum(o.arc) && o.arc >= 2 && o.arc <= 40) p.arc = o.arc;
  if (o.cloud === 'rect' || o.cloud === 'ellipse' || o.cloud === 'poly') p.cloud = o.cloud;
  if (isNum(o.opacity) && o.opacity >= 0.1 && o.opacity <= 1) p.opacity = o.opacity;
  if (isNum(o.fs) && o.fs >= 4 && o.fs <= 72) p.fs = o.fs;
  if (str(o.text)) p.text = str(o.text).slice(0, 400);
  if (SYMBOLS.some((x) => x.id === o.symbol)) p.symbol = str(o.symbol);
  if (str(o.group).trim()) p.group = str(o.group).trim().slice(0, 60);
  if (isNum(o.depth) && o.depth > 0 && o.depth < 1e6) p.depth = o.depth;
  if (o.label === true) p.label = true;
  return p;
}

/** Read a chest (saved list or an imported file). Unknown or broken items are skipped. */
export function parseChest(json: string): ChestItem[] {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error('This is not a PlanMark Tool Chest file (not valid JSON).'); }
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { tools?: unknown }).tools) ? (raw as { tools: unknown[] }).tools : null;
  if (!list) throw new Error('This is not a PlanMark Tool Chest file.');
  const out: ChestItem[] = [];
  for (const x of list) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (!(CHEST_TOOLS as readonly string[]).includes(str(o.tool))) continue;
    out.push({ id: str(o.id) || Math.random().toString(36).slice(2, 10), name: str(o.name).trim().slice(0, 60) || 'My tool', tool: str(o.tool), props: cleanProps(o.props) });
  }
  return out.slice(0, 200);
}

export function chestFile(items: readonly ChestItem[]): string {
  return JSON.stringify({ app: 'vynoriq-planmark-chest', format: 1, tools: items }, null, 1);
}

/** The toolbar tool that draws a markup like this one. */
export function toolFor(m: Markup): string {
  if (m.kind === 'cloud') return m.label ? 'cloud-plus' : m.cloud === 'ellipse' ? 'cloud-oval' : m.cloud === 'poly' ? 'cloud-free' : 'cloud';
  return m.kind;
}

/** Save a drawn markup as a reusable tool (its look, wording, symbol and take-off settings). */
export function chestFromMarkup(m: Markup, name: string): ChestItem {
  return {
    id: Math.random().toString(36).slice(2, 10), name: name.trim().slice(0, 60) || 'My tool', tool: toolFor(m),
    props: cleanProps({ color: m.color, w: m.w, fill: m.fill, dash: m.dash, arc: m.arc, cloud: m.cloud, opacity: m.opacity, fs: m.fs,
      text: m.kind === 'stamp' || m.kind === 'text' || m.kind === 'callout' || m.kind === 'symbol' || m.label ? m.text : undefined,
      symbol: m.symbol, group: m.group, depth: m.depth, label: m.label }),
  };
}
