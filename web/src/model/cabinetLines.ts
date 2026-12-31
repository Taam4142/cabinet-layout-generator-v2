/**
 * The lines of a cabinet drawing (pure). One line is SVG path data as the DXF service writes it (service/dxf_cabinet.py):
 * M, L, Z and A, absolute, y down. An A is a part of a circle and never more than a quarter of it.
 */
import type { Box, Point } from "./geometry";

export interface Line {
  d: string;
  /** Its corners. A bend has one more every 15 degrees, so also where it reaches furthest. */
  points: Point[];
  box: Box;
}

export function boxOf(points: readonly Point[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const around = (boxes: readonly Box[]): Box => boxOf(boxes.flatMap(({ x, y, w, h }) => [{ x, y }, { x: x + w, y: y + h }]));

/** Where the drawing is, without what somebody forgot far away: a few lines, twice as far off as all the rest is wide or high. */
export function mainPart(boxes: readonly Box[]): Box {
  for (const [at, size] of [["x", "w"], ["y", "h"]] as const) {
    const row = [...boxes].sort((a, b) => a[at] - b[at]);
    let end = -Infinity, gap = 0, cut = 0;
    row.forEach((b, i) => {
      if (i && b[at] - end > gap) { gap = b[at] - end; cut = i; }
      end = Math.max(end, b[at] + b[size]);
    });
    const kept = cut * 2 > row.length ? row.slice(0, cut) : row.slice(cut), all = around(kept);
    if (gap > 2 * Math.max(all.w, all.h)) return mainPart(kept);
  }
  return around(boxes);
}

/** The corners of a bend between its two ends. */
function bend(p: Point, q: Point, r: number, clockwise: boolean): Point[] {
  const turn = clockwise ? 1 : -1, dx = (q.x - p.x) / 2, dy = (q.y - p.y) / 2, half = Math.hypot(dx, dy);
  if (!half) return [];
  const k = (turn * Math.sqrt(Math.max(0, r * r - half * half))) / half;
  const cx = p.x + dx - k * dy, cy = p.y + dy + k * dx, step = Math.PI / 12;
  const from = Math.atan2(p.y - cy, p.x - cx) / step;
  let to = Math.atan2(q.y - cy, q.x - cx) / step;
  if ((to - from) * turn < 0) to += turn * 24;
  const out: Point[] = [];
  for (let i = turn * (Math.floor(from * turn + 1e-6) + 1); (to - i) * turn > 1e-6; i += turn) {
    out.push({ x: cx + r * Math.cos(i * step), y: cy + r * Math.sin(i * step) });
  }
  return out;
}

export function readLine(d: string): Line {
  const words = d.match(/[MLAZ]|-?[\d.]+/g) ?? [], points: Point[] = [];
  for (let i = 0; i < words.length;) {
    const what = words[i];
    if (what === "Z") {
      points.push(points[0]);
      i += 1;
    } else if (what === "A") { // A radius radius 0 0 clockwise x y
      const to = { x: Number(words[i + 6]), y: Number(words[i + 7]) };
      points.push(...bend(points[points.length - 1], to, Number(words[i + 1]), words[i + 5] === "1"), to);
      i += 8;
    } else {
      points.push({ x: Number(words[i + 1]), y: Number(words[i + 2]) });
      i += 3;
    }
  }
  return { d, points, box: boxOf(points) };
}

/** The same line in mm from another zero point: one unit of the drawing is `mm` mm. */
export function moveLine(d: string, zero: Point, mm: number): string {
  const n = (v: number) => String(Math.round(v * mm * 100) / 100 + 0); // + 0: never "-0"
  const at = (x: string, y: string) => `${n(Number(x) - zero.x)} ${n(Number(y) - zero.y)}`;
  return d.replace(/([ML])(\S+?) ([^MLAZ\s]+)|A(\S+) \S+ 0 0 ([01]) (\S+) ([^MLAZ\s]+)/g, (_all, to, x, y, r, turn, ax, ay) =>
    to ? to + at(x, y) : `A${n(Number(r))} ${n(Number(r))} 0 0 ${turn} ${at(ax, ay)}`);
}

/** The same line in a mirror: x counts from the other side of a view that is so wide. */
export function mirrorLine(d: string, width: number): string {
  const n = (x: string) => String(Math.round((width - Number(x)) * 100) / 100 + 0);
  // an A as a whole, not only its end: a drawing can have one with the radius 0
  return d.replace(/([ML])(\S+?) |A(\S+) \S+ 0 0 ([01]) (\S+) /g, (_all, to, x, r, turn, ax) => (to ? `${to}${n(x)} ` : `A${r} ${r} 0 0 ${1 - Number(turn)} ${n(ax)} `));
}

/** The lines of a picture. None of one that this app didn't write: it can't be read. */
export const readLines = (picture: string): Line[] => (/^[MLAZ\d\s.-]*$/.test(picture) ? picture.match(/M[^M]+/g) ?? [] : []).map(readLine);

/** A picture without the lines that are completely inside of this box. One that can't be read stays as it is. */
export function linesOutside(picture: string, { x, y, w, h }: Box): string {
  const near = 0.5, lines = readLines(picture); // mm: a drawing out of a PDF isn't exact
  if (!lines.length) return picture;
  return lines.filter(({ box: b }) => b.x < x - near || b.y < y - near || b.x + b.w > x + w + near || b.y + b.h > y + h + near).map((l) => l.d).join("");
}
