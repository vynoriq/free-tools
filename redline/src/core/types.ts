/**
 * All markup geometry is stored in "page units": PDF points of the page as it is
 * displayed (rotation already applied), origin top-left, y going down.
 * That keeps shapes rigid when they are written back into the PDF.
 */
export type Pt = readonly [number, number];

export type Kind = 'cloud' | 'rect' | 'line' | 'arrow' | 'pen' | 'text' | 'stamp' | 'length' | 'area' | 'count'
  | 'ellipse' | 'polygon' | 'polyline' | 'highlight' | 'callout'
  | 'polylength' | 'perimeter' | 'angle' | 'symbol';
export const KINDS: readonly Kind[] = ['cloud', 'rect', 'arrow', 'line', 'pen', 'text', 'stamp', 'length', 'area', 'count',
  'ellipse', 'polygon', 'polyline', 'highlight', 'callout', 'polylength', 'perimeter', 'angle', 'symbol'];
export type CloudShape = 'rect' | 'ellipse' | 'poly';
export const ARCS = [{ v: 5, label: 'Small' }, { v: 9, label: 'Medium' }, { v: 15, label: 'Large' }] as const;
export const MEASURE_KINDS: readonly Kind[] = ['length', 'area', 'count', 'polylength', 'perimeter', 'angle'];
/** Plain lines: their length is shown for information and never counts in the take-off. */
export const LINE_KINDS: readonly Kind[] = ['line', 'arrow', 'polyline'];
/** Kinds drawn by clicking point after point (finish with double-click or Enter). */
export const MULTI_KINDS: readonly Kind[] = ['area', 'count', 'polygon', 'polyline', 'polylength', 'perimeter', 'angle'];
/** True when the markup is drawn click by click (including polygon clouds). */
export function isMulti(kind: Kind, cloud?: CloudShape): boolean {
  return MULTI_KINDS.includes(kind) || (kind === 'cloud' && cloud === 'poly');
}
/** Kinds that can take a tint fill. */
export const FILLABLE: readonly Kind[] = ['cloud', 'rect', 'ellipse', 'polygon', 'callout'];

export type Status = 'open' | 'incorporated' | 'void';
export const STATUSES: readonly Status[] = ['open', 'incorporated', 'void'];

export interface Markup {
  id: string;
  /** Number shown in the tag and the log. Unique within a project. */
  n: number;
  kind: Kind;
  /** 1-based page number. */
  page: number;
  /** cloud/rect/line/arrow/length: two points. pen: the stroke. area: polygon. count: the counted spots. text/stamp: one anchor. */
  pts: Pt[];
  /** For kinds 'text' and 'stamp': the words written on the drawing. */
  text?: string;
  /** What changed on site — goes into the markup log. */
  note: string;
  color: string;
  /** Line weight in points (default depends on the kind). */
  w?: number;
  /** Cloud outline: rectangle (default), ellipse or polygon. */
  cloud?: CloudShape;
  /** Cloud arc size in points (default 9). */
  arc?: number;
  /** Light tint inside closed shapes. */
  fill?: boolean;
  /** Dashed outline. */
  dash?: boolean;
  /** Take-off group, e.g. "Blockwork" or "Floor tiles". */
  group?: string;
  /** Height (for a length) or depth (for an area) in site millimetres: gives a wall area or a volume. */
  depth?: number;
  /** Cloud+ : a box cloud with a note box (text) joined by a leader; pts[2] is the note's top-left. */
  label?: boolean;
  /** 2.0: layer name ('' or missing = the default layer). */
  layer?: string;
  /** 2.0: 0.1 to 1 (missing = 1). */
  opacity?: number;
  /** 2.0: font size in points for text, callouts and Cloud+ notes (missing = 11). Stamps scale with it too. */
  fs?: number;
  /** 2.0: symbol id from the symbol library (kind 'symbol'). */
  symbol?: string;
  /** 2.0: locked markups cannot be moved, reshaped or deleted until unlocked. */
  locked?: boolean;
  /** 2.0: review comments under the markup. */
  replies?: Reply[];
  /** 2.1: print the length on the sheet (line, arrow and polyline only). */
  showLen?: boolean;
  /** 2.1: cutouts inside an area (each a polygon); their area is taken off. */
  holes?: Pt[][];
  /** 2.1: values for the project's own columns in the Markups list. */
  fields?: Record<string, string>;
  /** 2.1: sheet this markup links to (click it with Select to jump there). */
  link?: number;
  status: Status;
  author: string;
  /** ISO date (yyyy-mm-dd). */
  date: string;
  /** 'auto' when created by Find changes. */
  source: 'manual' | 'auto';
  /** Revision label the markup was made on (e.g. P01). */
  rev: string;
}

export interface Reply { author: string; date: string; text: string }

export type RateBasis = 'length' | 'area' | 'volume' | 'count';
export interface Rate { rate: number; basis: RateBasis }

export interface Layer { name: string; hidden?: boolean; locked?: boolean }
export interface Bookmark { name: string; page: number }
export type Units = 'metric' | 'imperial';

export interface PageSize { w: number; h: number }

export interface Project {
  app: 'vynoriq-redline';
  format: 1;
  drawing: string;
  rev: string;
  fileName: string;
  pages: PageSize[];
  markups: Markup[];
  /** Drawing scale per sheet: millimetres on site per PDF point. Key is the 1-based page number. */
  scales: Record<string, number>;
  /** 2.0: named layers (the default layer is not listed). */
  layers?: Layer[];
  /** 2.0: metric (mm, m, m²) or imperial (ft-in, ft²). */
  units?: Units;
  /** 2.0: the user's own bookmarks. */
  bookmarks?: Bookmark[];
  /** 2.1: markups the PDF already had were read into PlanMark (hide the originals, replace them on export). */
  imported?: boolean;
  /** 2.1: sheet names in a drawing set (index = page - 1). */
  sheets?: string[];
  /** 2.1: your own Markups list columns (names). */
  columns?: string[];
  /** 2.1: unit rate per take-off group; basis says which quantity it multiplies. */
  rates?: Record<string, Rate>;
  /** 2.1: currency label for costs, e.g. AED. */
  currency?: string;
  updated: string;
}

export const COLORS = ['#e5242b', '#1f6feb', '#0e9f6e', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#111827'] as const;

export const STAMPS = ['APPROVED', 'APPROVED AS NOTED', 'REVISE & RESUBMIT', 'REJECTED', 'AS BUILT', 'FOR INFORMATION', 'NOT FOR CONSTRUCTION'] as const;

export const WIDTHS = [{ v: 1, label: 'Thin' }, { v: 1.5, label: 'Medium' }, { v: 2.5, label: 'Bold' }, { v: 4, label: 'Heavy' }] as const;
export const TEXT_SIZES = [8, 9, 11, 14, 18, 24] as const;
export function strokeOf(m: { kind: Kind; w?: number }): number {
  return m.w ?? (m.kind === 'pen' ? 1.6 : m.kind === 'stamp' ? 2 : 1.4);
}
