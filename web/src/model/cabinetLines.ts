/**
 * The lines of a cabinet drawing (pure). One line is SVG path data as the DXF service writes it (service/dxf_cabinet.py):
 * M, L, Z and A, absolute, y down. An A is a part of a circle and never more than a quarter of it.
 */
import type { Box, Point, Size } from "./geometry";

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

/** A line in steps: straight to `to`, or a bend when it has a radius. */
interface Step { from: Point; to: Point; r: number; clockwise: boolean }

function stepsOf(d: string): { first: Point; steps: Step[] } {
  const words = d.match(/[MLAZ]|-?[\d.]+/g) ?? [], steps: Step[] = [], point = (i: number): Point => ({ x: Number(words[i]), y: Number(words[i + 1]) });
  const first = point(1);
  let from = first;
  const go = (to: Point, r = 0, clockwise = false) => { steps.push({ from, to, r, clockwise }); from = to; };
  for (let i = 3; i < words.length;) {
    if (words[i] === "Z") { go(first); i += 1; }
    else if (words[i] === "A") { go(point(i + 6), Number(words[i + 1]), words[i + 5] === "1"); i += 8; } // A radius radius 0 0 clockwise x y
    else { go(point(i + 1)); i += 3; }
  }
  return { first, steps };
}

/** The middle of a bend, and the angles of its two ends. null = it is straight. */
function arcOf({ from: p, to: q, r, clockwise }: Step): { x: number; y: number; from: number; to: number } | null {
  const turn = clockwise ? 1 : -1, dx = (q.x - p.x) / 2, dy = (q.y - p.y) / 2, half = Math.hypot(dx, dy);
  if (!half || !r) return null;
  const k = (turn * Math.sqrt(Math.max(0, r * r - half * half))) / half;
  const x = p.x + dx - k * dy, y = p.y + dy + k * dx, from = Math.atan2(p.y - y, p.x - x);
  let to = Math.atan2(q.y - y, q.x - x);
  if ((to - from) * turn < 0) to += turn * 2 * Math.PI;
  return { x, y, from, to };
}

/** The corners of a bend between its two ends. */
function bend(s: Step): Point[] {
  const arc = arcOf(s), turn = s.clockwise ? 1 : -1, step = Math.PI / 12, out: Point[] = [];
  if (!arc) return out;
  for (let i = turn * (Math.floor((arc.from / step) * turn + 1e-6) + 1); (arc.to / step - i) * turn > 1e-6; i += turn) {
    out.push({ x: arc.x + s.r * Math.cos(i * step), y: arc.y + s.r * Math.sin(i * step) });
  }
  return out;
}

export function readLine(d: string): Line {
  const { first, steps } = stepsOf(d), points = [first, ...steps.flatMap((s) => [...bend(s), s.to])];
  return { d, points, box: boxOf(points) };
}

const rounded = (mm: number): string => String(Math.round(mm * 100) / 100 + 0); // + 0: never "-0"

/** The same line in mm from another zero point: one unit of the drawing is `mm` mm. */
export function moveLine(d: string, zero: Point, mm: number): string {
  const n = (v: number) => rounded(v * mm);
  const at = (x: string, y: string) => `${n(Number(x) - zero.x)} ${n(Number(y) - zero.y)}`;
  return d.replace(/([ML])(\S+?) ([^MLAZ\s]+)|A(\S+) \S+ 0 0 ([01]) (\S+) ([^MLAZ\s]+)/g, (_all, to, x, y, r, turn, ax, ay) =>
    to ? to + at(x, y) : `A${n(Number(r))} ${n(Number(r))} 0 0 ${turn} ${at(ax, ay)}`);
}

/** The same line in a mirror: x counts from the other side of a view that is so wide. */
export function mirrorLine(d: string, width: number): string {
  const n = (x: string) => rounded(width - Number(x));
  // an A as a whole, not only its end: a drawing can have one with the radius 0
  return d.replace(/([ML])(\S+?) |A(\S+) \S+ 0 0 ([01]) (\S+) /g, (_all, to, x, r, turn, ax) => (to ? `${to}${n(x)} ` : `A${r} ${r} 0 0 ${1 - Number(turn)} ${n(ax)} `));
}

/** The lines of a picture. None of one that this app didn't write: it can't be read. */
export const readLines = (picture: string): Line[] => (/^[MLAZ\d\s.-]*$/.test(picture) ? picture.match(/M[^M]+/g) ?? [] : []).map(readLine);

/** An upright line at x = `at`, or a flat one at y = `at`. */
export interface Edge { at: number; from: number; to: number }
/** The straight parts of lines, longer than this: upright and flat ones. */
export function straight(lines: readonly Line[], long: Size): { upright: Edge[]; flat: Edge[] } {
  const upright: Edge[] = [], flat: Edge[] = [];
  for (const { points } of lines) for (const [i, b] of points.slice(1).entries()) {
    const a = points[i];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > long.h) upright.push({ at: a.x, from: Math.min(a.y, b.y), to: Math.max(a.y, b.y) });
    if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > long.w) flat.push({ at: a.y, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) });
  }
  return { upright, flat };
}

/**
 * What a drawing covers, as one area: in every row from its first line to its last one. The ends of a row are measured at its top
 * and at its foot, so the area follows a slanted edge, and a step where there is one. "" = there are no lines.
 */
export function areaOf(lines: readonly Line[]): string {
  if (!lines.length) return "";
  const { y, h } = around(lines.map((l) => l.box)), near = 0.05, rows = 100;
  const sides = lines.flatMap(({ points }) => points.slice(1).map((p, i) => (p.y < points[i].y ? [p, points[i]] : [points[i], p])));
  const flat = sides.filter(([a, b]) => b.y - a.y < near && Math.abs(b.x - a.x) > 2).map(([a]) => a.y);
  const edges = [...new Set([...Array.from({ length: rows + 1 }, (_, i) => y + (h * i) / rows), ...flat].map((v) => +v.toFixed(1)))].sort((a, b) => a - b);
  const levels = edges.slice(1).flatMap((foot, i) => [{ at: edges[i] + near, y: edges[i] }, { at: foot - near, y: foot }]).map((l) => ({ ...l, from: Infinity, to: -Infinity }));
  for (const [a, b] of sides) {
    let first = 0, end = levels.length;
    while (first < end) { const mid = (first + end) >> 1; if (levels[mid].at < a.y) first = mid + 1; else end = mid; }
    for (let i = first; i < levels.length && levels[i].at <= b.y; i++) {
      const l = levels[i], x = b.y > a.y ? a.x + ((b.x - a.x) * (l.at - a.y)) / (b.y - a.y) : a.x;
      l.from = Math.min(l.from, x);
      l.to = Math.max(l.to, x);
    }
  }
  const seen = levels.filter((l) => l.to >= l.from);
  const edge = (side: "from" | "to") => seen.map((l) => ({ x: rounded(l[side]), y: rounded(l.y) }))
    .filter((p, i, all) => !(all[i - 1]?.x === p.x && all[i + 1]?.x === p.x)); // only its corners
  return seen.length ? `M${[...edge("from"), ...edge("to").reverse()].map((p) => `${p.x} ${p.y}`).join("L")}Z` : "";
}

/** A picture without the lines that are completely inside of this box. One that can't be read stays as it is. */
export function linesOutside(picture: string, { x, y, w, h }: Box): string {
  const near = 0.5, lines = readLines(picture); // mm: a drawing out of a PDF isn't exact
  if (!lines.length) return picture;
  return lines.filter(({ box: b }) => b.x < x - near || b.y < y - near || b.x + b.w > x + w + near || b.y + b.h > y + h + near).map((l) => l.d).join("");
}

/** One line without what lies in the box, or (`keep`) only that. */
function cutLine(d: string, { x, y, w, h }: Box, keep = false): string {
  const hidden = (p: Point) => (p.x > x && p.x < x + w && p.y > y && p.y < y + h) !== keep;
  let out = "", whole = true, goesOn = false; // goesOn: the next part starts where the last one that is drawn ends
  for (const s of stepsOf(d).steps) {
    const { from, to, r } = s, arc = arcOf(s), far = arc ? arc.to - arc.from : 0;
    // the place at a share of its length, 0 to 1, and the shares where it goes over one of the four edges
    const at = (t: number): Point => (arc ? { x: arc.x + r * Math.cos(arc.from + t * far), y: arc.y + r * Math.sin(arc.from + t * far) }
      : { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) });
    const share = (angle: number) => { const full = 2 * Math.PI, on = ((angle - (arc?.from ?? 0)) * Math.sign(far)) % full; return (on < 0 ? on + full : on) / Math.abs(far); };
    const over = arc
      ? [...[x, x + w].map((e) => Math.acos((e - arc.x) / r)).flatMap((a) => [a, -a]), ...[y, y + h].map((e) => Math.asin((e - arc.y) / r)).flatMap((a) => [a, Math.PI - a])].map(share)
      : [...[x, x + w].map((e) => (e - from.x) / (to.x - from.x)), ...[y, y + h].map((e) => (e - from.y) / (to.y - from.y))];
    const stops = [0, ...over.filter((t) => t > 0 && t < 1).sort((a, b) => a - b), 1];
    let begin = -1; // of the part that is seen
    const draw = (end: number) => {
      if (begin < 0) return;
      const [p, q] = [at(begin), at(end)].map((o) => `${rounded(o.x)} ${rounded(o.y)}`);
      begin = -1;
      if (p === q) return;
      out += `${goesOn ? "" : `M${p}`}${arc ? `A${r} ${r} 0 0 ${s.clockwise ? 1 : 0} ` : "L"}${q}`;
      goesOn = true;
    };
    for (const [i, end] of stops.slice(1).entries()) {
      if (!hidden(at((stops[i] + end) / 2))) { if (begin < 0) begin = stops[i]; continue; }
      draw(stops[i]);
      whole = goesOn = false;
    }
    draw(1);
  }
  return whole ? d : out;
}

/**
 * A picture behind something that hides this box: what lies in the box is gone, and a line over its edge ends there. On paper
 * a white area would do. But in a DXF every line is there, also for people who take the drawing apart.
 */
export function cutOut(picture: string, box: Box): string {
  const { x, y, w, h } = box, lines = readLines(picture);
  if (!lines.length) return picture;
  return lines.map(({ d, box: b }) => (b.x >= x + w || b.x + b.w <= x || b.y >= y + h || b.y + b.h <= y ? d : cutLine(d, box))).join("");
}

/** Only what is seen of a picture through this box, a window for example. */
export const seenIn = (picture: string, box: Box): string => readLines(picture).map(({ d }) => cutLine(d, box, true)).join("");
