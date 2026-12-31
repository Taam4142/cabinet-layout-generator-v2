/**
 * What a project has on the front door of its cabinet (pure): one handle in place of the maker's round locks, and a master
 * key lock at the side of the door. Nobody has a drawing of these two. They are symbols, made after pictures (engineer,
 * 2026-12-31: "just estimate it"), so their sizes are never printed.
 * They go into the pictures of the cabinet before anything is drawn, so every page and every file shows the same.
 */
import { bodyIn } from "./cabinet";
import { around, moveLine, readLines, type Line } from "./cabinetLines";
import type { InCabinet } from "./cabinetPanel";
import type { Box, Point } from "./geometry";
import type { Cabinet, CabinetGeometry, CabinetPictures, CabinetView, LayoutCabinet, Rect } from "./types";

/* The symbols, in mm. Lines as in cabinetLines.ts. */
const circle = (x: number, y: number, r: number): string =>
  `M${x + r} ${y}A${r} ${r} 0 0 1 ${x} ${y + r}A${r} ${r} 0 0 1 ${x - r} ${y}A${r} ${r} 0 0 1 ${x} ${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const rect = (x: number, y: number, w: number, h: number): string => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;

/** A round plate, and a lever that hangs down in front of it. 0 = the middle of the plate. */
const PLATE = 27.5, LEVER = 104;
const HANDLE = `M10.6 25.38A${PLATE} ${PLATE} 0 0 0 ${PLATE} 0A${PLATE} ${PLATE} 0 0 0 0 -${PLATE}A${PLATE} ${PLATE} 0 0 0 -${PLATE} 0A${PLATE} ${PLATE} 0 0 0 -10.6 25.38`
  + `M-3 -22.5L-11.3 -2.3L-11.2 7L-5.7 ${LEVER}L5.7 ${LEVER}L11.2 7L11.3 -2.3L3 -22.5Z` + "M-11.2 7L0 9L11.2 7" + "M-6.4 92L6.4 92" + circle(0, -19, 2.6) + `M0 -16L0 ${LEVER}`;
/** From the side: the door begins at 0 and goes to the right. */
const HANDLE_SIDE = rect(-6.5, -PLATE, 6.5, 2 * PLATE) + rect(-27.5, -12.3, 21, 24.6) + "M-12 -12.3L-12 12.3"
  + "M-27.5 -25.8L-42 -25.8L-42 10L-37 90L-31 102L-21 104.5L-21 98L-27.5 95Z" + "M-37.5 -25.8L-37.5 10L-34 90";

/** The part on the cabinet, beside the door: a tab with a hole for the padlock. 0 = the left edge of the cabinet. */
const KEY = 26; // half as high as the lock
const TAB = `M0 -${KEY}L-10 -${KEY}L-13 -24L-30 11L-30.5 18L-27 24L-20 ${KEY}L0 ${KEY}` + circle(-17, 13.5, 6.5);
/** …and the part on the door, with two bolts. */
const TAB_AND_DOOR = `${TAB}M0 -${KEY}L34 -${KEY}L38 -22L38 22L34 ${KEY}L0 ${KEY}Z` + circle(21, -12.5, 11) + circle(21, 12.5, 11);
/** From the side: a door as thick as this, and the cabinet behind it. */
const keySide = (door: number): string => rect(0, -KEY, door, 2 * KEY) + rect(door + 1, -KEY, 31, 2 * KEY) + circle(door + 17, -12.5, 11) + circle(door + 17, 12.5, 11)
  + "M0 -22L-5 -20L-7 -12.5L-5 -5L0 -3" + "M0 3L-5 5L-7 12.5L-5 20L0 22";

/** As seen in a mirror that stands at 0. */
const mirrored = (d: string): string =>
  d.replace(/([ML])(-?[\d.]+)/g, (_all, to: string, x: string) => to + -Number(x)).replace(/ 0 0 ([01]) (-?[\d.]+)/g, (_all, turn: string, x: string) => ` 0 0 ${1 - Number(turn)} ${-Number(x)}`);

interface Round extends Point { r: number }
type Body = CabinetGeometry["body"];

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

/** The side of the door that opens: its middle, and what is there already (from, to). null = two doors, they open in the middle. */
function openingSide(front: readonly Line[], round: readonly Round[], { width_mm: w, height_mm: h }: Body): { right: boolean; y: number; taken: [number, number][] } | null {
  if (round.length) return { right: round[0].x > w / 2, y: middle(round.map((l) => l.y)), taken: round.map(({ y, r }) => [y - r, y + r]) };
  if (uprights(front, 0.6 * h).some((x) => Math.abs(x - w / 2) < 0.1 * w)) return null;
  const small = (from: number, to: number) => front.map((l) => l.box).filter((b) => b.x > from - 1 && b.x + b.w < to + 1 && b.y > 0.3 * h && b.y + b.h < 0.7 * h);
  const left = small(0, 120), right = small(w - 120, w), own = right.length > left.length ? right : left; // the maker's own handle
  if (!own.length) return { right: false, y: h / 2, taken: [] };
  const { y, h: high } = around(own);
  return { right: own === right, y: y + high / 2, taken: [[y, y + high]] };
}

/** At half height, as far from the edge as the round locks were. Next to a glass it stands in the middle of what is free. */
function handlePlace(rest: readonly Line[], round: readonly Round[], { width_mm: w }: Body): Point {
  const { x } = round[0], y = middle(round.map((l) => l.y)), air = 2;
  let left = 0, right = w;
  for (const { box } of rest) {
    if (box.y > y + LEVER || box.y + box.h < y - PLATE) continue;
    for (const edge of [box.x, box.x + box.w]) {
      if (edge < x) left = Math.max(left, edge);
      else right = Math.min(right, edge);
    }
  }
  return { x: Math.min(x - left, right - x) < PLATE + air ? (left + right) / 2 : x, y };
}

/** Beside the middle of the door. If a handle is there, above it. */
function keyPlace(y: number, taken: readonly [number, number][]): number {
  const near = 10, above = 56.5;
  for (let hit; (hit = taken.find(([from, to]) => y + KEY > from - near && y - KEY < to + near));) y = hit[0] - above - KEY;
  return Math.max(y, KEY + near);
}

const inside = ({ box: b }: Line, { x, y, w, h }: Box): boolean => b.x >= x && b.y >= y && b.x + b.w <= x + w && b.y + b.h <= y + h;

/** The cabinet as this project has it. Without a choice nothing is touched. What can't be there isn't drawn (`lockProblem` says why). */
export function withLocks(model: InCabinet, pictures: CabinetPictures): { model: InCabinet; pictures: CabinetPictures } {
  const { lock, master_key, drawing } = model.cabinet, { body } = drawing.geometry;
  if (!lock && !master_key) return { model, pictures };
  const views = { ...drawing.geometry.views }, shown = { ...pictures };
  const front = readLines(pictures.front ?? ""), round = roundLocks(front, body), side = openingSide(front, round, body);
  const sides = (["left", "right"] as const).filter((v) => views[v]);
  if (!sides.length) sides.push("right"); // the sheet has a plain outline there

  /** Put a symbol there. A view that the maker didn't draw is its outline from now on. */
  const add = (view: CabinetView, symbol: string, x: number, y: number, mirror: boolean) => {
    const own = bodyIn(view, body), lines = moveLine(mirror ? mirrored(symbol) : symbol, { x: -x, y: -y }, 1);
    const { x_mm, y_mm, width_mm, height_mm }: Rect = views[view] ?? { x_mm: 0, y_mm: 0, ...own };
    const box = around([{ x: x_mm, y: y_mm, w: width_mm, h: height_mm }, ...readLines(lines).map((l) => l.box)]);
    shown[view] = (shown[view] ?? rect(0, 0, own.width_mm, own.height_mm)) + lines;
    views[view] = { x_mm: box.x, y_mm: box.y, width_mm: box.w, height_mm: box.h };
  };
  /** The door in a side view: its front, and where the cabinet begins behind it. From the right you see the front at the left. */
  const doorIn = (view: "left" | "right") => {
    const lines = readLines(shown[view] ?? ""), at = (x: number) => (view === "left" ? body.depth_mm - x : x);
    const xs = uprights(lines, 0.5 * body.height_mm).map(at).filter((x) => x < 60).sort((a, b) => a - b), face = xs[0] ?? 0;
    return { lines, at, face, thick: (xs.find((x) => x >= face + 18 && x <= face + 45) ?? face + 22) - face };
  };

  const taken = [...(side?.taken ?? [])];
  if (lock === "handle" && round.length) {
    const places = round.map(({ x, y, r }) => ({ x: x - r - 0.6, y: y - r - 0.6, w: 2 * r + 1.2, h: 2 * r + 1.2 }));
    const rest = front.filter((l) => !places.some((p) => inside(l, p))), { x, y } = handlePlace(rest, round, body);
    shown.front = rest.map((l) => l.d).join("");
    add("front", HANDLE, x, y, false);
    for (const view of sides) {
      const { lines, at, face } = doorIn(view), edge = at(face);
      const heads = round.map(({ y: mid, r }) => ({ x: view === "left" ? edge - 0.5 : edge - 15, y: mid - r - 2.5, w: 15.5, h: 2 * r + 5 }));
      if (shown[view]) shown[view] = lines.length ? lines.filter((l) => !heads.some((h) => inside(l, h))).map((l) => l.d).join("") : shown[view];
      add(view, HANDLE_SIDE, edge, y, view === "left");
    }
    taken.splice(0, taken.length, [y - PLATE, y + LEVER]);
  }
  if (master_key && side) {
    const y = keyPlace(side.y, taken), x = side.right ? body.width_mm : 0;
    add("front", TAB_AND_DOOR, x, y, side.right);
    add("inner", TAB, x, y, side.right);
    if (views.door2) add("door2", TAB, x, y, side.right);
    for (const view of sides) {
      const { at, face, thick } = doorIn(view);
      add(view, keySide(thick), at(face), y, view === "left");
    }
  }
  return { model: { ...model, cabinet: { ...model.cabinet, drawing: { ...drawing, geometry: { ...drawing.geometry, views } } } }, pictures: shown };
}

export type LockChoice = keyof Pick<LayoutCabinet, "lock" | "master_key">;

/** Why this cabinet can't have it, or null. */
export function lockProblem(what: LockChoice, { geometry: { body } }: Cabinet, pictures: CabinetPictures): string | null {
  const front = readLines(pictures.front ?? ""), round = roundLocks(front, body);
  if (what === "lock") return round.length ? null : "The front of this cabinet has no round locks, so there is nothing to replace.";
  return openingSide(front, round, body) ? null : "This cabinet has two front doors. They open in the middle, so there is no place for it at the side.";
}

/** What this project wants and its cabinet can't have, in words. That happens after another cabinet was chosen. */
export function missingLocks({ drawing, lock, master_key }: LayoutCabinet, pictures: CabinetPictures): string[] {
  const wanted = [["handle", "lock", lock], ["master key lock", "master_key", master_key]] as const;
  return wanted.flatMap(([name, what, on]) => { const why = on && lockProblem(what, drawing, pictures); return why ? [`The ${name} is not drawn. ${why}`] : []; });
}

/** A choice of the locks. Off = as the maker drew it. */
export function chooseLock(cabinet: LayoutCabinet, what: LockChoice, on: boolean): LayoutCabinet {
  const next = { ...cabinet };
  if (!on) delete next[what];
  else if (what === "lock") next.lock = "handle";
  else next.master_key = true;
  return next;
}
