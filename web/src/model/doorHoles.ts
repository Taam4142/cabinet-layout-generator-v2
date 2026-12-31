/**
 * What the maker drew in the doors of a cabinet (pure): the holes for operator panels, meters and lamps, and the glass in the
 * front door. The app finds them in the lines, nobody has to mark them.
 */
import type { Line } from "./cabinetLines";
import type { Box, Size } from "./geometry";
import { hmiOf } from "./hmi";
import type { CabinetGeometry, DoorPart } from "./types";

/** The hole that a part needs: `round` = its diameter. null = nobody knows. */
export function holeOf({ kind, brand, model, width_mm: w, height_mm: h }: DoorPart): Size | { round: number } | null {
  if (kind === "hmi") return hmiOf(brand, model)?.hole ?? null;
  if (kind === "meter") return { w: w - 4, h: h - 4 };
  return kind === "lamp" || kind === "button" || kind === "selector" ? { round: 22.5 } : null;
}

interface Side { at: number; from: number; to: number }
/** The straight parts of lines, longer than this: upright and flat ones. */
function straight(lines: readonly Line[], long: Size): { upright: Side[]; flat: Side[] } {
  const upright: Side[] = [], flat: Side[] = [];
  for (const { points } of lines) for (const [i, b] of points.slice(1).entries()) {
    const a = points[i];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > long.h) upright.push({ at: a.x, from: Math.min(a.y, b.y), to: Math.max(a.y, b.y) });
    if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > long.w) flat.push({ at: a.y, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) });
  }
  return { upright, flat };
}

/** Where the maker drew such a hole in a door: a circle, or four sides. In a drawing out of a PDF a side can be in pieces, with gaps. */
export function holesIn(lines: readonly Line[], hole: ReturnType<typeof holeOf>): Box[] {
  if (!hole) return [];
  if ("round" in hole) return lines.map((l) => l.box).filter((b) => Math.abs(b.w - hole.round) < 1.5 && Math.abs(b.h - hole.round) < 1.5);
  const near = 1.5, { upright, flat } = straight(lines, { w: 5, h: 5 });
  /** Two lines as far from each other as this. */
  const pairs = (sides: Side[], far: number) => { const at = [...new Set(sides.map((s) => +s.at.toFixed(1)))]; return at.flatMap((a) => at.filter((b) => Math.abs(b - a - far) < near).map((b) => [a, b])); };
  /** Is most of a side drawn? */
  const drawn = (sides: Side[], at: number, from: number, to: number) => {
    let end = from, long = 0;
    for (const s of sides.filter((o) => Math.abs(o.at - at) < 0.1).sort((a, b) => a.from - b.from)) { const a = Math.max(s.from, end), b = Math.min(s.to, to); if (b > a) { long += b - a; end = b; } }
    return long > 0.6 * (to - from);
  };
  const tall = pairs(flat, hole.h);
  return pairs(upright, hole.w).flatMap(([l, r]) => tall.filter(([t, b]) => drawn(upright, l, t, b) && drawn(upright, r, t, b) && drawn(flat, t, l, r) && drawn(flat, b, l, r))
    .map(([t, b]) => ({ x: l, y: t, w: r - l, h: b - t })));
}

/**
 * The glass of the front door: what is behind it on the second door is seen from the front, too. It is the innermost large frame
 * with round corners, drawn as one outline or in pieces. null = there is none.
 */
export function glassOf(front: readonly Line[], { width_mm: w, height_mm: h }: CabinetGeometry["body"]): Box | null {
  const near = 3, { upright, flat } = straight(front, { w: 0.35 * w, h: 0.2 * h });
  const like = (a: Side, b: Side) => Math.abs(a.from - b.from) < near && Math.abs(a.to - b.to) < near;
  const frames: Box[] = [];
  for (const l of upright) for (const r of upright) if (l.at < w / 2 && r.at > w / 2 && like(l, r)) {
    for (const t of flat) for (const f of flat) if (t.at < f.at && like(t, f)) {
      const corner = [t.from - l.at, r.at - t.to, l.from - t.at, f.at - l.to]; // how far the straight lines end before the corners
      if (corner.every((c) => c > near && Math.abs(c - corner[0]) < near) && l.at > near && t.at > near && r.at < w - near && f.at < h - near) frames.push({ x: l.at, y: t.at, w: r.at - l.at, h: f.at - t.at });
    }
  }
  return frames.sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null;
}
