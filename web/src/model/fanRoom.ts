/**
 * A fan that reaches into a wire duct at the edge of the panel (pure). The way of the engineer's shop (2027-01-01): divide the duct at the
 * row where the fan is, usually the top one, and move that piece away from the fan. The row ducts that end there become shorter.
 */
import { panelPlace } from "./cabinetPanel";
import { roomOf, type DepthCheck } from "./depth";
import { uid } from "./edit";
import type { Duct, LayoutModel } from "./types";

/** So much air is between the fan and the duct afterwards. */
export const FAN_AIR_MM = 5;
/** A shorter rest of a duct isn't worth a cut. */
const REST_MM = 150;
/** A row duct that ends so near to the side duct belongs to it. */
const TOUCH_MM = 20;

const upright = (d: Duct): boolean => d.rot_deg % 180 !== 0;
const rounded = (mm: number): number => +mm.toFixed(1);

/** The side ducts that this fan or filter reaches into. */
export const ductsInTheWay = (model: LayoutModel, { meetings }: DepthCheck, id: string): Duct[] => model.ducts
  .filter((d) => upright(d) && meetings.some((m) => m.from?.id === id && m.to?.id === d.id && roomOf(m) === "hit"));

export function makeRoomFor(model: LayoutModel, check: DepthCheck, id: string): LayoutModel {
  const fan = check.solids.find((s) => s.id === id);
  if (!fan || !model.cabinet) return model;
  const at = panelPlace(model.plate, model.cabinet.drawing), right = fan.on === "right";
  const edge = right ? fan.box.x - at.x_mm - FAN_AIR_MM : fan.box.x + fan.box.w - at.x_mm + FAN_AIR_MM; // no further to the side than this
  const top = fan.box.y - at.y_mm - FAN_AIR_MM, foot = fan.box.y + fan.box.h - at.y_mm + FAN_AIR_MM;
  return ductsInTheWay(model, check, id).reduce((m, d) => divide(m, d, { right, edge, top, foot }), model);
}

function divide(model: LayoutModel, d: Duct, { right, edge, top, foot }: { right: boolean; edge: number; top: number; foot: number }): LayoutModel {
  const end = d.y_mm + d.length_mm, high = (top + foot) / 2 < (d.y_mm + end) / 2;
  const rows = model.ducts.filter((o) => !upright(o) && o.x_mm <= d.x_mm + d.width_mm + TOUCH_MM && o.x_mm + o.length_mm >= d.x_mm - TOUCH_MM);
  // cut where a row duct begins or ends; without one right beside the fan, and only once
  const under = rows.map((o) => o.y_mm).filter((y) => y >= foot), over = rows.map((o) => o.y_mm + o.width_mm).filter((y) => y <= top);
  let from = over.length ? Math.max(...over) : high ? d.y_mm : top, to = under.length ? Math.min(...under) : high ? foot : end;
  if (from - d.y_mm < REST_MM) from = d.y_mm;
  if (end - to < REST_MM) to = end;
  const x = rounded(right ? edge - d.width_mm : edge), cut = right ? x : x + d.width_mm;
  const piece = (y: number, until: number, more: Partial<Duct> = {}): Duct => ({ ...d, id: uid("d"), y_mm: rounded(y), length_mm: rounded(until - y), ...more });
  const rest = [...(from > d.y_mm ? [piece(d.y_mm, from)] : []), ...(to < end ? [piece(to, end)] : [])];
  if (rest.length) rest[rest.length - 1].id = d.id; // what stays keeps its name
  const moved = piece(from, to, { x_mm: x, ...(!rest.length && { id: d.id }) });

  return {
    ...model,
    ducts: model.ducts.flatMap((o) => {
      if (o.id === d.id) return [moved, ...rest];
      if (!rows.includes(o) || o.y_mm >= to || o.y_mm + o.width_mm <= from) return [o];
      const a = right ? o.x_mm : Math.max(o.x_mm, cut), b = right ? Math.min(o.x_mm + o.length_mm, cut) : o.x_mm + o.length_mm;
      return [b > a ? { ...o, x_mm: rounded(a), length_mm: rounded(b - a) } : o];
    }),
  };
}
