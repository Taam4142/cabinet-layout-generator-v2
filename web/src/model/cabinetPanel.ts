/**
 * The panel of a layout in its cabinet (pure). The panel can have any size and is never stretched: it is always in the
 * middle of the place where the cabinet has its own one.
 */
import { coversAfter } from "./covers";
import { onCabinet, withParts } from "./doorParts";
import { linesAfter } from "./specLines";
import type { Cabinet, CabinetGeometry, LayoutModel } from "./types";

export type PanelSize = Pick<LayoutModel["plate"], "width_mm" | "height_mm">;

/** A layout that has a cabinet. */
export type InCabinet = LayoutModel & Required<Pick<LayoutModel, "cabinet">>;
/** Only the cabinet and the size of the plate: all that the pictures of a cabinet need to know. What is on the plate can change meanwhile. */
export type PlateIn = Pick<InCabinet, "cabinet" | "plate">;
export const inCabinet = (m: LayoutModel): m is InCabinet => !!m.cabinet;

/** The panel that this cabinet is made for. Whole mm, as the list shows it: a drawing out of a PDF says 700.1 × 1499.7. */
export function ownPanel({ geometry: { panel } }: Cabinet): PanelSize {
  return { width_mm: Math.round(panel.width_mm), height_mm: Math.round(panel.height_mm) };
}

/** Is this panel bigger than the cabinet's own one? */
export function tooBig({ width_mm, height_mm }: PanelSize, cabinet: Cabinet): boolean {
  const own = ownPanel(cabinet);
  return Math.round(width_mm) > own.width_mm || Math.round(height_mm) > own.height_mm;
}

/** Where the top left corner of the panel is in the cabinet. */
export function panelPlace({ width_mm, height_mm }: PanelSize, { geometry: { panel } }: Cabinet): { x_mm: number; y_mm: number } {
  return { x_mm: panel.x_mm + (panel.width_mm - width_mm) / 2, y_mm: panel.y_mm + (panel.height_mm - height_mm) / 2 };
}

/** The nuts behind the panel, from its top left corner. They belong to the cabinet: a panel that is too small for them
 *  has them outside. */
export function nutsBehind({ plate, cabinet }: Pick<LayoutModel, "cabinet" | "plate">): CabinetGeometry["nuts"] {
  if (!cabinet) return [];
  const { panel, nuts } = cabinet.drawing.geometry;
  const dx = (plate.width_mm - panel.width_mm) / 2, dy = (plate.height_mm - panel.height_mm) / 2;
  return nuts.filter((n) => n.d_mm > 0).map((n) => ({ ...n, x_mm: +(n.x_mm + dx).toFixed(2), y_mm: +(n.y_mm + dy).toFixed(2) }));
}

/** The layout in this cabinet, in place of the one before, or in none. Nothing on the panel moves, and what is on the doors stays
 *  as far from their middle. Fans and filters stay at their share of the height. Where the plate is, if somebody typed it, was about the one before.
 *  The spec lines stay, with the size and the steel of this one. */
export function withCabinet(model: LayoutModel, drawing: Cabinet | null): LayoutModel {
  const { cabinet } = model;
  if (drawing && cabinet) {
    const { plate_at_mm: _, door2_at_mm: __, ...rest } = cabinet, same = drawing.id === cabinet.drawing.id ? cabinet : rest;
    return { ...model, cabinet: linesAfter(coversAfter(withParts({ ...same, drawing }, onCabinet(cabinet.parts ?? [], cabinet.drawing, drawing)), cabinet.drawing), cabinet.drawing) };
  }
  if (drawing) return { ...model, cabinet: { drawing } };
  const without = { ...model };
  delete without.cabinet;
  return without;
}
