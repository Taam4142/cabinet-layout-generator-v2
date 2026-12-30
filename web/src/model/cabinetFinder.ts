/**
 * What is where in the drawing of a cabinet (pure): the views, the body, the maker's panel and the nuts that hold it.
 *
 * It only proposes. Every maker draws differently, so a person checks each size before the cabinet goes into the list,
 * and what isn't found stays empty instead of being guessed (CLAUDE.md §0). All places are in units of the drawing.
 */
import { boxOf, moveLine, readLine, type Line } from "./cabinetLines";
import type { Box, Point } from "./geometry";
import type { CabinetGeometry, CabinetPictures, CabinetView, Rect } from "./types";

/** What the DXF service answers (service/dxf_cabinet.py): y down, from the top left corner of what is drawn. */
export interface CabinetDrawing {
  units: string;
  lines: string[];
  texts: { text: string; x: number; y: number }[];
  /** Straight across ("x") or straight up ("y"): the two points it measures between, and the number it says. */
  dimensions: { axis: "x" | "y"; x1: number; y1: number; x2: number; y2: number; says: number }[];
  /** So many things of the file are missing in `lines`. */
  unread: number;
}

export interface FoundView {
  view: CabinetView;
  /** What the maker wrote below or above it. None = known by its place only. */
  title?: string;
  /** Everything that belongs to it, and the box round that. */
  lines: string[];
  box: Box;
  /** The cabinet itself, without a roof, a lamp or a handle that sticks out. */
  body: Box;
}

export interface FoundPanel {
  box: Box;
  /** The middle of each, and how big it is. */
  nuts: (Point & { d: number })[];
}

export interface FoundCabinet {
  views: FoundView[];
  /** What the maker wrote beside the cabinet, else as it is drawn. d = how deep; null without a side. */
  size: { w: number; h: number; d: number | null } | null;
  panel: FoundPanel | null;
  /** The maker's logo on the front. It stays off the sheets, so it isn't in the lines of the view. */
  logo: string[];
  /** One unit of the drawing in mm. null = the file doesn't say it, or it can't be true: one real size is needed. */
  mm: number | null;
}

type Span = [from: number, to: number];

/** Lines that touch each other, and the box round them. */
interface Group { box: Box; lines: Line[] }

const right = (b: Box): number => b.x + b.w;
const foot = (b: Box): number => b.y + b.h;
const both = (a: Box, b: Box): Box => boxOf([a, b, { x: right(a), y: foot(a) }, { x: right(b), y: foot(b) }]);
const contains = (b: Box, p: Point, by: number): boolean => p.x >= b.x - by && p.x <= right(b) + by && p.y >= b.y - by && p.y <= foot(b) + by;
const inside = (b: Box, a: Box, by: number): boolean => contains(b, a, by) && contains(b, { x: right(a), y: foot(a) }, by);
const smallest = <T>(list: readonly T[], of: (t: T) => number): T | undefined =>
  list.reduce<T | undefined>((a, b) => (a === undefined || of(b) < of(a) ? b : a), undefined);

/* ------------------------------- What belongs together ------------------------------- */

/** How big the drawing is, without something small that lies far away: 0.1 % of all lines on each side don't count. */
function sizeOf(lines: Line[]): number {
  const long = (l: Line) => l.points.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - l.points[i - 1].x, p.y - l.points[i - 1].y) : 0), 0);
  const ends = lines.map((l) => ({ l, long: long(l) })), all = ends.reduce((sum, e) => sum + e.long, 0);
  const edge = (of: (b: Box) => number) => {
    const sorted = [...ends].sort((a, b) => of(a.l.box) - of(b.l.box));
    let left = all / 1000;
    return of(sorted.find((e) => (left -= e.long) <= 0)!.l.box);
  };
  return Math.max(-edge((b) => -right(b)) - edge((b) => b.x), -edge((b) => -foot(b)) - edge((b) => b.y));
}

/** On a grid: things in the same cell, or in two cells next to each other, touch. */
function groupsOf(lines: Line[], cell: number): Group[] {
  const parent = new Map<number, number>(), WIDE = 2 ** 22;
  const root = (k: number): number => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    while (parent.get(k) !== r) { const up = parent.get(k)!; parent.set(k, r); k = up; }
    return r;
  };
  const first = lines.map(({ points }) => {
    let start = -1, before = -1;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i], steps = Math.max(1, Math.ceil((2 * Math.hypot(q.x - p.x, q.y - p.y)) / cell));
      for (let s = 0; s <= steps; s++) {
        const k = (Math.floor((p.x + ((q.x - p.x) * s) / steps) / cell) + 1) * WIDE + Math.floor((p.y + ((q.y - p.y) * s) / steps) / cell) + 1;
        if (k === before) continue;
        if (!parent.has(k)) parent.set(k, k);
        for (const dx of [-WIDE, 0, WIDE]) for (const dy of [-1, 0, 1]) if (parent.has(k + dx + dy)) parent.set(root(k + dx + dy), root(k));
        if (start < 0) start = k;
        before = k;
      }
    }
    return start;
  });
  const groups = new Map<number, Line[]>();
  first.forEach((k, i) => {
    if (k < 0) return;
    const r = root(k), old = groups.get(r);
    if (old) old.push(lines[i]); else groups.set(r, [lines[i]]);
  });
  return [...groups.values()].map((own) => ({ box: own.map((l) => l.box).reduce(both), lines: own }));
}

/* ------------------------------- Which view is which ------------------------------- */

type Kind = CabinetView | "side" | "other";

/** What a title says; null = it is no title. "Front inner view" is the inside, and "inside" is no side. */
export function kindOf(text: string): Kind | null {
  const t = text.trim().toLowerCase();
  const alone = /^(front|rear|back|top|bottom|inner|inside|open|side|(left|right)( side)?)$/.test(t);
  if (!alone && (t.length > 40 || !/\bview|\belevation|\bsection\b|\bdetail\b|ด้าน|ภายใน|รูปตัด/.test(t))) return null;
  const kinds: [Kind, RegExp][] = [
    ["other", /\b(section|detail|top|bottom|plan|rear|back)\b|ตัด|หลัง|ด้านบน|ด้านล่าง/],
    ["inner", /\b(inner|inside|internal|interior|open\w*|without door|door removed)\b|ด้านใน|ภายใน|เปิด/],
    ["left", /\bleft\b|ซ้าย/], ["right", /\bright\b|ขวา/], ["side", /\bside\b|ด้านข้าง/], ["front", /\bfront\b|ด้านหน้า/],
  ];
  return kinds.find(([, words]) => words.test(t))?.[0] ?? "other";
}

interface Named { group: Group; kind: Kind; title?: string }

/** Each title belongs to the group right above it, or right below it: one drawing always does it the same way. */
function byTitle(groups: Group[], drawing: CabinetDrawing, size: number): Named[] {
  const titles = drawing.texts.flatMap((t) => { const kind = kindOf(t.text); return kind ? [{ ...t, kind }] : []; });
  const tried = [true, false].map((above) => {
    const got = new Map<Group, { kind: Kind; title: string; far: number }>();
    for (const t of titles) {
      const far = ({ box }: Group) => {
        const gap = above ? t.y - foot(box) : box.y - t.y, beside = Math.max(0, box.x - t.x, t.x - right(box));
        return gap < -size / 100 ? Infinity : Math.abs(gap) + 2 * beside; // the frame of the sheet is round the title: never
      };
      const g = smallest(groups, far);
      if (!g || far(g) > size / 5) continue;
      const mine = { kind: t.kind, title: t.text, far: far(g) + (t.kind === "other" ? size : 0) }, old = got.get(g);
      if (!old || mine.far < old.far) got.set(g, mine);
    }
    return got;
  });
  const sum = (m: (typeof tried)[number]) => [...m.values()].reduce((s, t) => s + t.far, 0);
  const [above, below] = tried;
  const best = below.size > above.size || (below.size === above.size && sum(below) < sum(above)) ? below : above;
  return [...best].map(([group, { kind, title }]) => ({ group, kind, title }));
}

/** Without titles: the views of one cabinet stand in a row, with the same foot and the same height. A side is narrow. */
function byPlace(groups: Group[]): Named[] {
  const rows = groups.map(({ box: a }) => groups.filter(({ box: b }) =>
    Math.abs(foot(a) - foot(b)) < 0.01 * a.h && Math.abs(a.h - b.h) < 0.01 * a.h));
  const row = smallest(rows.filter((r) => r.length > 1), (r) => -r.reduce((s, { box }) => s + box.w * box.h, 0)) ?? [];
  const widest = Math.max(...row.map((g) => g.box.w));
  let first = true;
  return [...row].sort((a, b) => a.box.x - b.box.x).map((group) => {
    if (group.box.w < 0.75 * widest) return { group, kind: "side" };
    const kind = first ? "front" : "inner";
    first = false;
    return { group, kind };
  });
}

/* ------------------------------- Edges ------------------------------- */

interface LongLine { at: number; long: number }

/** Where straight lines are that reach over `least` or more, broken or not: upright ones by their x, others by their y. */
function longLines(lines: Line[], upright: boolean, least: number, off: number): LongLine[] {
  const bits: { at: number; from: number; to: number }[] = [];
  for (const { points } of lines) for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    const [a, b, s, e] = upright ? [p.x, q.x, p.y, q.y] : [p.y, q.y, p.x, q.x];
    if (Math.abs(a - b) <= off) bits.push({ at: a, from: Math.min(s, e), to: Math.max(s, e) });
  }
  bits.sort((a, b) => a.at - b.at);
  const out: LongLine[] = [];
  for (let i = 0, j = 0; i < bits.length; i = j) {
    while (j < bits.length && bits[j].at - bits[i].at <= off) j++;
    let covered = 0, end = -Infinity;
    for (const { from, to } of bits.slice(i, j).sort((a, b) => a.from - b.from)) {
      covered += Math.max(0, to - Math.max(from, end));
      end = Math.max(end, to);
    }
    if (covered >= least) out.push({ at: smallest(bits.slice(i, j), (b) => b.from - b.to)!.at, long: covered });
  }
  return out;
}

/** A dimension of the maker: from where to where, and how long that is by the number beside it. */
interface Said { span: Span; long: number }

/** What the maker measured inside of a box along one axis. */
const saidIn = (drawing: CabinetDrawing, box: Box, axis: "x" | "y", by: number, factor: number): Said[] => drawing.dimensions
  .filter((d) => d.axis === axis && contains(box, { x: d.x1, y: d.y1 }, by) && contains(box, { x: d.x2, y: d.y2 }, by))
  .map((d) => ({ d, ends: axis === "x" ? [d.x1, d.x2] : [d.y1, d.y2] }))
  .map(({ d, ends: [a, b] }) => {
    const drawn = Math.abs(b - a), says = d.says / factor;
    // less than half or more than twice as long: the number of a part, or a slip
    return { span: [Math.min(a, b), Math.max(a, b)], long: says > drawn / 2 && says < 2 * drawn ? says : drawn };
  });

/**
 * The two edges of the body in each of these views, which all show the same size. The smallest one has nothing in the way
 * (hooks, a lamp, a dimension line out of a PDF): so the others are as big, if they have two edges like that. A dimension
 * of the maker from edge to edge is more exact than any line, and the number in it is how `long` the body is.
 */
function sameSize(views: { edges: number[]; said: Said[] }[], high: number): { spans: Span[]; long: number } {
  const own = views.map(({ edges }): Span => [edges[0], edges[edges.length - 1]]);
  const least = Math.min(...own.map(([a, b]) => b - a)), off = ([a, b]: Span) => Math.abs(b - a - least);
  const spans = views.map(({ edges }, i) => {
    let j = 0; // a door can be filled with thousands of lines: never try each one with each other one
    const pairs = edges.flatMap((a): Span[] => {
      while (j < edges.length - 1 && edges[j] - a < least) j++;
      return [[a, edges[j]], [a, edges[Math.max(0, j - 1)]]];
    });
    return smallest(pairs.filter((s) => off(s) < high / 500), off) ?? own[i];
  });
  const beside = ({ a, b }: { a: number; b: number }) => Math.abs(a) + Math.abs(b);
  const exact = views.map((v, i) => smallest(
    v.said.map(({ span: [p, q], long }) => ({ a: p - spans[i][0], b: q - spans[i][1], long }))
      .filter(({ a, b }) => Math.abs(a) < high / 200 && Math.abs(b) < high / 200), beside));
  const best = smallest(exact.flatMap((e) => (e ? [e] : [])), beside) ?? { a: 0, b: 0, long: spans[0][1] - spans[0][0] };
  return {
    spans: spans.map(([from, to], i) => {
      const { a, b } = exact[i] ?? best;
      return [from + a, to + b];
    }),
    long: best.long,
  };
}

/**
 * In order. Upright: lines nearly as long as the view is high. Across: what reaches over half of its width, a sloping roof
 * too. Edges that are close together are no body (two lines of a hinge): then it is as big as its box.
 */
function edgesOf({ box }: Group, lines: Line[]): { x: number[]; y: number[] } {
  const orBox = (edges: number[], all: Span) => (edges[edges.length - 1] - edges[0] > (all[1] - all[0]) / 3 ? edges : all);
  const long = (upright: boolean, least: number) => longLines(lines, upright, least, box.h / 5000).map((l) => l.at);
  const x = orBox(long(true, 0.6 * box.h), [box.x, right(box)]), wide = 0.45 * (x[x.length - 1] - x[0]);
  const sloping = lines.filter((l) => l.box.w >= wide).flatMap((l) => [l.box.y, foot(l.box)]);
  return { x, y: orBox([...new Set([...long(false, wide), ...sloping])].sort((a, b) => a - b), [box.y, foot(box)]) };
}

/** Without the lines to a note. They stick out further than any roof, and what leads only to such a line belongs to it. */
function withoutNotes(lines: Line[], body: Box): Line[] {
  const isNear = (l: Line) => inside(body, l.box, 0.1 * body.h);
  const near = lines.filter(isNear), far = lines.filter((l) => !isNear(l));
  if (!far.length) return lines;
  const ends = (l: Line) => [l.points[0], l.points[l.points.length - 1]];
  const meets = (p: Point) => (l: Line) => ends(l).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < body.h / 1000);
  return near.filter((l) => !ends(l).some((p) => !contains(body, p, 0) && far.some(meets(p)) && !near.some((o) => o !== l && meets(p)(o))));
}

/* ------------------------------- The panel ------------------------------- */

/** Small round things: nuts, screws, holes. A nut is a hexagon with circles in it, so what overlaps is one thing. */
function roundThings(lines: Line[], least: number, most: number): FoundPanel["nuts"] {
  let open: Box[] = [];
  const done: Box[] = [];
  for (const { box } of lines.filter((l) => Math.max(l.box.w, l.box.h) <= most).sort((a, b) => a.box.x - b.box.x)) {
    done.push(...open.filter((o) => right(o) < box.x));
    open = open.filter((o) => right(o) >= box.x);
    const hit = open.filter((o) => o.y <= foot(box) && foot(o) >= box.y);
    open = [...open.filter((o) => !hit.includes(o)), hit.reduce(both, box)];
  }
  return [...done, ...open].filter((b) => Math.min(b.w, b.h) > 0.8 * Math.max(b.w, b.h) && b.w >= least && b.w <= most)
    .map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, d: (b.w + b.h) / 2 }));
}

/** The next two edges outside of two nuts, as far from the one as from the other. */
function around([a, b]: Span, d: number, lines: number[], spans: Span[], most: number, high: number): Span | null {
  const off = high / 400;
  const fits = ([p, q]: Span) => a - p > d / 4 && a - p <= most && Math.abs(a - p - (q - b)) <= off;
  const drawn = lines.filter((p) => p < a && a - p <= most).flatMap((p) => lines.map((q): Span => [p, q]).filter(fits)), said = spans.filter(fits);
  const near = Math.min(...[...drawn, ...said].map(([p]) => a - p));
  if (!Number.isFinite(near)) return null;
  return smallest(said.filter(([p]) => a - p <= near + high / 100), ([p]) => a - p)
    ?? smallest(drawn.filter(([p]) => a - p <= near + off), ([p, q]) => p - q)!; // two lines close together: a bent edge, the outer one counts
}

/** The smallest rectangle with the same nut in all four corners. A door with four screws looks like that too. */
function panelIn({ box, body }: Pick<FoundView, "box" | "body">, lines: Line[], drawing: CabinetDrawing, mm: number | null): FoundPanel | null {
  const nuts = roundThings(lines, mm ? 8 / mm : 0.004 * body.h, mm ? 30 / mm : 0.025 * body.h), off = body.h / 800;
  const same = (a: number, b: number) => Math.abs(a - b) <= off, alike = (a: number, b: number) => Math.min(a, b) > 0.8 * Math.max(a, b);
  const rows = nuts.flatMap((l) => {
    const row = nuts.filter((n) => same(n.y, l.y) && alike(n.d, l.d)).sort((a, b) => a.x - b.x);
    if (row.indexOf(l) > 1) return []; // a plate can be full of holes: only the outer ones can be its corners
    return row.slice(-2).filter((r) => r.x - l.x > 0.4 * body.w).map((r) => ({ l, r }));
  });
  const upright = longLines(lines, true, 0.3 * body.h, body.h / 5000), flat = longLines(lines, false, 0.3 * body.w, body.h / 5000);
  const edges = (all: LongLine[], side: number) => all.filter((l) => l.long >= 0.75 * side).map((l) => l.at);
  const said = (axis: "x" | "y") => saidIn(drawing, box, axis, off, 1).map((s) => s.span), spans = { x: said("x"), y: said("y") };
  const found = rows.flatMap((top) => rows.flatMap((low) => {
    const w = top.r.x - top.l.x, h = low.l.y - top.l.y;
    if (h < 0.4 * body.h || !same(top.l.x, low.l.x) || !same(top.r.x, low.r.x) || !alike(top.l.d, low.l.d)) return [];
    const x = around([top.l.x, top.r.x], top.l.d, edges(upright, h), spans.x, 0.15 * body.w, body.h);
    const y = around([top.l.y, low.l.y], top.l.d, edges(flat, w), spans.y, 0.15 * body.h, body.h);
    return x && y ? [{ box: { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] }, d: top.l.d, corners: [top.l, top.r, low.l, low.r] }] : [];
  }));
  const best = smallest(found, (f) => f.box.w * f.box.h);
  if (!best) return null;
  const [l, r] = best.corners.map((c) => nuts.filter((n) => same(n.x, c.x) && alike(n.d, best.d) && contains(best.box, n, 0)));
  return { box: best.box, nuts: [...l.filter((n) => r.some((m) => same(m.y, n.y))), ...r.filter((n) => l.some((m) => same(m.y, n.y)))] };
}

/* ------------------------------- All together ------------------------------- */

/** The maker's logo: many small lines high up on the door, wider than high. A lock is round, a handle is high. */
const logoOn = (lines: Line[], body: Box): Line[] => groupsOf(lines, body.h / 400).find(({ box, lines: own }) => own.length > 30
  && box.w > 1.3 * box.h && box.w < 8 * box.h && box.w < 0.2 * body.w && foot(box) < body.y + body.h / 3)?.lines ?? [];

const UNIT: Record<string, number> = { mm: 1, cm: 10, m: 1000, inches: 25.4, feet: 304.8 };

/** How much bigger it is than it is drawn: 1, or 10 in a drawing of 1:10. The dimensions know it, but one can be typed. */
function factorOf(drawing: CabinetDrawing, high: number): number {
  const all = drawing.dimensions.map((d) => ({ d, drawn: Math.abs(d.axis === "x" ? d.x2 - d.x1 : d.y2 - d.y1) }))
    .filter(({ drawn }) => drawn > high / 20).map(({ d, drawn }) => d.says / drawn).sort((a, b) => a - b);
  const middle = all[all.length >> 1] ?? 1, round = Number(middle.toPrecision(2)); // 1.003 is 1, and 25.4 stays 25.4
  return Math.abs(round / middle - 1) < 0.005 ? round : middle;
}

/** One unit in mm. What makes no cabinet of 0.2 to 3 m is wrong. */
const mmOf = (units: string, factor: number, body: Box): number | null =>
  [factor * (UNIT[units] ?? 1), factor].find((mm) => [body.w, body.h].every((v) => v * mm > 200 && v * mm < 3000)) ?? null;

export function findCabinet(drawing: CabinetDrawing): FoundCabinet {
  const lines = drawing.lines.map(readLine), size = lines.length ? sizeOf(lines) : 1, groups = groupsOf(lines, size / 400);
  const big = groups.filter(({ box }) => Math.min(box.w, box.h) > size / 50 && Math.max(box.w, box.h) > size / 20);
  const titled = byTitle(big, drawing, size), known = titled.some((v) => v.kind === "front") ? titled : byPlace(big);
  const named = known.filter((v) => v.kind !== "other");
  const front = smallest(named.filter((v) => v.kind === "front"), ({ group: { box } }) => -box.w * box.h);
  if (!front) return { views: [], size: null, panel: null, logo: [], mm: null };

  const heights = named.map((v) => v.group.box.h).sort((a, b) => a - b), high = heights[heights.length >> 1], factor = factorOf(drawing, high);
  const whole = named.filter((v) => v === front || (v.kind !== "front" && Math.abs(v.group.box.h - high) < 0.15 * high)).map((v) => {
    // a window in a door touches nothing, and still belongs to it
    const own = groups.filter((g) => g === v.group || inside(v.group.box, g.box, high / 500)).flatMap((g) => g.lines);
    const said = (axis: "x" | "y") => saidIn(drawing, v.group.box, axis, high / 200, factor), edges = edgesOf(v.group, own);
    return { ...v, own, x: { edges: edges.x, said: said("x") }, y: { edges: edges.y, said: said("y") } };
  }).sort((a, b) => a.group.box.x - b.group.box.x);

  const isSide = (v: Named) => v.kind !== "front" && v.kind !== "inner", ys = sameSize(whole.map((v) => v.y), high);
  const across = (side: boolean) => {
    const some = whole.filter((v) => isSide(v) === side), same = some.length ? sameSize(some.map((v) => v.x), high) : null;
    return { long: same?.long ?? null, of: new Map(some.map((v, i) => [v, same!.spans[i]])) };
  };
  const faces = across(false), sides = across(true);
  const views = whole.map((v, i) => {
    const x = (isSide(v) ? sides : faces).of.get(v)!, y = ys.spans[i], body = { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] };
    const own = withoutNotes(v.own, body);
    return { ...v, own, body, box: own.map((l) => l.box).reduce(both, body) };
  });
  const face = views.find((v) => v.kind === "front")!, logo = logoOn(face.own, face.body), mm = mmOf(drawing.units, factor, face.body);

  const open = views.filter((v) => v.kind === "inner").map((v) => ({ v, panel: panelIn(v, v.own, drawing, mm) }))
    .sort((a, b) => (a.v.title ?? "").localeCompare(b.v.title ?? "", undefined, { numeric: true }));
  const inner = [...open].reverse().find((i) => i.panel) ?? open[open.length - 1], door2 = open[open.indexOf(inner) - 1];
  const names = new Map<CabinetView, (typeof views)[number]>([["front", face]]);
  if (inner) names.set("inner", inner.v);
  if (door2) names.set("door2", door2.v);
  for (const v of views) if ((v.kind === "left" || v.kind === "right") && !names.has(v.kind)) names.set(v.kind, v);
  for (const v of views.filter((s) => s.kind === "side")) {
    const near = v.box.x > face.box.x ? "right" : "left"; // it is drawn on the side from which it is seen
    const name = names.has(near) ? (near === "right" ? "left" : "right") : near;
    if (!names.has(name)) names.set(name, v);
  }
  return {
    views: [...names].map(([view, v]) => ({
      view, ...(v.title && { title: v.title }), lines: v.own.filter((l) => !logo.includes(l)).map((l) => l.d), box: v.box, body: v.body,
    })),
    size: { w: faces.long!, h: ys.long, d: sides.long },
    panel: inner?.panel ?? null,
    logo: logo.map((l) => l.d),
    mm,
  };
}

/** The numbers and the pictures for the list, in real mm; null while a view, the panel or the scale is still missing. */
export function drawnCabinet({ views, size, panel, mm }: FoundCabinet): { geometry: CabinetGeometry; pictures: CabinetPictures } | null {
  const inner = views.find((v) => v.view === "inner");
  if (!inner || !size?.d || !panel || !mm) return null;
  const n = (v: number) => Math.round(v * mm * 100) / 100 + 0;
  const rect = (b: Box, zero: Point): Rect => ({ x_mm: n(b.x - zero.x), y_mm: n(b.y - zero.y), width_mm: n(b.w), height_mm: n(b.h) });
  return {
    geometry: {
      body: { width_mm: n(size.w), height_mm: n(size.h), depth_mm: n(size.d) },
      views: Object.fromEntries(views.map((v) => [v.view, rect(v.box, v.body)])),
      panel: rect(panel.box, inner.body),
      nuts: panel.nuts.map((o) => ({ x_mm: n(o.x - panel.box.x), y_mm: n(o.y - panel.box.y), d_mm: n(o.d) })),
    },
    pictures: Object.fromEntries(views.map((v) => [v.view, v.lines.map((d) => moveLine(d, v.body, mm)).join("")])),
  };
}
