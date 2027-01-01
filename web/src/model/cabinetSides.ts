/**
 * The two sides of a cabinet (pure). A maker often draws only one of them: the other one is its mirror image. And where a fan or a
 * filter can sit on them: the app finds that in the lines, nobody has to mark it.
 */
import { mirrorLine, readLines, straight, type Line } from "./cabinetLines";
import type { Box } from "./geometry";
import type { CabinetGeometry, CabinetPictures, CabinetView, Cover } from "./types";

/** As somebody sees them who stands in front of the cabinet. */
export type Side = Cover["side"];
export const SIDES: readonly Side[] = ["left", "right"];
export const isSide = (v: CabinetView): v is Side => v === "left" || v === "right";
const OTHER: Record<Side, Side> = { left: "right", right: "left" };

/** How far the picture of each view reaches, with both sides if the maker drew one. */
export function bothViews({ views, body: { depth_mm } }: CabinetGeometry): CabinetGeometry["views"] {
  const own = SIDES.find((s) => views[s] && !views[OTHER[s]]), box = own && views[own];
  return box ? { ...views, [OTHER[own]]: { ...box, x_mm: +(depth_mm - box.x_mm - box.width_mm).toFixed(2) } } : views;
}

/** The pictures with these sides, too. One that can't be read has no mirror image: then that side is a plain outline. */
export function withSides(pictures: CabinetPictures, { body: { depth_mm } }: CabinetGeometry, sides: readonly Side[]): CabinetPictures {
  const out = { ...pictures };
  for (const side of sides) {
    const lines = pictures[side] ? "" : readLines(pictures[OTHER[side]] ?? "").map((l) => mirrorLine(l.d, depth_mm)).join("");
    if (lines) out[side] = lines;
  }
  return out;
}

/** So much shorter than the longest upright line can one be that is still an edge of the side: a roof and a rim need some height. mm */
const RIM = 50;

/**
 * The side itself in its picture: behind the door, below the roof, above the base. People see through it, so there are lines
 * of the panel and of a second door, too. But only its own edges and those of the door are as high as the cabinet, and between
 * two of them the widest field is the side.
 */
function fieldIn(lines: readonly Line[], w: number, h: number): Box {
  const { upright, flat } = straight(lines, { w: 0.5 * w, h: 0.5 * h }), long = (e: { from: number; to: number }) => e.to - e.from;
  const high = Math.max(...upright.map(long)), edges = upright.filter((e) => long(e) > high - RIM);
  const at = [0, ...edges.map((e) => e.at).filter((x) => x > 0 && x < w), w].sort((a, b) => a - b);
  let x = 0, right = 0;
  at.slice(1).forEach((to, i) => { if (to - at[i] > right - x) [x, right] = [at[i], to]; });

  const beside = edges.filter((e) => e.at === x || e.at === right);
  const top = Math.max(0, ...beside.map((e) => e.from)), foot = Math.min(h, ...beside.map((e) => e.to));
  const across = flat.filter((e) => Math.min(e.to, right) - Math.max(e.from, x) > 0.8 * (right - x)).map((e) => e.at);
  const y = Math.max(top, ...across.filter((v) => v < top + RIM));
  return { x, y, w: right - x, h: Math.min(foot, ...across.filter((v) => v > foot - RIM)) - y };
}

/** In each view: where there is room. */
export type SideAreas = Record<Side, Box>;

/** `pictures` = as the maker drew them. Without a picture of a side all of it is free. */
export function sideAreas({ body: { depth_mm: w, height_mm: h } }: CabinetGeometry, pictures: CabinetPictures): SideAreas {
  const own = (side: Side): Box | null => { const lines = readLines(pictures[side] ?? ""); return lines.length ? fieldIn(lines, w, h) : null; };
  const left = own("left"), right = own("right"), whole = { x: 0, y: 0, w, h }, mirror = (b: Box | null) => b && { ...b, x: w - b.x - b.w };
  return { left: left ?? mirror(right) ?? whole, right: right ?? mirror(left) ?? whole };
}
