/**
 * "Gap before": the distance from a part to what stands left of it in its row (a part, a set, a vertical duct,
 * or else the edge of the plate). Changing it moves the part and everything right of it in that row by the same
 * distance, so the other gaps stay as they are. Never another row, never what stands left of it. (CLAUDE.md §2)
 */
import type { LayoutModel, Library } from "./types";
import { ROUNDING_MM } from "./geometry";
import { libItemSize, drawable } from "./resolve";
import { railOffsetWithinFootprint } from "./align";
import { rotatedFootprint } from "./geometry";
import { groupLayout } from "./sets";
import { selectRow } from "./marquee";

interface Standing { id: string; left: number; right: number; pair: string | null; locked: boolean }

/** The part, the devices of its row (the rule of "Select row") and the vertical ducts that cross its rail line. */
function rowAround(model: LayoutModel, library: Library, id: string) {
  const el = model.elements.find((e) => e.id === id);
  const item = el && library[el.lib_key];
  if (!el || !item || !drawable(item)) return null;
  const row = new Set(selectRow(model, library, { id, kind: "element" }).map((s) => s.id));
  const devices: Standing[] = [];
  for (const e of model.elements) {
    const it = library[e.lib_key];
    if (!row.has(e.id) || !drawable(it)) continue;
    const w = rotatedFootprint(libItemSize(it), e.rot_deg).w;
    devices.push({ id: e.id, left: e.x_mm, right: e.x_mm + w, pair: e.pair_id ?? null, locked: e.locked });
  }
  for (const g of model.groups) {
    const box = row.has(g.id) && groupLayout(g, library)?.bbox;
    if (box) devices.push({ id: g.id, left: box.x, right: box.x + box.w, pair: null, locked: false });
  }
  const railY = el.y_mm + railOffsetWithinFootprint(item, el.rot_deg);
  const ducts = model.ducts
    .filter((d) => d.rot_deg % 180 !== 0 && d.y_mm < railY && d.y_mm + d.length_mm > railY)
    .map((d) => ({ left: d.x_mm, right: d.x_mm + d.width_mm }));
  return { me: devices.find((d) => d.id === id)!, devices, ducts };
}

/** How far the part is from what stands before it; less than 0 = they overlap. null: it can't be drawn. */
export function gapBefore(model: LayoutModel, library: Library, id: string): number | null {
  const row = rowAround(model, library, id);
  if (!row) return null;
  const { me, devices, ducts } = row;
  const before = [...ducts, ...devices.filter((d) => !me.pair || d.pair !== me.pair)].filter((d) => d.left < me.left - ROUNDING_MM);
  return +(me.left - Math.max(0, ...before.map((d) => d.right))).toFixed(2);
}

/** Put the part `gap` mm behind what stands before it. The number is also kept for Pack. */
export function setGapBefore(model: LayoutModel, library: Library, id: string, gap: number): LayoutModel {
  const now = gapBefore(model, library, id);
  const row = rowAround(model, library, id);
  if (now === null || !row || row.me.locked) return model;
  const { me, devices, ducts } = row;
  const end = Math.min(Infinity, ...ducts.filter((d) => d.left > me.left).map((d) => d.left)); // behind the next duct is another row
  const moving = new Set(devices.filter((d) => !d.locked && d.left >= me.left - ROUNDING_MM && d.left < end).map((d) => d.id));
  const x = (from: number) => +(from + gap - now).toFixed(2);
  return {
    ...model,
    elements: model.elements.map((e) => (moving.has(e.id)
      ? { ...e, x_mm: x(e.x_mm), ...(e.id === id ? { gap_before_mm: gap } : {}) } : e)),
    groups: model.groups.map((g) => (moving.has(g.id) ? { ...g, x_mm: x(g.x_mm) } : g)),
  };
}
