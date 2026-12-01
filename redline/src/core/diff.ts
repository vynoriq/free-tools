/**
 * Find changes between two renders of the same sheet.
 * Works on grayscale pixels (0 = black, 255 = white) of equal size.
 * No AI service is called: it is a pixel comparison grouped into regions,
 * which is what a reviewer needs to know where to look.
 */
export interface Region { x: number; y: number; w: number; h: number; pixels: number }

export interface DiffOptions {
  /** Grey-level difference that counts as a changed pixel. */
  threshold?: number;
  /** Cell size in pixels for grouping. */
  cell?: number;
  /** Changed pixels needed for a cell to count. */
  minPixels?: number;
  /** Cells to join across gaps (merges nearby edits into one cloud). */
  join?: number;
  /** Regions smaller than this many changed pixels are noise. */
  minRegion?: number;
  /** Never return more than this many regions (largest first). */
  maxRegions?: number;
  /** Ignore a band this many pixels wide round the sheet edge (border/frame jitter). */
  margin?: number;
}

export function toGray(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    const a = (rgba[j + 3] ?? 255) / 255;
    const lum = 0.299 * (rgba[j] ?? 255) + 0.587 * (rgba[j + 1] ?? 255) + 0.114 * (rgba[j + 2] ?? 255);
    g[i] = Math.round(lum * a + 255 * (1 - a));
  }
  return g;
}

/** Thicken dark strokes by one pixel so 1px shifts from anti-aliasing do not count. */
function darkest3(g: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(g.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = 255;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          const v = g[yy * w + xx]!; if (v < m) m = v;
        }
      }
      out[y * w + x] = m;
    }
  }
  return out;
}

export function findChanges(a: Uint8Array, b: Uint8Array, w: number, h: number, opt: DiffOptions = {}): Region[] {
  if (a.length !== w * h || b.length !== w * h) throw new Error('Images must be the same size');
  const threshold = opt.threshold ?? 60, cell = opt.cell ?? 8, minPixels = opt.minPixels ?? 3;
  const join = opt.join ?? 3, minRegion = opt.minRegion ?? 12, maxRegions = opt.maxRegions ?? 40, margin = opt.margin ?? 0;

  // A pixel changed if it is dark in one image and nothing dark is near it in the other.
  const A3 = darkest3(a, w, h), B3 = darkest3(b, w, h);
  const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
  const counts = new Uint32Array(cw * ch);
  for (let y = margin; y < h - margin; y++) {
    for (let x = margin; x < w - margin; x++) {
      const i = y * w + x;
      const added = B3[i]! + threshold < 255 && a[i]! - b[i]! > threshold && A3[i]! - b[i]! > threshold;
      const removed = A3[i]! + threshold < 255 && b[i]! - a[i]! > threshold && B3[i]! - a[i]! > threshold;
      if (added || removed) counts[((y / cell) | 0) * cw + ((x / cell) | 0)]!++;
    }
  }

  const on = new Uint8Array(cw * ch);
  for (let i = 0; i < on.length; i++) on[i] = counts[i]! >= minPixels ? 1 : 0;

  // Connected components, allowing gaps of `join` cells.
  const seen = new Uint8Array(cw * ch);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || seen[start]) continue;
    seen[start] = 1; stack.push(start);
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, px = 0;
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % cw, cy = (c / cw) | 0;
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy); px += counts[c]!;
      for (let dy = -join; dy <= join; dy++) {
        const ny = cy + dy; if (ny < 0 || ny >= ch) continue;
        for (let dx = -join; dx <= join; dx++) {
          const nx = cx + dx; if (nx < 0 || nx >= cw) continue;
          const k = ny * cw + nx;
          if (on[k] && !seen[k]) { seen[k] = 1; stack.push(k); }
        }
      }
    }
    if (px < minRegion) continue;
    const rx = x0 * cell, ry = y0 * cell;
    regions.push({ x: rx, y: ry, w: Math.min(w, (x1 + 1) * cell) - rx, h: Math.min(h, (y1 + 1) * cell) - ry, pixels: px });
  }
  regions.sort((p, q) => q.pixels - p.pixels);
  return mergeOverlaps(regions.slice(0, maxRegions), cell);
}

/** Merge regions whose padded boxes overlap, so one edit gets one cloud. */
export function mergeOverlaps(rs: Region[], pad = 0): Region[] {
  const out = rs.map((r) => ({ ...r }));
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const p = out[i]!, q = out[j]!;
        if (p.x - pad < q.x + q.w && q.x - pad < p.x + p.w && p.y - pad < q.y + q.h && q.y - pad < p.y + p.h) {
          const x = Math.min(p.x, q.x), y = Math.min(p.y, q.y);
          out[i] = { x, y, w: Math.max(p.x + p.w, q.x + q.w) - x, h: Math.max(p.y + p.h, q.y + q.h) - y, pixels: p.pixels + q.pixels };
          out.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return out;
}

/**
 * 2.0 Overlay compare: one picture of both revisions. Ink only in the old sheet is red,
 * ink only in the new sheet is blue, ink in both is grey. Same 1-pixel tolerance as Find changes.
 */
export function overlayRgba(oldG: Uint8Array, newG: Uint8Array, w: number, h: number, threshold = 160): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  const near = (g: Uint8Array, x: number, y: number) => {
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) if (g[j * w + i]! < threshold) return true;
    return false;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x, a = oldG[k]! < threshold, b = newG[k]! < threshold, o = k * 4;
      let r = 255, g = 255, bl = 255;
      if (a && !near(newG, x, y)) { r = 229; g = 36; bl = 43; }
      else if (b && !near(oldG, x, y)) { r = 31; g = 111; bl = 235; }
      else if (a || b) { const v = Math.min(oldG[k]!, newG[k]!); r = g = bl = Math.round(120 + v * 0.45); }
      out[o] = r; out[o + 1] = g; out[o + 2] = bl; out[o + 3] = 255;
    }
  }
  return out;
}
