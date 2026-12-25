/** Another plate size, with or without the wire ducts following it. */
import type { Duct, LayoutModel } from "./types";
import { MIN_DUCT_MM } from "./edit";

type Size = Partial<Pick<LayoutModel["plate"], "width_mm" | "height_mm">>;

/** Ducts that are less than this apart touch each other. */
const TOUCH_MM = 1;
const touch = (a: number, b: number) => Math.abs(a - b) < TOUCH_MM;
const flat = (d: Duct) => d.rot_deg % 180 === 0;

/** Only the plate changes. */
export const resizePlate = (model: LayoutModel, size: Size): LayoutModel => ({ ...model, plate: { ...model.plate, ...size } });

/**
 * The plate changes and the ducts keep their place at its right and bottom edge: a duct along such an edge moves
 * with it, a duct that ends there, or at a duct that moves, gets longer or shorter. Nothing else moves, no parts
 * either. null: no duct touches an edge that moves.
 */
export function resizePlateWithDucts(model: LayoutModel, size: Size): LayoutModel | null {
  const { width_mm: W, height_mm: H } = model.plate;
  const dx = (size.width_mm ?? W) - W;
  const dy = (size.height_mm ?? H) - H;
  const alongRight = model.ducts.filter((d) => dx && !flat(d) && touch(d.x_mm + d.width_mm, W));
  const alongBottom = model.ducts.filter((d) => dy && flat(d) && touch(d.y_mm + d.width_mm, H));
  const follow = (d: Duct): Duct => {
    const end = flat(d) ? d.x_mm + d.length_mm : d.y_mm + d.length_mm;
    const longer = flat(d)
      ? dx && (touch(end, W) || alongRight.some((r) => touch(end, r.x_mm))) ? dx : 0
      : dy && (touch(end, H) || alongBottom.some((b) => touch(end, b.y_mm))) ? dy : 0;
    const right = alongRight.includes(d) ? dx : 0;
    const down = alongBottom.includes(d) ? dy : 0;
    if (!longer && !right && !down) return d;
    return {
      ...d, x_mm: +(d.x_mm + right).toFixed(2), y_mm: +(d.y_mm + down).toFixed(2),
      length_mm: Math.max(MIN_DUCT_MM, +(d.length_mm + longer).toFixed(2)),
    };
  };
  const ducts = model.ducts.map(follow);
  return ducts.every((d, i) => d === model.ducts[i]) ? null : { ...resizePlate(model, size), ducts };
}
