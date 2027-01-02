/**
 * Rows = the device bands between consecutive horizontal wire ducts (Ref 05 §4).
 * Pure + testable. The editor shows each row's height as a dimension outside the
 * plate and lets you edit it; editing shifts the duct below (and everything below
 * it) so the other rows keep their size and the plate grows/shrinks at that row.
 */
import type { LayoutModel, Duct, Group, Library, LibItem, Element } from "./types";
import { rotatedFootprint } from "./geometry";
import { libItemSize } from "./resolve";
import { railOffsetWithinFootprint } from "./align";
import { groupLayout } from "./sets";
import { onUprightRail } from "./rails";
import { isUpright, railsOnLine } from "./railShape";

/** Margin (mm) reserved outside the plate for the row-dimension stack. */
export const ROW_DIM_MARGIN_MM = 90;
/** Where the dimension line sits, measured from the plate's right edge. */
const DIM_LINE_OFFSET_MM = 40;
/** The number and the arrows of every size beside the plate (these, and plateDims.ts). */
export const DIM_TEXT_MM = 16, DIM_ARROW_MM = { long: 7, wide: 4 };

/** Geometry for one row's dimension annotation (right margin), in plate mm coords. */
export interface RowDim {
  index: number;     // row index (for click-to-edit)
  value: number;     // the height shown
  plateRightX: number; // plate right edge (extension lines start here)
  dimX: number;      // x of the vertical dimension line
  extEndX: number;   // extension-line overshoot past the dim line
  textX: number;     // text anchor x
  topY: number;
  bottomY: number;
  midY: number;
}

/** Dimension specs for every row, for the editor + exports to draw consistently. `size`: see plateDims.ts. */
export function rowDims(model: LayoutModel, size = 1): RowDim[] {
  const W = model.plate.width_mm;
  const dimX = W + DIM_LINE_OFFSET_MM * size;
  return detectRows(model).map((r) => ({
    index: r.index,
    value: r.height,
    plateRightX: W,
    dimX,
    extEndX: dimX + 8 * size,
    textX: dimX + 12 * size,
    topY: r.topY,
    bottomY: r.bottomY,
    midY: +((r.topY + r.bottomY) / 2).toFixed(2),
  }));
}

export interface Row {
  index: number;
  topDuctId: string;
  bottomDuctId: string;
  /** Row top = bottom edge of the duct above. */
  topY: number;
  /** Row bottom = top edge of the duct below. */
  bottomY: number;
  /** Clear device height between the two ducts. */
  height: number;
}

function horizontalDucts(model: LayoutModel): Duct[] {
  return model.ducts
    .filter((d) => d.rot_deg % 180 === 0)
    .slice()
    .sort((a, b) => a.y_mm - b.y_mm);
}

/** Rows between consecutive horizontal ducts, top→bottom. N ducts → N-1 rows. */
export function detectRows(model: LayoutModel): Row[] {
  const hd = horizontalDucts(model);
  const rows: Row[] = [];
  for (let i = 0; i < hd.length - 1; i += 1) {
    const a = hd[i];
    const b = hd[i + 1];
    const topY = a.y_mm + a.width_mm; // width_mm is the duct's drawn thickness
    const bottomY = b.y_mm;
    rows.push({
      index: rows.length, topDuctId: a.id, bottomDuctId: b.id,
      topY, bottomY, height: +(bottomY - topY).toFixed(1),
    });
  }
  return rows;
}

/**
 * How a row resize reallocates space:
 *  - "push": shift the duct below + everything beneath it (other rows keep their
 *    heights; bottom content may move past the plate edge). Plate unchanged.
 *  - "borrow": move only the duct between this row and the next, so the next row
 *    shrinks/grows by the opposite amount — total height (and the plate) fixed.
 */
export type RowResizeMode = "push" | "borrow";

/** Why row `rowIndex` can't get this height, in words for the user; null = it can. */
export function rowHeightProblem(
  model: LayoutModel, rowIndex: number, newHeight: number, mode: RowResizeMode,
): string | null {
  if (!(newHeight > 0)) return "A row must be higher than 0 mm.";
  const rows = detectRows(model);
  const row = rows[rowIndex];
  const next = rows[rowIndex + 1];
  if (mode !== "borrow" || !row || !next) return null;
  const max = +(row.height + next.height).toFixed(1);
  return newHeight > max
    ? `Row ${rowIndex + 1} can be ${max} mm at most: "Borrow from next" takes the space from row ${rowIndex + 2}.`
    : null;
}

/**
 * Set row `rowIndex`'s height. The PLATE is always left unchanged (side ducts and
 * plate size untouched). See {@link RowResizeMode} for how rows below react.
 */
export function setRowHeight(
  model: LayoutModel,
  rowIndex: number,
  newHeight: number,
  mode: RowResizeMode = "push",
): LayoutModel {
  const rows = detectRows(model);
  const row = rows[rowIndex];
  if (!row || rowHeightProblem(model, rowIndex, newHeight, mode)) return model;
  const delta = +(newHeight - row.height).toFixed(2);
  if (delta === 0) return model;

  if (mode === "borrow") {
    const next = rows[rowIndex + 1];
    if (next) {
      // move only the duct between the two rows; everything else stays put
      return {
        ...model,
        ducts: model.ducts.map((d) => (d.id === row.bottomDuctId ? { ...d, y_mm: +(d.y_mm + delta).toFixed(2) } : d)),
      };
    }
    // last row: nothing below to borrow from → fall through to push
  }

  const cutY = row.bottomY; // top of the bottom duct: shift things at/below this
  const shift = (y: number) => (y >= cutY ? +(y + delta).toFixed(2) : y);

  return {
    ...model, // plate unchanged
    ducts: model.ducts.map((d) => {
      const horizontal = d.rot_deg % 180 === 0;
      if (horizontal) return { ...d, y_mm: shift(d.y_mm) };
      // vertical (side/feed) ducts: shift only if entirely below the cut; full-height
      // side ducts (which span the cut) are left as-is so the plate frame is unchanged.
      return d.y_mm >= cutY ? { ...d, y_mm: +(d.y_mm + delta).toFixed(2) } : d;
    }),
    elements: model.elements.map((e) => ({ ...e, y_mm: shift(e.y_mm) })),
    groups: model.groups.map((g) => ({ ...g, y_mm: shift(g.y_mm) })),
    ...(model.rails && { rails: model.rails.map((r) => ({ ...r, y_mm: shift(r.y_mm) })) }),
    // labels are stored as offsets from their anchor, so they follow automatically
  };
}

/** The last height change: the drawing before and after it. */
export interface RowHeightEdit {
  rowIndex: number;
  mode: RowResizeMode;
  before: LayoutModel;
  after: LayoutModel;
}

/**
 * Change a row's height, or correct the change just made: 20 by mistake and then 200 gives the
 * same drawing as 200 at once. A row of 20 mm is lower than its parts, so from there "everything
 * below the row" would include them and throw them into the next row. A correction therefore
 * starts from the drawing before the first try; after any other edit it starts from `model`.
 */
export function changeRowHeight(
  model: LayoutModel, rowIndex: number, newHeight: number, mode: RowResizeMode, last: RowHeightEdit | null,
): RowHeightEdit {
  const correction = last !== null && last.after === model && last.rowIndex === rowIndex && last.mode === mode;
  const before = correction ? last.before : model;
  return { rowIndex, mode, before, after: setRowHeight(before, rowIndex, newHeight, mode) };
}

/* ----------------------------- auto-pack a row ----------------------------- */

interface RowDev {
  id: string;
  w: number;          // footprint width (sets: total span)
  railOff: number;    // rail offset within footprint
  clearance: number;  // clearance to the duct
  gap: number;        // gap before this device (equipment gap, or the one that was typed)
  curX: number;       // current x (for ordering)
}

/**
 * A label plate locked onto a stopper (shares a `pair_id`, its lib item is a
 * `label_plate`) is NOT an independent device — it's coincident with and rides
 * along with its pair-mate. Row packing / centring must skip it as a slot and
 * instead move it by the same delta as its primary, so the locked pair stays
 * coincident (the same rule the drag/rotate handlers use in edit.ts). Without
 * this, Pack flows the label into its own slot beside the stopper.
 */
function isPairFollower(el: Element, library: Library): boolean {
  if (!el.pair_id) return false;
  const item = library[el.lib_key];
  return !!item && item.source === "rect" && item.label_plate === true;
}

/** Left inner edge (right of the left side duct) and right limit (left of the right side duct). */
function rowEdges(model: LayoutModel): { leftEdge: number; rightLimit: number } {
  const verts = model.ducts.filter((d) => d.rot_deg % 180 !== 0);
  const left = verts.find((d) => d.x_mm === 0) ?? [...verts].sort((a, b) => a.x_mm - b.x_mm)[0];
  const leftEdge = left ? left.x_mm + left.width_mm : 0;
  const right = verts.length ? verts.reduce((m, d) => (d.x_mm > m.x_mm ? d : m)) : null;
  const rightLimit = right ? right.x_mm : model.plate.width_mm;
  return { leftEdge, rightLimit };
}

/** Of a set: its parts, and if it stands upright all of it. */
const heightOf = (g: Group, item: LibItem, all: number): number => (isUpright(g.rot_deg) ? all : rotatedFootprint(libItemSize(item), g.rot_deg).h);

/** Devices (elements + sets) whose centre falls in the row band, ordered left→right. Not those on an upright rail: they have a row of their own. */
function rowDevices(model: LayoutModel, library: Library, row: Row): RowDev[] {
  const out: RowDev[] = [], upright = onUprightRail(model, library);
  const inBand = (y: number, h: number) => y + h / 2 >= row.topY && y + h / 2 <= row.bottomY;
  for (const e of model.elements) {
    if (isPairFollower(e, library) || upright.has(e.id)) continue; // rides with its pair-mate, not its own slot
    const item = library[e.lib_key];
    if (!item) continue;
    const f = rotatedFootprint(libItemSize(item), e.rot_deg);
    if (inBand(e.y_mm, f.h)) out.push({ id: e.id, w: f.w, railOff: railOffsetWithinFootprint(item, e.rot_deg), clearance: e.clearance_to_duct_mm, gap: e.gap_before_mm, curX: e.x_mm });
  }
  for (const g of model.groups) {
    const item = library[g.lib_key];
    if (!item) continue;
    const layout = groupLayout(g, library);
    if (!layout || upright.has(g.id)) continue;
    if (inBand(g.y_mm, heightOf(g, item, layout.bbox.h))) out.push({ id: g.id, w: layout.totalW, railOff: +(layout.railY - g.y_mm).toFixed(2), clearance: model.defaults.clearance_equipment_to_duct_mm, gap: model.defaults.gap_between_equipment_mm, curX: g.x_mm });
  }
  return out.sort((a, b) => a.curX - b.curX);
}

/** The first device keeps its clearance to the left duct, or more when a larger gap was typed. */
const firstGap = (d: RowDev): number => Math.max(d.clearance, d.gap);

function neededWidth(devs: RowDev[]): number {
  if (devs.length === 0) return 0;
  let w = firstGap(devs[0]);
  devs.forEach((d, i) => { w += (i > 0 ? d.gap : 0) + d.w; });
  return w;
}

/** How far a row's devices exceed the space between the side ducts (0 if they fit). */
export function rowOverflowMm(model: LayoutModel, library: Library, rowIndex: number): number {
  const row = detectRows(model)[rowIndex];
  if (!row) return 0;
  const devs = rowDevices(model, library, row);
  if (devs.length === 0) return 0;
  const { leftEdge, rightLimit } = rowEdges(model);
  return +Math.max(0, leftEdge + neededWidth(devs) - rightLimit).toFixed(1);
}

export interface PackResult {
  model: LayoutModel;
  overflowMm: number;
}

/**
 * Auto-pack a row: flow its devices left→right from the left duct (each device's
 * clearance, then the equipment gap between), rail-centred on the row. Packs from
 * the left even if they overflow the right duct; the overflow amount is returned.
 */
export function packRow(model: LayoutModel, library: Library, rowIndex: number): PackResult {
  const row = detectRows(model)[rowIndex];
  if (!row) return { model, overflowMm: 0 };
  const devs = rowDevices(model, library, row);
  if (devs.length === 0) return { model, overflowMm: 0 };
  const { leftEdge, rightLimit } = rowEdges(model);
  const rowCenter = (row.topY + row.bottomY) / 2;

  const nx: Record<string, number> = {};
  const ny: Record<string, number> = {};
  let x = leftEdge + firstGap(devs[0]);
  devs.forEach((d, i) => {
    if (i > 0) x += d.gap;
    nx[d.id] = +x.toFixed(2);
    ny[d.id] = +(rowCenter - d.railOff).toFixed(2);
    x += d.w;
  });

  // a label plate locked to a packed stopper follows it by the same delta, so the
  // pair stays coincident (matches the drag handler in edit.ts) — never its own slot.
  const pairDelta: Record<string, { dx: number; dy: number }> = {};
  for (const e of model.elements) {
    if (e.id in nx && e.pair_id) {
      pairDelta[e.pair_id] = { dx: +(nx[e.id] - e.x_mm).toFixed(2), dy: +(ny[e.id] - e.y_mm).toFixed(2) };
    }
  }

  return {
    model: {
      ...railsOnLine(model, row.topY, row.bottomY, rowCenter),
      elements: model.elements.map((e) => {
        if (e.id in nx) return { ...e, x_mm: nx[e.id], y_mm: ny[e.id] };
        const d = e.pair_id ? pairDelta[e.pair_id] : undefined;
        return d ? { ...e, x_mm: +(e.x_mm + d.dx).toFixed(2), y_mm: +(e.y_mm + d.dy).toFixed(2) } : e;
      }),
      groups: model.groups.map((g) => (g.id in nx ? { ...g, x_mm: nx[g.id], y_mm: ny[g.id] } : g)),
    },
    overflowMm: +Math.max(0, x - rightLimit).toFixed(1),
  };
}

/**
 * Vertically centre the devices in a row: each element/set whose centre falls
 * within the row band has its rail centerline placed on the row's centre line.
 * (For parts with the default rail offset this centres the part geometrically.)
 */
export function centerRowDevices(model: LayoutModel, library: Library, rowIndex: number): LayoutModel {
  const row = detectRows(model)[rowIndex];
  if (!row) return model;
  const rowCenter = (row.topY + row.bottomY) / 2;
  const inBand = (y: number, h: number) => {
    const c = y + h / 2;
    return c >= row.topY && c <= row.bottomY;
  };

  // new Y for each independent in-band element (skip pair-followers — they ride along)
  const ny: Record<string, number> = {}, upright = onUprightRail(model, library);
  for (const e of model.elements) {
    if (isPairFollower(e, library) || upright.has(e.id)) continue;
    const item = library[e.lib_key];
    if (!item) continue;
    const f = rotatedFootprint(libItemSize(item), e.rot_deg);
    if (inBand(e.y_mm, f.h)) ny[e.id] = +(rowCenter - railOffsetWithinFootprint(item, e.rot_deg)).toFixed(2);
  }
  // a locked label plate follows its centred pair-mate by the same dy (stays coincident)
  const pairDy: Record<string, number> = {};
  for (const e of model.elements) {
    if (e.id in ny && e.pair_id) pairDy[e.pair_id] = +(ny[e.id] - e.y_mm).toFixed(2);
  }

  return {
    ...railsOnLine(model, row.topY, row.bottomY, rowCenter),
    elements: model.elements.map((e) => {
      if (e.id in ny) return { ...e, y_mm: ny[e.id] };
      const dy = e.pair_id ? pairDy[e.pair_id] : undefined;
      return dy !== undefined ? { ...e, y_mm: +(e.y_mm + dy).toFixed(2) } : e;
    }),
    groups: model.groups.map((g) => {
      const item = library[g.lib_key], run = groupLayout(g, library);
      if (!item || !run || upright.has(g.id)) return g;
      return inBand(g.y_mm, heightOf(g, item, run.bbox.h)) ? { ...g, y_mm: +(rowCenter - (run.railY - g.y_mm)).toFixed(2) } : g;
    }),
  };
}
