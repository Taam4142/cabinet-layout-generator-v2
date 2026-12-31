/**
 * The size of the plate on the drawing (pure): its height at the left, its width below, in the look of the row heights
 * (rows.ts). Engineer, 2026-12-31: everywhere, on the screen, on paper and in the DXF.
 * mm of the plate, from its top left corner. MUST match _plate_dims in service/dxf_build.py.
 */
import type { LayoutModel } from "./types";

/** The room they need, left of the plate and under it. */
export const PLATE_DIMS_LEFT_MM = 46, PLATE_DIMS_BELOW_MM = 30;
/** How far from the plate the line is, where the thin lines beside it end, and the air between the line and its number. */
const LINE = 24, END = 28, AIR = 4;

/** On a sheet larger than 1:5 (cabinetPages.ts) the sizes beside the plate are as large on the paper as at 1:5. */
export const dimSize = (n: number): number => Math.min(1, n / 5);

export interface PlateDim {
  value: number;
  lines: { x1: number; y1: number; x2: number; y2: number }[];
  /** The tips of the arrows, and the direction in which each one gets wider. */
  tips: { x: number; y: number; dx: number; dy: number }[];
  /** The middle of the line that the number stands on. `turn` as in SVG: -90 reads from bottom to top. */
  text: { x: number; y: number; turn: number };
}

/** A plate without a height or a width is a mistake in the list. There is nothing to measure then. */
export function plateDims({ plate: { width_mm: w, height_mm: h } }: LayoutModel, size = 1): PlateDim[] {
  const [line, end, air] = [LINE, END, AIR].map((mm) => +(mm * size).toFixed(2)), l = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });
  const height: PlateDim = {
    value: h, lines: [l(0, 0, -end, 0), l(0, h, -end, h), l(-line, 0, -line, h)],
    tips: [{ x: -line, y: 0, dx: 0, dy: 1 }, { x: -line, y: h, dx: 0, dy: -1 }], text: { x: -line - air, y: h / 2, turn: -90 },
  };
  const width: PlateDim = {
    value: w, lines: [l(0, h, 0, h + end), l(w, h, w, h + end), l(0, h + line, w, h + line)],
    tips: [{ x: 0, y: h + line, dx: 1, dy: 0 }, { x: w, y: h + line, dx: -1, dy: 0 }], text: { x: w / 2, y: h + line - air, turn: 0 },
  };
  return w > 0 && h > 0 ? [height, width] : [];
}
