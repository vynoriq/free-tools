export interface Preset { id: string; label: string; w: number; h: number; note: string }

/** Photo sizes in millimetres. Always check the latest rule with the office before you print. */
export const PRESETS: Preset[] = [
  { id: 'pk', label: 'Pakistan passport / NADRA', w: 35, h: 45, note: 'White background, face straight, no glasses.' },
  { id: 'ae', label: 'UAE visa / Emirates ID', w: 43, h: 55, note: 'White background, face about 70–80% of the height.' },
  { id: 'sa', label: 'Saudi visa', w: 40, h: 60, note: 'White background, no glasses.' },
  { id: 'qa', label: 'Qatar visa / QID', w: 38, h: 48, note: 'Plain light background.' },
  { id: 'uk', label: 'UK passport', w: 35, h: 45, note: 'Light grey or cream background, no glasses.' },
  { id: 'eu', label: 'Schengen visa', w: 35, h: 45, note: 'Light background, face 32–36 mm tall.' },
  { id: 'us', label: 'USA passport / visa (2×2 in)', w: 51, h: 51, note: 'White background, head 25–35 mm.' },
  { id: 'in', label: 'India visa (2×2 in)', w: 51, h: 51, note: 'White background.' },
  { id: 'ca', label: 'Canada passport', w: 50, h: 70, note: 'White or light background, face 31–36 mm.' },
];

export const DPI = 300;
export const mmToPx = (mm: number, dpi = DPI) => Math.round((mm / 25.4) * dpi);

/** Where to put copies of a w×h photo on a sheet (all in px), with a gap between them. */
export function sheetLayout(pw: number, ph: number, sw: number, sh: number, gap: number): { x: number; y: number }[] {
  const cols = Math.floor((sw - gap) / (pw + gap)), rows = Math.floor((sh - gap) / (ph + gap));
  if (cols < 1 || rows < 1) return [];
  const ox = Math.round((sw - (cols * pw + (cols - 1) * gap)) / 2), oy = Math.round((sh - (rows * ph + (rows - 1) * gap)) / 2);
  const out: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: ox + c * (pw + gap), y: oy + r * (ph + gap) });
  return out;
}

/** Best of portrait or landscape 4×6 in for this photo: the one that fits more copies. */
export function bestSheet(pw: number, ph: number, gap: number) {
  const a = { w: mmToPx(152.4), h: mmToPx(101.6) }, b = { w: mmToPx(101.6), h: mmToPx(152.4) };
  const la = sheetLayout(pw, ph, a.w, a.h, gap), lb = sheetLayout(pw, ph, b.w, b.h, gap);
  return la.length >= lb.length ? { ...a, spots: la } : { ...b, spots: lb };
}
