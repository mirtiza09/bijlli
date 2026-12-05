import sharp from "sharp";
import type { RedactBox } from "./pii";

/**
 * Finds 1D barcodes locally, without the model: areas of dense vertical
 * stripes, where the image changes sharply from left to right but hardly
 * from top to bottom. Bills print the account or reference number in them,
 * so they are blacked out whole.
 *
 * The image is scanned in 8 px cells at 1000 px wide. A cell is "stripy"
 * when its horizontal contrast is high and at least three times its
 * vertical contrast (text has both). Stripy cells that touch form a region.
 * A region is a barcode when it is at least 6 × 3 cells, mostly stripy, and
 * six times more contrasty across than down as a whole.
 */

const WIDTH = 1000;
const CELL = 8;
const MIN_DX = 18; // mean |Δx| per pixel in a cell
const RATIO = 3;
const MIN_W_CELLS = 6;
const MIN_H_CELLS = 3;
const MIN_REGION_RATIO = 6; // whole region: horizontal contrast vs vertical
const MIN_DENSITY = 0.6; // share of the region's cells that are stripy

export async function findBarcodes(image: Buffer): Promise<RedactBox[]> {
  const { data, info } = await sharp(image, { failOn: "error" })
    .rotate()
    .resize({ width: WIDTH })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const cw = Math.floor(w / CELL);
  const ch = Math.floor(h / CELL);
  const dx = new Float64Array(cw * ch);
  const dy = new Float64Array(cw * ch);
  for (let y = 0; y < ch * CELL - 1; y++) {
    const row = y * w;
    const cy = Math.floor(y / CELL) * cw;
    for (let x = 0; x < cw * CELL - 1; x++) {
      const p = data[row + x];
      const c = cy + Math.floor(x / CELL);
      dx[c] += Math.abs(data[row + x + 1] - p);
      dy[c] += Math.abs(data[row + w + x] - p);
    }
  }
  const stripy = new Uint8Array(cw * ch);
  for (let i = 0; i < stripy.length; i++) {
    const mx = dx[i] / (CELL * CELL);
    if (mx >= MIN_DX && dx[i] >= RATIO * dy[i]) stripy[i] = 1;
  }
  // Close one-cell gaps along each row (wide bars or quiet columns inside a code).
  for (let y = 0; y < ch; y++) {
    for (let x = 1; x < cw - 1; x++) {
      const i = y * cw + x;
      if (!stripy[i] && stripy[i - 1] && stripy[i + 1]) stripy[i] = 2;
    }
  }

  const seen = new Uint8Array(cw * ch);
  const out: RedactBox[] = [];
  for (let start = 0; start < stripy.length; start++) {
    if (!stripy[start] || seen[start]) continue;
    let x0 = cw, y0 = ch, x1 = 0, y1 = 0;
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % cw;
      const y = (i - x) / cw;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const j = ny * cw + nx;
        if (stripy[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (x1 - x0 + 1 < MIN_W_CELLS || y1 - y0 + 1 < MIN_H_CELLS) continue;
    // A real code is nearly solid stripes with almost no vertical change; text, tables and
    // logos that happen to pass the cell test are patchy and change both ways.
    let sx = 0, sy = 0, solid = 0;
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        const k = yy * cw + xx;
        sx += dx[k];
        sy += dy[k];
        if (stripy[k] === 1) solid++;
      }
    }
    const cells = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (sx < MIN_REGION_RATIO * sy || solid < MIN_DENSITY * cells) continue;
    // One cell of margin all round, since edge cells are only partly stripy.
    const left = Math.max(0, (x0 - 1) * CELL) / w;
    const top = Math.max(0, (y0 - 1) * CELL) / h;
    const right = Math.min(w, (x1 + 2) * CELL) / w;
    const bottom = Math.min(h, (y1 + 2) * CELL) / h;
    out.push({ x: r(left), y: r(top), w: r(right - left), h: r(bottom - top) });
  }
  return out;
}

const r = (n: number) => Math.round(n * 100_000) / 100_000;
