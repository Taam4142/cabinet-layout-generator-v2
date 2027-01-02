/** A DIN rail as a shape (pure): a band of 35 mm, flat or upright. What it has to do with the parts is in rails.ts. */
import { normDeg, type Box } from "./geometry";
import { railDrawable } from "./resolve";
import type { LayoutModel, Rail } from "./types";

/** How wide it is. */
export const RAIL_MM = 35;
/** From here to there, along the rail. */
export interface Span { from: number; to: number }

export const mm = (v: number): number => +v.toFixed(2);
export const isUpright = (deg: number): boolean => normDeg(deg) % 180 === 90;
/** The ones that can be drawn. */
export const railsIn = (model: LayoutModel): Rail[] => (model.rails ?? []).filter(railDrawable);
export const railBox = (r: Rail): Box => (isUpright(r.rot_deg) ? { x: r.x_mm, y: r.y_mm, w: RAIL_MM, h: r.length_mm } : { x: r.x_mm, y: r.y_mm, w: r.length_mm, h: RAIL_MM });
/** Its middle line (`at`), and its two ends. */
export const lineOf = (r: Rail): Span & { at: number } => {
  const up = isUpright(r.rot_deg), from = up ? r.y_mm : r.x_mm;
  return { at: (up ? r.x_mm : r.y_mm) + RAIL_MM / 2, from, to: from + r.length_mm };
};
export const withEnds = (r: Rail, { from, to }: Span): Rail => ({ ...r, ...(isUpright(r.rot_deg) ? { y_mm: mm(from) } : { x_mm: mm(from) }), length_mm: mm(to - from) });
/** So that its middle is on this line. */
export const onLine = (r: Rail, at: number): Rail => ({ ...r, ...(isUpright(r.rot_deg) ? { x_mm: mm(at - RAIL_MM / 2) } : { y_mm: mm(at - RAIL_MM / 2) }) });

/** The same layout, with each flat rail whose middle is between these two heights on another line. */
export const railsOnLine = (model: LayoutModel, top: number, bottom: number, at: number): LayoutModel => {
  const here = (r: Rail) => railDrawable(r) && !isUpright(r.rot_deg) && lineOf(r).at >= top && lineOf(r).at <= bottom;
  return model.rails?.some(here) ? { ...model, rails: model.rails.map((r) => (here(r) ? onLine(r, at) : r)) } : model;
};
