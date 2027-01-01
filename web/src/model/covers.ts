/**
 * Fans and filters on the sides of the cabinet (pure). A project has up to two of each, and every one has its side, its size and its
 * height. What is drawn is the cover that people see from outside, always in the middle of the side (cabinetSides.ts). How it looks:
 * render/doorDrawing.ts.
 */
import { SIDES, type SideAreas } from "./cabinetSides";
import { lettersAbove, lettersBelow, lettersHigh, type Letters } from "./doorLetters";
import type { Box } from "./geometry";
import type { Cabinet, Cover, LayoutCabinet } from "./types";

export type CoverKind = "fan" | "filter";
export const COVER_KINDS: readonly CoverKind[] = ["fan", "filter"];
/** So wide and so high is the cover of a fan or filter with so many inches, in mm (engineer's design, 2026-12-27). */
export const COVER_MM: Record<Cover["inch"], number> = { 4: 150, 6: 255 };
/** So many of each can there be. */
export const MOST_COVERS = 2;

const LIST = { fan: "fans", filter: "filters" } as const;
/** Where the first one goes: a fan to the top of one side, a filter to the bottom of the other. `at` = a share of the height: 300 and
 *  930 mm on a cabinet of 1200, as in the engineer's design. */
const START: Record<CoverKind, Pick<Cover, "side" | "inch"> & { at: number }> = { fan: { side: "right", inch: 6, at: 0.25 }, filter: { side: "left", inch: 4, at: 0.774 } };

type Covers = Pick<LayoutCabinet, "fans" | "filters">;

export interface PlacedCover extends Cover {
  /** "fan1": its place in the list. */
  id: string;
  kind: CoverKind;
  /** "Fan 1" */
  name: string;
  /** 0 = a size that this app doesn't know */
  mm: number;
}
/** All of them, fans first. */
export const coversOf = (c: Covers): PlacedCover[] => COVER_KINDS.flatMap((kind) => (c[LIST[kind]] ?? [])
  .map((o, i) => ({ ...o, kind, id: `${kind}${i + 1}`, name: `${kind === "fan" ? "Fan" : "Filter"} ${i + 1}`, mm: COVER_MM[o.inch] ?? 0 })));
/** Those that can be drawn. Another side or size is a mistake in the list, and people can choose again. */
export const drawnCovers = (c: Covers): PlacedCover[] => coversOf(c).filter((o) => o.mm > 0 && SIDES.includes(o.side));
export const isCover = (id: string): boolean => /^(fan|filter)\d+$/.test(id);

/** What it is, on the drawing and in the parts list. */
export const coverModel = ({ kind, inch }: Pick<PlacedCover, "kind" | "inch">): string => `${kind.toUpperCase()} ${inch} in.`;

/** What has to be known to find a place: the free field of each side, and the room between two covers, for the text of the lower one. */
export interface SideRoom { areas: SideAreas; air: number }

/** So far up and down can the middle of a cover be, in whole mm. null = it is too large for this side. */
export function coverRange(mm: number, { y, w, h }: Box): { from: number; to: number } | null {
  return mm <= w && mm <= h ? { from: Math.ceil(y + mm / 2), to: Math.floor(y + h - mm / 2) } : null;
}

/** A door is at least so thick, mm. */
const DOOR = 20;
/** This size can't be on any side of this cabinet, because that isn't deep enough. Where the app finds too little room in the drawing it only
 *  warns: a drawing can be another one than it expects, and then people know better. */
export const neverFits = (inch: Cover["inch"], { geometry: { body } }: Cabinet): boolean => COVER_MM[inch] > body.depth_mm - DOOR;

/** Why there can't be one more of this kind, in words. "" = there can. `room`: null = the drawing of the cabinet is still on its way. */
export function noMore(c: LayoutCabinet, kind: CoverKind, room: SideRoom | null): string {
  if (!room) return "The drawing of the cabinet is still on its way";
  if (neverFits(4, c.drawing)) return `This cabinet is not deep enough: ${+c.drawing.geometry.body.depth_mm.toFixed(1)} mm with its door, and the smallest cover is ${COVER_MM[4]} mm wide`;
  return coversOf(c).filter((o) => o.kind === kind).length < MOST_COVERS ? "" : `${MOST_COVERS} are the most`;
}

const STEP = 5; // mm
const near = (mm: number, round = Math.round): number => round(mm / STEP) * STEP;
/** The height for a cover: where it is, if it is on its side there and nothing else is. Else the nearest place below what is in its way, or above that. */
function heightFor(me: PlacedCover, others: readonly PlacedCover[], { areas, air }: SideRoom): number {
  const range = areas[me.side] && coverRange(me.mm, areas[me.side]), there = others.filter((o) => o.side === me.side && o.mm);
  if (!range) return me.y_mm;
  const wanted = me.y_mm < range.from ? Math.min(range.to, near(range.from, Math.ceil)) : me.y_mm > range.to ? Math.max(range.from, near(range.to, Math.floor)) : me.y_mm;
  for (const room of [air, 0]) { // rather without room for a text than on top of each other
    const need = (o: PlacedCover) => (o.mm + me.mm) / 2 + room;
    const free = (y: number) => y >= range.from && y <= range.to && there.every((o) => Math.abs(o.y_mm - y) >= need(o));
    if (free(wanted)) return wanted;
    const below = there.map((o) => near(o.y_mm + need(o), Math.ceil)).filter((y) => y > wanted && free(y));
    const above = there.map((o) => near(o.y_mm - need(o), Math.floor)).filter((y) => y < wanted && free(y));
    if (below.length) return Math.min(...below);
    if (above.length) return Math.max(...above);
  }
  return wanted;
}

/** `f` changes one of them, null takes it away. An empty list is none: nothing of it is left in the project. */
function edit(c: LayoutCabinet, f: (o: PlacedCover) => Cover | null): LayoutCabinet {
  const { fans: _, filters: __, ...rest } = c, all = coversOf(c);
  const lists = COVER_KINDS.map((kind) => [LIST[kind], all.filter((o) => o.kind === kind).flatMap((o) => f(o) ?? []).map(({ side, inch, y_mm, depth_mm }) => ({ side, inch, y_mm, ...(depth_mm !== undefined && { depth_mm }) }))] as const);
  return { ...rest, ...Object.fromEntries(lists.filter(([, list]) => list.length)) };
}
/** This one at the height that is right for it. */
const settle = (c: LayoutCabinet, id: string, room: SideRoom, others = coversOf(c).filter((o) => o.id !== id)): LayoutCabinet =>
  edit(c, (o) => (o.id === id ? { ...o, y_mm: heightFor(o, others, room) } : o));

/** One more. The first one goes where such things usually are, the second one to the other side. `at` = somebody let it go there. */
export function addCover(c: LayoutCabinet, kind: CoverKind, room: SideRoom, at?: Pick<Cover, "side" | "y_mm">): { cabinet: LayoutCabinet; id: string } {
  const { [LIST[kind]]: list = [] } = c, [before] = list, start = START[kind];
  const side = at?.side ?? (!before ? start.side : before.side === "right" ? "left" : "right"), wanted = before?.inch ?? start.inch;
  const one: Cover = { side, inch: coverRange(COVER_MM[wanted], room.areas[side]) ? wanted : 4, y_mm: near(at?.y_mm ?? start.at * c.drawing.geometry.body.height_mm) };
  const id = `${kind}${list.length + 1}`;
  return { cabinet: settle({ ...c, [LIST[kind]]: [...list, one] }, id, room), id };
}

/** So many of this kind: new ones come, or the last ones go. */
export function countCovers(c: LayoutCabinet, kind: CoverKind, n: number, room: SideRoom): LayoutCabinet {
  const now = coversOf(c).filter((o) => o.kind === kind);
  return now.length < n ? countCovers(addCover(c, kind, room).cabinet, kind, n, room) : removeCovers(c, now.slice(n).map((o) => o.id));
}

/** Another side or another size. It stays as high as it is, if it can. A depth that somebody typed was that of the other size. */
export const changeCover = (c: LayoutCabinet, id: string, change: Partial<Pick<Cover, "side" | "inch">>, room: SideRoom): LayoutCabinet =>
  settle(edit(c, (o) => (o.id === id ? { ...o, ...(change.inch && { depth_mm: undefined }), ...change } : o)), id, room);
/** So far it reaches into the cabinet. */
export const deepCover = (c: LayoutCabinet, id: string, depth_mm: number): LayoutCabinet => edit(c, (o) => (o.id === id ? { ...o, depth_mm } : o));

/** What somebody types or moves stays as it is. If it can't be there, the list of mistakes says so. */
export const moveCovers = (c: LayoutCabinet, ids: readonly string[], dy: number): LayoutCabinet =>
  (ids.some(isCover) ? edit(c, (o) => (ids.includes(o.id) ? { ...o, y_mm: Math.round((o.y_mm + dy) * 100) / 100 + 0 } : o)) : c); // + 0: never -0
export const removeCovers = (c: LayoutCabinet, ids: readonly string[]): LayoutCabinet => (ids.some(isCover) ? edit(c, (o) => (ids.includes(o.id) ? null : o)) : c);

/** After another cabinet was chosen: as far down as on the one before, as a share of its height. So a filter at the bottom stays at the bottom. */
export function coversAfter(c: LayoutCabinet, before: Cabinet): LayoutCabinet {
  const k = c.drawing.geometry.body.height_mm / before.geometry.body.height_mm;
  return k > 0 && k !== 1 && Number.isFinite(k) ? edit(c, (o) => ({ ...o, y_mm: near(o.y_mm * k) })) : c;
}
/** …and then each of them on its side, and none on another one. */
export const settleCovers = (c: LayoutCabinet, room: SideRoom): LayoutCabinet =>
  coversOf(c).reduce((now, { id }, i) => settle(now, id, room, coversOf(now).slice(0, i)), c);

/** A cover in the view of its side. */
export const coverBox = ({ side, mm, y_mm }: Pick<PlacedCover, "side" | "mm" | "y_mm">, areas: SideAreas): Box =>
  ({ x: areas[side].x + (areas[side].w - mm) / 2, y: y_mm - mm / 2, w: mm, h: mm });

const meet = (a: Box, b: Box): boolean => a.y < b.y + b.h && b.y < a.y + a.h;

/** The text of each cover stands above it. If something is there, another one or the roof, it stands below. `mm`: so many mm of the
 *  drawing are 1 mm on the paper (doorLetters.ts). */
export function coverLetters(c: Covers, areas: SideAreas, mm: number): Map<string, Letters> {
  const high = lettersHigh(mm), out = new Map<string, Letters>();
  for (const side of SIDES) {
    const here = drawnCovers(c).filter((o) => o.side === side).sort((a, b) => a.y_mm - b.y_mm), { y, h } = areas[side], taken = here.map((o) => coverBox(o, areas));
    for (const o of here) {
      const box = coverBox(o, areas), above = { ...box, y: box.y - high, h: high }, below = { ...box, y: box.y + box.h, h: high };
      const free = (b: Box) => b.y >= y && b.y + b.h <= y + h && !taken.some((t) => meet(t, b)), up = free(above) || !free(below);
      taken.push(up ? above : below);
      out.set(o.id, (up ? lettersAbove : lettersBelow)(coverModel(o), box, mm));
    }
  }
  return out;
}

export interface CoverIssue { code: "OFF_SIDE" | "OVERLAP"; message: string; refs: string[] }
/** What is wrong with them, in words. Nothing of it stops a save or an export. `areas`: null = nobody knows yet how large the sides are. */
export function coverIssues(c: Covers, areas: SideAreas | null): CoverIssue[] {
  const all = drawnCovers(c), out: CoverIssue[] = [], off = (o: PlacedCover, why: string) => out.push({ code: "OFF_SIDE", message: `${o.name} ${why}`, refs: [o.id] });
  for (const [i, o] of all.entries()) {
    const area = areas?.[o.side], range = area && coverRange(o.mm, area);
    if (area && !range) off(o, `is ${o.mm} × ${o.mm} mm, too large for the ${o.side} side: there are only ${Math.floor(area.w)} × ${Math.floor(area.h)} mm behind the door`);
    else if (range && (o.y_mm <= range.from - 1 || o.y_mm >= range.to + 1)) off(o, `extends beyond the ${o.side} side. Its middle can be from ${range.from} to ${range.to} mm`);
    for (const p of all.slice(0, i)) if (p.side === o.side && Math.abs(p.y_mm - o.y_mm) < (p.mm + o.mm) / 2) out.push({ code: "OVERLAP", message: `${p.name} overlaps ${o.name} on the ${o.side} side`, refs: [o.id, p.id] });
  }
  return out;
}
