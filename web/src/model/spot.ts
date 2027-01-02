/**
 * Where a new part or set goes: the next free place, so that it never lands on another one. In a row it stands on
 * the rail line, directly behind the selected part or else the last one of its kind. The engineer moves it where it
 * belongs.
 */
import type { LayoutModel, Library } from "./types";
import { boxesOverlap, boxWithinPlate, rotatedFootprint, type Box } from "./geometry";
import { placedBoxes } from "./overlap";
import { detectRows, type Row } from "./rows";
import { railOffsetWithinFootprint } from "./align";
import { drawable, libItemSize } from "./resolve";
import { isUpright, lineOf, railsIn } from "./railShape";
import { groupLayout } from "./sets";

interface NewThing {
  w: number;
  h: number;
  /** from its top edge down to the rail line */
  rail: number;
  /** its category: the row that has such parts already comes first */
  band?: number;
}

/** Move a part or a set that was just added to a free place. `near`: what was selected. null: the plate is full. */
export function toFreeSpot(model: LayoutModel, library: Library, id: string, near: string | null = null): LayoutModel | null {
  const el = model.elements.find((e) => e.id === id);
  if (el) {
    const item = library[el.lib_key];
    if (!drawable(item)) return model; // a mistake of its own (validate)
    const elements = model.elements.filter((e) => e !== el);
    const rail = railOffsetWithinFootprint(item, el.rot_deg);
    const to = freeSpot({ ...model, elements }, library, { ...rotatedFootprint(libItemSize(item), el.rot_deg), rail, band: item.band }, near);
    return to && { ...model, elements: [...elements, { ...el, x_mm: to.x, y_mm: to.y }] };
  }
  const g = model.groups.find((s) => s.id === id);
  const run = g && groupLayout(g, library);
  if (!g || !run) return model;
  const { x, y, w, h } = run.bbox; // with its caps, which can be higher than the set
  const groups = model.groups.filter((s) => s !== g);
  const to = freeSpot({ ...model, groups }, library, { w, h, rail: run.railY - y, band: library[g.lib_key].band }, near);
  return to && { ...model, groups: [...groups, { ...g, x_mm: +(to.x + g.x_mm - x).toFixed(2), y_mm: +(to.y + g.y_mm - y).toFixed(2) }] };
}

/** From the top edge of a plate without rows. */
const FIRST_LINE_MM = 10;
const inOrder = (mm: number[]) => [...new Set(mm.map((v) => +v.toFixed(2)))].sort((a, b) => a - b);

/** The top left corner of a free place. */
function freeSpot(model: LayoutModel, library: Library, part: NewThing, near: string | null): { x: number; y: number } | null {
  const gap = model.defaults.gap_between_equipment_mm;
  const clearance = model.defaults.clearance_equipment_to_duct_mm;
  const plate = { w: model.plate.width_mm, h: model.plate.height_mm };
  const placed = placedBoxes(model, library);
  const room = (kind: string) => (kind === "duct" ? clearance : gap);
  const free = (box: Box) => boxWithinPlate(box, plate) && !placed.some((p) => {
    const r = room(p.kind);
    return boxesOverlap({ x: box.x - r, y: box.y - r, w: box.w + 2 * r, h: box.h + 2 * r }, p.box);
  });

  /** The first free place on a line: behind `after` if there is one, else from the left. */
  const onLine = (y: number, after = 0) => {
    const xs = inOrder([clearance, ...placed.map((p) => p.box.x + p.box.w + room(p.kind))]);
    const x = [...xs.filter((v) => v >= after), ...xs.filter((v) => v < after)].find((v) => free({ x: v, y, w: part.w, h: part.h }));
    return x === undefined ? null : { x, y: +y.toFixed(2) };
  };

  const devices = placed.filter((p) => p.kind !== "duct").map((p) => {
    const el = model.elements.find((e) => e.id === p.id);
    const g = model.groups.find((s) => s.id === p.id);
    const item = library[(el ?? g)!.lib_key];
    return { ...p, band: item.band, railY: el ? el.y_mm + railOffsetWithinFootprint(item, el.rot_deg) : groupLayout(g!, library)!.railY };
  });
  const anchor = devices.find((d) => d.id === near);
  const inRow = (r: Row) => devices.filter((d) => { const c = d.box.y + d.box.h / 2; return c >= r.topY && c <= r.bottomY; });

  // the row with such parts (the selected one first), then the row of the selected part, then from the top
  const rank = (r: Row) => {
    const there = inRow(r);
    return (part.band !== undefined && there.some((d) => d.band === part.band) ? 0 : 2) + (anchor && there.includes(anchor) ? 0 : 1);
  };
  for (const row of [...detectRows(model)].sort((a, b) => rank(a) - rank(b) || a.index - b.index)) {
    const there = inRow(row).sort((a, b) => b.box.x - a.box.x); // the last one first
    const before = anchor && there.includes(anchor) ? anchor : there.find((d) => d.band === part.band) ?? there[0];
    const rail = railsIn(model).find((r) => !isUpright(r.rot_deg) && lineOf(r).at > row.topY && lineOf(r).at < row.bottomY); // it is there already: on it
    for (const railY of [...(rail ? [lineOf(rail).at] : []), ...(before ? [before.railY] : []), (row.topY + row.bottomY) / 2]) {
      const y = railY - part.rail;
      const spot = y >= row.topY && y + part.h <= row.bottomY ? onLine(y, before && before.box.x + before.box.w) : null;
      if (spot) return spot;
    }
  }

  // no row with room: on the rail line of the selected part, else in lines from the top
  if (anchor) {
    const spot = onLine(anchor.railY - part.rail, anchor.box.x + anchor.box.w);
    if (spot) return spot;
  }
  const ys = inOrder([FIRST_LINE_MM, ...placed.map((p) => p.box.y + p.box.h + Math.max(clearance, gap))]);
  for (const y of ys) {
    const spot = onLine(y);
    if (spot) return spot;
  }
  return null;
}
