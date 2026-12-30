/**
 * What somebody means who clicks into the picture of a cabinet drawing, or draws a box in it (pure). The answer goes
 * into the `Marks` for the finder. All places are in units of the drawing.
 */
import {
  contains, inside, longLines, middle, nutSize, roundThings, saidIn, smallest,
  type CabinetDrawing, type FoundCabinet, type FoundPanel, type FoundView, type Marks, type Span,
} from "./cabinetFinder";
import type { Line } from "./cabinetLines";
import type { Box, Point } from "./geometry";
import type { CabinetView } from "./types";

type Piece = [Point, Point];

/** The straight piece of a line that is nearest to a point, and how far away it is. */
function nearest({ points }: Line, p: Point): { far: number; piece: Piece } {
  let far = Infinity, piece: Piece = [p, p];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy;
    const t = long && Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long));
    const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
    if (d < far) [far, piece] = [d, [a, b]];
  }
  return { far, piece };
}

/** The line under the mouse. `reach`: so far beside it is still on it. */
export function lineAt(lines: readonly Line[], p: Point, reach: number): (Line & { piece: Piece }) | null {
  const hits = lines.filter((l) => contains(l.box, p, reach)).map((l) => ({ l, ...nearest(l, p) })).filter((h) => h.far <= reach);
  const best = smallest(hits, (h) => h.far);
  return best ? { ...best.l, piece: best.piece } : null;
}

/** The cabinet, after one of its edges has moved to the line under the mouse: on the left half the left edge, and so on. */
export function edgeTo(lines: readonly Line[], body: Box, p: Point, reach: number): Box | null {
  const straight = lineAt(lines.filter((l) => Math.max(l.box.w, l.box.h) > body.h / 50), p, reach);
  if (!straight) return null;
  const [a, b] = straight.piece, { x, y, w, h } = body, c = middle(body), off = body.h / 1000;
  const box = Math.abs(a.x - b.x) < off
    ? p.x < c.x ? { x: a.x, y, w: x + w - a.x, h } : { x, y, w: a.x - x, h }
    : Math.abs(a.y - b.y) < off ? (p.y < c.y ? { x, y: a.y, w, h: y + h - a.y } : { x, y, w, h: a.y - y }) : null;
  return box && box.w > 0 && box.h > 0 ? box : null;
}

/** A view with its lines, and the drawing that it is in. */
export interface Place { drawing: CabinetDrawing; view: Pick<FoundView, "box" | "body">; lines: Line[] }

/**
 * The two edges of the panel along one axis, when somebody means about these. A dimension of the maker from edge to edge
 * counts more than any line. The edge of a panel is bent, that is more than one line close together: the outer one counts.
 * The edges of the cabinet itself are none of its panel, also when they are within reach.
 */
function exactly({ drawing, view: { box, body }, lines }: Place, upright: boolean, about: (at: number[]) => Span, reach: number): Span | null {
  const start = upright ? body.x : body.y, end = start + (upright ? body.w : body.h), between = (v: number) => Math.min(v - start, end - v) > body.w / 100;
  const at = longLines(lines, upright, 0.3 * (upright ? body.h : body.w), body.h / 5000).map((l) => l.at).filter(between), [from, to] = about(at);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const off = ([a, b]: Span) => Math.max(Math.abs(a - from), Math.abs(b - to)), bent = body.h / 400;
  const said = saidIn(drawing, box, upright ? "x" : "y", body.h / 200, 1).map((s) => s.span).filter((s) => off(s) <= reach && s.every(between));
  return smallest(said, off) ?? [Math.min(from, ...at.filter((l) => l >= from - bent)), Math.max(to, ...at.filter((l) => l <= to + bent))];
}
const boxFrom = (x: Span | null, y: Span | null): Box | null =>
  (x && y && x[1] > x[0] && y[1] > y[0] ? { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] } : null);

/** The outline round a point: the next long lines on all four sides. The gap beside a panel is none. */
export function outlineAt(place: Place, p: Point): Box | null {
  const { w, h } = place.view.body, round = (from: number, upright: boolean) => exactly(place, upright,
    (at) => [Math.max(...at.filter((l) => l < from)), Math.min(...at.filter((l) => l > from))], h / 100);
  const box = boxFrom(round(p.x, true), round(p.y, false));
  return box && box.w > 0.3 * w && box.h > 0.3 * h ? box : null;
}

/** A box that was drawn by hand: its edges jump to what is beside them. */
export function onLines(place: Place, box: Box, reach: number): Box {
  const jump = ([from, to]: Span, upright: boolean) => exactly(place, upright, (at) => {
    const near = (edge: number) => smallest(at.filter((l) => Math.abs(l - edge) <= reach), (l) => Math.abs(l - edge)) ?? edge;
    return [near(from), near(to)];
  }, reach);
  return boxFrom(jump([box.x, box.x + box.w], true), jump([box.y, box.y + box.h], false)) ?? box;
}

/** The nuts after a click: the one under the mouse is taken off, or it is a new one. null = there is nothing round. */
export function nutsAfter(nuts: FoundPanel["nuts"], lines: Line[], body: Box, mm: number | null, p: Point): FoundPanel["nuts"] | null {
  const on = (n: FoundPanel["nuts"][number]) => Math.hypot(n.x - p.x, n.y - p.y) <= n.d / 2;
  if (nuts.some(on)) return nuts.filter((n) => !on(n));
  const [least, most] = nutSize(body, mm), more = roundThings(lines, least / 2, 2 * most).find(on);
  return more ? [...nuts, more] : null;
}

/** Lines that somebody picked: out, if one of them belongs to a view now, else back in. */
export function turnLines(marks: Marks, picked: readonly Line[], views: readonly FoundView[]): Marks {
  const on = new Set(views.flatMap((v) => v.lines)), old = marks.lines ?? new Map<string, boolean>();
  // one outside of all views can still be in the way: it may join two of them
  const out = picked.some((l) => on.has(l.d) || (!old.has(l.d) && !views.some((v) => inside(v.box, l.box))));
  return { ...marks, lines: new Map([...old, ...picked.map((l) => [l.d, !out] as const)]) };
}

/** The cabinet itself in one view, as somebody showed it. */
export const withBody = (marks: Marks, { box }: FoundView, body: Box): Marks =>
  ({ ...marks, bodies: [...(marks.bodies ?? []).filter((b) => !contains(box, middle(b))), body] });

/* ------------------------------- One thing after the other ------------------------------- */

/** What can be shown by hand: a view (a side that isn't known yet: "side"), where the cabinet ends, and the rest. */
export type Tool = CabinetView | "side" | "edges" | "panel" | "nuts" | "lines";
export interface Scene { drawing: CabinetDrawing; /** all of it */ lines: readonly Line[]; marks: Marks; found: FoundCabinet }

/** What has to be shown by hand next, because the app didn't find it. null = nothing. */
export function toMark({ marks, found }: Pick<Scene, "marks" | "found">): "front" | "inner" | "side" | "panel" | null {
  const open = (...views: CabinetView[]) => !found.views.some((v) => views.includes(v.view)) && views.some((v) => marks.views?.[v] !== null);
  if (open("front")) return "front";
  if (open("inner")) return "inner";
  if (open("left", "right")) return "side";
  return !found.panel && found.views.some((v) => v.view === "inner") ? "panel" : null;
}

/** The view that shows the panel: the inside, or the front of a cabinet without one. */
export const panelView = ({ marks, found }: Pick<Scene, "marks" | "found">): FoundView | undefined =>
  found.views.find((v) => v.view === "inner") ?? (marks.views?.inner === null ? found.views.find((v) => v.view === "front") : undefined);

/** The marks after a click, or after a box that was drawn. A text = it meant nothing, and why. */
export function mark(tool: Tool, where: Point | Box, { drawing, lines, marks, found }: Scene, reach: number): Marks | string {
  const box = "w" in where ? where : null, p = box ? middle(box) : where;
  const linesOf = (v: FoundView) => { const own = new Set(v.lines); return lines.filter((l) => own.has(l.d)); };

  if (tool === "lines") {
    const one = box ? null : lineAt(lines, p, reach), picked = box ? lines.filter((l) => inside(box, l.box)) : one ? [one] : [];
    if (!picked.length) return box ? "No line lies completely in this box." : "There is no line here.";
    return turnLines(marks, picked, found.views);
  }
  if (tool === "edges") {
    const view = smallest(found.views.filter((v) => contains(v.box, p, reach)), (v) => v.box.w), body = view && edgeTo(linesOf(view), view.body, p, reach);
    if (!view) return "There is no view here.";
    return body ? withBody(marks, view, body) : "There is no straight line here.";
  }
  if (tool === "panel") {
    const view = panelView({ marks, found });
    if (!view) return "Mark the inside view first.";
    if (!contains(view.body, p)) return view.view === "inner" ? "That is not in the inside view." : "That is not in the front view.";
    const place = { drawing, view, lines: linesOf(view) }, panel = box ? onLines(place, box, reach) : outlineAt(place, p);
    return panel ? { ...marks, panel } : "There is no outline round this place. Draw a box along the edges of the panel instead.";
  }
  if (tool === "nuts") {
    const view = panelView({ marks, found });
    if (!view || !found.panel) return "Mark the panel first.";
    const nuts = contains(found.panel.box, p) ? nutsAfter(found.panel.nuts, linesOf(view), view.body, found.mm, p) : null;
    return nuts ? { ...marks, nuts } : "There is nothing round here. Zoom in and click into a nut of the panel.";
  }
  if (!box) return "Press at one corner of the view, drag to the other corner, and let go.";
  if (!lines.some((l) => inside(box, l.box, box.h / 100))) return "There is nothing in this box.";
  const front = found.views.find((v) => v.view === "front"), side = front && p.x < middle(front.box).x ? "left" : "right"; // seen from there
  return { ...marks, views: { ...marks.views, [tool === "side" ? side : tool]: box } };
}

/** This file has no such view. */
export function without(view: CabinetView | "side", { marks, found }: Pick<Scene, "marks" | "found">): Marks {
  const other = view === "left" ? "right" : view === "right" ? "left" : null; // else the app takes the same drawing for the other side
  const noSide = view === "side" || (other && !found.views.some((v) => v.view === other));
  return { ...marks, views: { ...marks.views, ...(noSide ? { left: null, right: null } : { [view]: null }) } };
}

/** The side view shows the other side. */
export const turnSides = ({ views = {}, turned, ...rest }: Marks): Marks =>
  ({ ...rest, turned: !turned, views: { ...views, left: views.right, right: views.left } });
