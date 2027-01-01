/**
 * What a project chooses for its cabinet (pure): the side of the lock, a handle in place of the maker's round locks, a master
 * key lock, a limit switch and a lamp. All of it goes into the pictures of the cabinet before anything is drawn, so every page
 * and every file shows the same. The symbols are in cabinetSymbols.ts.
 */
import { bodyIn } from "./cabinet";
import { around, linesOutside, mirrorLine, moveLine, readLines, type Line } from "./cabinetLines";
import type { InCabinet, PlateIn } from "./cabinetPanel";
import { coversOf, drawnCovers } from "./covers";
import {
  HANDLE, HANDLE_SIDE, KEY, keySide, lampFor, lampLines, LEVER, PLATE, rect, ROLLER, SWITCH, SWITCH_H, SWITCH_W, TAB, TAB_AND_DOOR, type Lamp,
} from "./cabinetSymbols";
import type { Box, Point } from "./geometry";
import type { CabinetGeometry, CabinetOptions, CabinetPictures, CabinetView, LayoutCabinet, Rect } from "./types";

type Body = CabinetGeometry["body"];
interface Round extends Point { r: number }

/** The round locks that the maker drew: circles in each other near one side of the door, the largest 20 to 40 mm wide. None if some are at the other side: then it isn't a door. */
function roundLocks(front: readonly Line[], { width_mm: w, height_mm: h }: Body): Round[] {
  const circles = front.filter(({ d, box }) => (d.match(/[MLA]/g) ?? []).join("") === "MAAAA" && Math.abs(box.w - box.h) < 0.5)
    .map(({ box }) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2, r: box.w / 2 }));
  const locks = circles.filter(({ x, y, r }) => r >= 10 && r <= 20 && x > 0 && x < w && Math.min(x, w - x) < 100 && y > 0 && y < h
    && circles.some((o) => o.r < r - 1 && Math.hypot(o.x - x, o.y - y) < 1));
  return locks.every((o) => Math.abs(o.x - locks[0].x) < 5) ? locks : [];
}

const middle = (all: readonly number[]): number => (Math.min(...all) + Math.max(...all)) / 2;
/** Where there are upright lines, longer than this. */
const uprights = (lines: readonly Line[], long: number): number[] => lines.flatMap(({ points }) =>
  points.slice(1).filter((p, i) => Math.abs(p.x - points[i].x) < 0.3 && Math.abs(p.y - points[i].y) > long).map((p) => p.x));
/** Where there are flat ones. */
const flats = (lines: readonly Line[], long: number): number[] => lines.flatMap(({ points }) =>
  points.slice(1).filter((p, i) => Math.abs(p.y - points[i].y) < 0.3 && Math.abs(p.x - points[i].x) > long).map((p) => p.y));

interface OpeningSide {
  right: boolean;
  /** half height of the door, or the middle of the maker's own handle */
  y: number;
  /** what is there already (from, to) */
  taken: [number, number][];
  round: Round[];
  /** the maker's own handle */
  own: boolean;
}

/** The side of the door that opens. null = two doors, they open in the middle. */
function openingSide(front: readonly Line[], body: Body): OpeningSide | null {
  const { width_mm: w, height_mm: h } = body, round = roundLocks(front, body);
  if (round.length) return { right: round[0].x > w / 2, y: middle(round.map((l) => l.y)), taken: round.map(({ y, r }) => [y - r, y + r]), round, own: false };
  if (uprights(front, 0.6 * h).some((x) => Math.abs(x - w / 2) < 0.1 * w)) return null;
  const small = (from: number, to: number) => front.map((l) => l.box).filter((b) => b.x > from - 1 && b.x + b.w < to + 1 && b.y > 0.3 * h && b.y + b.h < 0.7 * h);
  const left = small(0, 120), right = small(w - 120, w), own = right.length > left.length ? right : left;
  if (!own.length) return { right: false, y: h / 2, taken: [], round, own: false };
  const { y, h: high } = around(own);
  return { right: own === right, y: y + high / 2, taken: [[y, y + high]], round, own: true };
}

const inside = ({ box: b }: Line, { x, y, w, h }: Box): boolean => b.x >= x && b.y >= y && b.x + b.w <= x + w && b.y + b.h <= y + h;

/** How far the handle is from the edge: as far as the round locks were. Next to a glass it stands in the middle of what is free. */
function handleX(rest: readonly Line[], x: number, y: number, { width_mm: w }: Body): number {
  const air = 2;
  let left = 0, right = w;
  for (const { box } of rest) {
    if (box.y > y + LEVER || box.y + box.h < y - PLATE) continue;
    for (const edge of [box.x, box.x + box.w]) {
      if (edge < x) left = Math.max(left, edge);
      else right = Math.min(right, edge);
    }
  }
  return Math.min(x - left, right - x) < PLATE + air ? (left + right) / 2 : x;
}

/** The middle of the master key lock. Below what is at the start height, or above it; on the other side of it when there is no room. */
function keyY(place: "below" | "above" | number, start: number, taken: readonly [number, number][], high: number): number {
  if (typeof place === "number") return place;
  const near = 10, air = 40, hit = taken.find(([from, to]) => start + KEY > from - near && start - KEY < to + near);
  if (!hit) return start;
  const below = hit[1] + air + KEY, above = hit[0] - air - KEY;
  return (place === "above" ? [above, below] : [below, above]).find((y) => y >= KEY + near && y <= high - KEY - near) ?? below;
}

/** The front of the cabinet with the door on the other side: front, second door and frame as in a mirror. The panel and its nuts stay. */
function turned(pictures: CabinetPictures, { body: { width_mm: w }, panel, views }: CabinetGeometry): { shown: CabinetPictures; views: CabinetGeometry["views"] } {
  const shown = { ...pictures }, boxes = { ...views }, own = { x: panel.x_mm, y: panel.y_mm, w: panel.width_mm, h: panel.height_mm };
  for (const view of ["front", "door2", "inner"] as const) {
    const d = shown[view], b = boxes[view];
    if (d) shown[view] = readLines(view === "inner" ? linesOutside(d, own) : d).map((l) => mirrorLine(l.d, w)).join("");
    if (b) boxes[view] = { ...b, x_mm: w - b.x_mm - b.width_mm };
  }
  return { shown, views: boxes };
}

/** What people see of the inside: the edges of the frame. They can lie a little over the panel. */
function openingOf(inner: string, { body: { width_mm: w, height_mm: h }, panel: p }: CabinetGeometry): { left: number; right: number; top: number } {
  const frame = readLines(linesOutside(inner, { x: p.x_mm, y: p.y_mm, w: p.width_mm, h: p.height_mm })), over = 12;
  const long = uprights(frame, 0.5 * h), end = p.x_mm + p.width_mm;
  return {
    left: Math.max(0, ...long.filter((x) => x <= p.x_mm + over)),
    right: Math.min(w, ...long.filter((x) => x >= end - over)),
    top: Math.max(0, ...flats(frame, 0.5 * w).filter((y) => y <= p.y_mm + over)),
  };
}

export type Problems = Partial<Record<keyof CabinetOptions, string>>;

const TWO_DOORS = "This cabinet has two front doors. They open in the middle";

/** What this cabinet can't have, and why. */
function problemsOf({ body, views }: CabinetGeometry, pictures: CabinetPictures, side: OpeningSide | null): Problems {
  const f = views.front ?? { x_mm: 0, width_mm: body.width_mm }, out = [-f.x_mm, f.x_mm + f.width_mm - body.width_mm];
  const unreadable = (["front", "door2", "inner"] as const).some((v) => pictures[v] && !readLines(pictures[v]).length);
  return {
    ...(!side ? { side: `${TWO_DOORS}.`, master_key: `${TWO_DOORS}, so there is no place for it at the side.` }
      : unreadable ? { side: "The lines of this cabinet can't be turned." }
        : Math.abs(out[0] - out[1]) > 5 ? { side: "Something stands beside this cabinet, like a warning light. It would go to the other side, too." } : {}),
    ...(!side?.round.length && { lock: "The front of this cabinet has no round locks, so there is nothing to replace." }),
    ...(!lampFor(body.width_mm) && { lamp: `This cabinet is too narrow for a lamp: ${body.width_mm} mm.` }),
  };
}

/** Everything about the choices of a project that has to be worked out. */
function plan({ drawing: { geometry }, ...chosen }: LayoutCabinet, pictures: CabinetPictures) {
  const { body } = geometry, drawn = openingSide(readLines(pictures.front ?? ""), body), problems = problemsOf(geometry, pictures, drawn);
  const turn = !!chosen.side && !problems.side && !!drawn && (chosen.side === "right") !== drawn.right;
  const { shown, views } = turn ? turned(pictures, geometry) : { shown: { ...pictures }, views: { ...geometry.views } };
  const front = readLines(shown.front ?? ""), side = turn ? openingSide(front, body) : drawn;

  let handle: Point | null = null, rest: readonly Line[] = front;
  if (side?.round.length) {
    const places = side.round.map(({ x, y, r }) => ({ x: x - r - 0.6, y: y - r - 0.6, w: 2 * r + 1.2, h: 2 * r + 1.2 })), y = chosen.handle_y_mm ?? Math.round(side.y);
    rest = front.filter((l) => !places.some((p) => inside(l, p)));
    handle = { x: handleX(rest, side.round[0].x, y, body), y };
  }
  const placed = chosen.lock === "handle" ? handle : null; // without the choice only the place where it would be
  /** the handle on the door, the new one or the maker's own (from, to) */
  const grip: [number, number] | null = placed ? [placed.y - PLATE, placed.y + LEVER] : side?.own ? side.taken[0] : null;
  const keyAt = (place: NonNullable<CabinetOptions["master_key"]>) => side && keyY(place, placed?.y ?? Math.round(side.y), placed ? [grip!] : side.taken, body.height_mm);
  return { drawn, problems, shown, views, side, rest, handle, placed, grip, key: keyAt(chosen.master_key ?? "below"), usualKey: keyAt("below") };
}

export interface OptionFacts {
  /** The side of the lock as the maker drew it. null = two doors. */
  side: "left" | "right" | null;
  problems: Problems;
  /** The middle of the handle, mm from the top: where it is, or would be. null = there can't be one. */
  handle_y: number | null;
  /** A handle is there, the new one or the maker's own. */
  hasHandle: boolean;
  /** The same for the master key lock. */
  key_y: number | null;
  /** …and it lies on the handle: only where somebody typed its height. */
  keyOnHandle: boolean;
  lamp: Lamp | null;
}

/** For the window where people choose. */
export function optionFacts(cabinet: LayoutCabinet, pictures: CabinetPictures): OptionFacts {
  const { drawn, problems, handle, grip, key } = plan(cabinet, pictures), round = (y: number | null | undefined) => (y == null ? null : +y.toFixed(1));
  return {
    side: drawn && (drawn.right ? "right" : "left"), problems, handle_y: round(handle?.y), hasHandle: !!grip, key_y: round(key),
    keyOnHandle: key !== null && !!grip && key + KEY > grip[0] && key - KEY < grip[1],
    lamp: lampFor(cabinet.drawing.geometry.body.width_mm),
  };
}

/** Something in front of the panel. Its area hides what is behind it. Places as in the view. */
export interface InFront { area: Box; lines: string; text?: string }

/** A symbol on the front that people can move up and down. Heights are those of its middle, mm from the top. */
export interface Movable {
  what: "handle" | "master_key";
  lines: string;
  area: Box;
  y: number;
  /** without a height of its own: half height, or below the handle */
  usual: number;
  /** so far up and so far down, or it would leave the door */
  from: number;
  to: number;
}

export interface WithOptions<M extends PlateIn = InCabinet> {
  model: M;
  pictures: CabinetPictures;
  inFront: Partial<Record<CabinetView, InFront[]>>;
  movable: Movable[];
}

/** The cabinet of a project with these choices changed. undefined takes one away: nothing of it is left. */
export const choose = (cabinet: LayoutCabinet, change: CabinetOptions): LayoutCabinet =>
  Object.fromEntries(Object.entries({ ...cabinet, ...change }).filter(([, v]) => v !== undefined)) as unknown as LayoutCabinet;

/** What was chosen after one of these was moved there. Back at its usual place it has no height of its own. */
export const moved = ({ what, usual }: Movable, y: number): CabinetOptions =>
  (what === "handle" ? { handle_y_mm: y === usual ? undefined : y } : { master_key: y === usual ? "below" : y });

/** The cabinet as this project has it. Without a choice nothing is touched. What can't be there isn't drawn (`missingOptions` says why).
 *  What is on its doors and sides comes later, in front of all this (render/doorDrawing.ts). */
export function withOptions<M extends PlateIn>(model: M, pictures: CabinetPictures): WithOptions<M> {
  const { drawing, side: wanted, lock, master_key, limit_switch, lamp: light } = model.cabinet, { body } = drawing.geometry, chosen = { master_key, limit_switch, lamp: light };
  if (![wanted, lock, master_key, limit_switch, light].some(Boolean)) return { model, pictures, inFront: {}, movable: [] };
  const { shown, views, side, rest, placed, key, usualKey } = plan(model.cabinet, pictures), inFront: WithOptions["inFront"] = {}, movable: Movable[] = [];
  const sides = (["left", "right"] as const).filter((v) => views[v]);
  if (!sides.length) sides.push("right"); // the sheet has a plain outline there

  /** Put a symbol there. A view that the maker didn't draw is its outline from now on. */
  const add = (view: CabinetView, symbol: string, x: number, y: number, mirror: boolean): Pick<Movable, "lines" | "area"> => {
    const own = bodyIn(view, body), lines = moveLine(mirror ? mirrorLine(symbol, 0) : symbol, { x: -x, y: -y }, 1);
    const { x_mm, y_mm, width_mm, height_mm }: Rect = views[view] ?? { x_mm: 0, y_mm: 0, ...own };
    const area = around(readLines(lines).map((l) => l.box)), box = around([{ x: x_mm, y: y_mm, w: width_mm, h: height_mm }, area]);
    shown[view] = (shown[view] ?? rect(0, 0, own.width_mm, own.height_mm)) + lines;
    views[view] = { x_mm: box.x, y_mm: box.y, width_mm: box.w, height_mm: box.h };
    return { lines, area };
  };
  /** The door in a side view: its front, and where the cabinet begins behind it. From the right you see the front at the left. */
  const doorIn = (view: "left" | "right") => {
    const lines = readLines(shown[view] ?? ""), at = (x: number) => (view === "left" ? body.depth_mm - x : x);
    const xs = uprights(lines, 0.5 * body.height_mm).map(at).filter((x) => x < 60).sort((a, b) => a - b), face = xs[0] ?? 0;
    return { lines, at, face, thick: (xs.find((x) => x >= face + 18 && x <= face + 45) ?? face + 22) - face };
  };

  if (placed && side) {
    shown.front = rest.map((l) => l.d).join("");
    movable.push({ what: "handle", ...add("front", HANDLE, placed.x, placed.y, false), y: placed.y, usual: Math.round(side.y), from: PLATE, to: body.height_mm - LEVER });
    for (const view of sides) {
      const { lines, at, face } = doorIn(view), edge = at(face);
      const heads = side.round.map(({ y, r }) => ({ x: view === "left" ? edge - 0.5 : edge - 15, y: y - r - 2.5, w: 15.5, h: 2 * r + 5 }));
      if (lines.length) shown[view] = lines.filter((l) => !heads.some((h) => inside(l, h))).map((l) => l.d).join("");
      add(view, HANDLE_SIDE, edge, placed.y, view === "left");
    }
  }
  if (chosen.master_key && side && key !== null) {
    const x = side.right ? body.width_mm : 0;
    movable.push({ what: "master_key", ...add("front", TAB_AND_DOOR, x, key, side.right), y: key, usual: usualKey!, from: KEY, to: body.height_mm - KEY });
    add("inner", TAB, x, key, side.right);
    if (views.door2) add("door2", TAB, x, key, side.right);
    for (const view of sides) {
      const { at, face, thick } = doorIn(view);
      add(view, keySide(thick), at(face), key, view === "left");
    }
  }

  const { left, right, top } = openingOf(shown.inner ?? "", drawing.geometry), lamp = lampFor(body.width_mm);
  if (chosen.lamp && lamp) {
    const x = (body.width_mm - lamp.length) / 2, y = top + 1, from = Math.max(x, left), to = Math.min(x + lamp.length, right);
    inFront.inner = [{ area: { x: from, y, w: to - from, h: lamp.high }, lines: lampLines(lamp, x, y, left, right), text: lamp.name }]; // the second door hides it
  }
  if (chosen.limit_switch) {
    // the roller is 10 mm from the frame, on the side of the lock; with two doors beside their middle
    const mirror = !side?.right, edge = !side ? body.width_mm / 2 + 10 : side.right ? right - 10 : left + 10, corner = edge + (mirror ? ROLLER : -ROLLER);
    const piece = { area: { x: mirror ? corner - SWITCH_W : corner, y: top, w: SWITCH_W, h: SWITCH_H }, lines: moveLine(mirror ? mirrorLine(SWITCH, 0) : SWITCH, { x: -corner, y: -top }, 1) };
    (inFront.inner ??= []).push(piece);
    if (views.door2) inFront.door2 = [piece];
  }
  return { model: { ...model, cabinet: { ...model.cabinet, drawing: { ...drawing, geometry: { ...drawing.geometry, views } } } }, pictures: shown, inFront, movable };
}

/** The pictures as the maker drew them, with the lock on the side that this project has: without all that the project adds. */
export const makersPictures = ({ cabinet: { drawing, side }, plate }: PlateIn, pictures: CabinetPictures): CabinetPictures =>
  withOptions({ cabinet: { drawing, ...(side && { side }) }, plate }, pictures).pictures;

/** Where the locks of the front door are: the maker's round ones, or what this project has. */
export function lockAreas(layout: PlateIn, pictures: CabinetPictures): Box[] {
  const { pictures: { front = "" }, movable } = withOptions(layout, pictures);
  return [...movable.map((m) => m.area), ...roundLocks(readLines(front), layout.cabinet.drawing.geometry.body).map(({ x, y, r }) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }))];
}

const WORDS: Record<Exclude<keyof CabinetOptions, "handle_y_mm">, string> = {
  side: "The lock is on the side where the maker drew it.", lock: "The handle is not drawn.", master_key: "The master key lock is not drawn.",
  limit_switch: "The limit switch is not drawn.", lamp: "The lamp is not drawn.",
};

/** What this project wants and its cabinet can't have, in words. That happens after another cabinet was chosen. */
export function missingOptions(cabinet: LayoutCabinet, pictures: CabinetPictures): string[] {
  const { problems, drawn } = plan(cabinet, pictures), as = drawn && (drawn.right ? "right" : "left");
  return (Object.keys(WORDS) as (keyof typeof WORDS)[]).flatMap((what) =>
    (cabinet[what] && problems[what] && !(what === "side" && cabinet.side === as) ? [`${WORDS[what]} ${problems[what]}`] : []));
}

/** The choices in a few words, "" = none. */
export function optionsText({ drawing, side, lock, handle_y_mm, master_key, limit_switch, lamp, fans = [], filters = [] }: LayoutCabinet): string {
  const at = (y: number) => ` at ${+y.toFixed(1)} mm`, some = (name: string, { length: n }: unknown[]) => (n > 1 ? `${n} ${name}s` : n && name);
  const words = [
    side && `lock on the ${side}`, lock && `handle${handle_y_mm === undefined ? "" : at(handle_y_mm)}`,
    master_key && `master key lock${typeof master_key === "number" ? at(master_key) : ""}`, limit_switch && "limit switch",
    lamp && (lampFor(drawing.geometry.body.width_mm)?.name ?? "lamp"), some("fan", fans), some("filter", filters),
  ].filter(Boolean).join(", ");
  return words && words[0].toUpperCase() + words.slice(1);
}

/** What is wrong with the choices, in words. The heights belong to a cabinet, and another one can be lower. */
export function optionMistakes({ drawing: { geometry: { body: { height_mm: h } } }, side, lock, handle_y_mm, master_key, limit_switch, lamp, ...covers }: LayoutCabinet): string[] {
  const is = (v: unknown, ...known: unknown[]) => v === undefined || known.includes(v), number = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!is(side, "left", "right") || !is(lock, "handle") || !(is(handle_y_mm) || number(handle_y_mm)) || !(is(master_key, "below", "above") || number(master_key))
    || !is(limit_switch, true, false) || !is(lamp, true, false) || drawnCovers(covers).length < coversOf(covers).length) return ["this app doesn't know one of the options of the cabinet. Choose again in the tab Cabinet"];
  const off = (what: string, y: number, up: number, down: number) => (y - up < 0 || y + down > h ? [`the ${what}, ${+y.toFixed(1)} mm from the top, is outside of the door. The cabinet is ${h} mm high`] : []);
  return [
    ...(lock && handle_y_mm !== undefined ? off("handle", handle_y_mm, PLATE, LEVER) : []),
    ...(typeof master_key === "number" ? off("master key lock", master_key, KEY, KEY) : []),
  ];
}
