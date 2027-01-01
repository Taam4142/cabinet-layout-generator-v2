/**
 * Parts on the doors of the cabinet (pure): an operator panel, a name plate, lamps, buttons, selectors, meters, and parts out of
 * the library. A place is the middle of the part, in mm from the top left corner of the cabinet: where the hole is. So nothing
 * moves when a part gets another size. How they look: render/doorDrawing.ts.
 */
import { bodyIn } from "./cabinet";
import { around as boxAround, type Line } from "./cabinetLines";
import { METER_SIZE, RING } from "./cabinetSymbols";
import { lettersHigh, lettersUnder, plateLetters, type Letters } from "./doorLetters";
import { boxesOverlap, boxWithinPlate, type Box, type Point, type Size } from "./geometry";
import { holeOf, holesIn } from "./doorHoles";
import { HMIS } from "./hmi";
import { sizeUnconfirmed } from "./confirm";
import { drawable, libItemSize } from "./resolve";
import { ARIAL_CAP_PER_EM, READABLE_MM } from "./sheet";
import { stepTag } from "./tags";
import type { Cabinet, DoorKind, DoorPart, LayoutCabinet, Library } from "./types";

export type Door = DoorPart["on"];
export const DOORS: readonly Door[] = ["front", "door2", "inner"];
export const DOOR_NAME: Record<Door, string> = { front: "Front door", door2: "Inner door", inner: "Inside" };
export const KIND_NAME: Record<DoorKind, string> = {
  hmi: "HMI", plate: "Name plate", lamp: "Pilot lamp", button: "Push button", selector: "Selector switch", meter: "Meter", own: "Part of the library",
};

/** Lamps and buttons are sold in these. Nobody has to choose one. */
export const COLOURS: Partial<Record<DoorKind, readonly string[]>> = {
  lamp: ["Red", "Yellow", "Green", "Blue", "White"], button: ["Red", "Yellow", "Green", "Blue", "White", "Black"],
};

/** Where people put it: a name plate on the front, all else on the second door if there is one, behind the glass. */
export const usualDoor = (kind: DoorKind, { geometry: { views } }: Cabinet): Door => (kind !== "plate" && views.door2 ? "door2" : "front");

/** A new one: its first tag, its size, and how far down the door it goes (a share of the height, as in the engineer's design). */
const NEW: Record<DoorKind, { tag: string; size: Size; at: number }> = {
  hmi: { tag: "HMI01", size: HMIS[0].front, at: 0.3 }, plate: { tag: "NP1", size: { w: 200, h: 40 }, at: 0.134 },
  lamp: { tag: "H1", size: { w: RING, h: RING }, at: 0.36 }, button: { tag: "PB1", size: { w: RING, h: RING }, at: 0.45 },
  selector: { tag: "S1", size: { w: RING, h: RING }, at: 0.45 }, meter: { tag: "V1", size: { w: METER_SIZE, h: METER_SIZE }, at: 0.25 },
  own: { tag: "", size: { w: 60, h: 60 }, at: 0.3 },
};

const rounded = (mm: number): number => Math.round(mm * 100) / 100 + 0; // + 0: never -0

/** One out of the library has the size from there. When it is missing: the size that it had. */
export function doorSize(p: DoorPart, library: Library): Size {
  const item = p.kind === "own" ? library[p.lib_key ?? ""] : undefined;
  return item && drawable(item) ? libItemSize(item) : { w: p.width_mm, h: p.height_mm };
}
export function doorBox(p: DoorPart, library: Library): Box {
  const { w, h } = doorSize(p, library);
  return { x: p.x_mm - w / 2, y: p.y_mm - h / 2, w, h };
}
/** What stands under it on the sheet: its text, and as long as it has none its tag. A name plate has everything on it. */
export const printedText = (p: DoorPart): string => (p.kind === "plate" ? "" : p.text.trim() || p.tag.trim());

/** So that a person finds it: by its tag, else by what it is and where. */
export const doorPartName = (p: DoorPart, library: Library = {}): string => {
  const what = p.kind === "own" ? library[p.lib_key ?? ""]?.name || "part" : (KIND_NAME[p.kind] ?? "part").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  return p.tag ? `"${p.tag}"` : `${what} at X ${rounded(p.x_mm)}, Y ${rounded(p.y_mm)}`;
};
const where = (on: Door): string => ({ front: "the front door", door2: "the inner door", inner: "the cabinet" })[on] ?? "the door";

/** Can a part be there? Inside is only for parts out of the library: beside the panel, a socket for example. */
export const doorsOf = (kind: DoorKind, { geometry: { views } }: Cabinet): Door[] =>
  DOORS.filter((on) => (on === "door2" ? !!views.door2 : on === "front" || kind === "own"));

const partsOf = (c: LayoutCabinet): DoorPart[] => c.parts ?? [];
/** An empty list is none: nothing of it is left in the project. */
export function withParts({ parts: _, ...cabinet }: LayoutCabinet, parts: DoorPart[]): LayoutCabinet {
  return parts.length ? { ...cabinet, parts } : cabinet;
}

/** The first tag that nobody has. */
function freeTag(tag: string, taken: readonly string[]): string {
  let t = tag;
  while (t && taken.includes(t)) t = stepTag(t, 1);
  return t;
}

let count = 0;
const newId = (): string => `dp_${Date.now().toString(36)}_${++count}`;

/** From middle to middle of lamps and buttons beside each other: more on a wide door, so that there is room for the texts. */
const pitch = (width: number): number => Math.min(120, Math.max(60, Math.round(width / 8 / 5) * 5));
const SAME_ROW = 2; // mm

/** Those on the same line, from left to right, itself too. */
export const rowOf = (c: LayoutCabinet, id: string): DoorPart[] => {
  const me = partsOf(c).find((p) => p.id === id);
  return me ? partsOf(c).filter((p) => p.on === me.on && Math.abs(p.y_mm - me.y_mm) <= SAME_ROW).sort((a, b) => a.x_mm - b.x_mm) : [];
};

export interface Around {
  /** So many mm of the drawing are 1 mm on the paper (doorLetters.ts). */
  mm: number;
  /** What is selected. */
  near?: string | null;
  /** What the maker drew on this door: it can have holes. */
  drawn?: readonly Line[];
  /** Where the locks of this door are. */
  locks?: readonly Box[];
  /** The tags on the panel: a new part gets another one. */
  taken?: readonly string[];
}

/** Is there room for this new part, on its door and with its text? */
function isFree(c: LayoutCabinet, library: Library, part: DoorPart, { mm, locks = [] }: Around): boolean {
  const { width_mm: w, height_mm: h } = bodyIn(part.on, c.drawing.geometry.body), air = 5, box = doorBox(part, library), under = lettersHigh(mm, printedText(part) ? 1 : 0);
  const taken = (p: DoorPart): Box => { const b = doorBox(p, library); return { ...b, h: b.h + (p.kind === "plate" ? 0 : lettersHigh(mm, lettersOf(p, c, library, mm).length)) }; };
  const room = { x: box.x - air, y: box.y - air, w: box.w + 2 * air, h: box.h + under + 2 * air };
  return boxWithinPlate(box, { w, h }) && ![...partsOf(c).filter((p) => p.on === part.on).map(taken), ...locks].some((b) => boxesOverlap(room, b));
}

/** Beside this part, as far as its neighbours are from each other: at its right, else at its left. null = no room. */
function beside(c: LayoutCabinet, library: Library, me: DoorPart, part: DoorPart, around: Around): Point | null {
  const row = rowOf(c, me.id), i = row.findIndex((p) => p.id === me.id), [a, b] = [me, part].map((p) => doorSize(p, library).w);
  const usual = Math.max(pitch(c.drawing.geometry.body.width_mm), (a + b) / 2 + 20), step = row.length > 1 ? row[i || 1].x_mm - row[(i || 1) - 1].x_mm : usual;
  const free = (x: number) => isFree(c, library, { ...part, on: me.on, x_mm: x, y_mm: me.y_mm }, around);
  const last = row[row.length - 1].x_mm, first = row[0].x_mm;
  const x = [me.x_mm + step, last + step, last + usual, first - step, first - usual].find(free);
  return x === undefined ? null : { x: rounded(x), y: me.y_mm };
}

/** What a new one is. All that isn't said is as usual. */
export type NewDoorPart = Partial<DoorPart> & { kind: DoorKind };

/** They stand in a row, a push button also beside a selector switch. */
const ROWS: readonly (readonly DoorKind[])[] = [["lamp"], ["button", "selector"], ["meter"]];

/** A new part. It goes into the first free hole that it fits into. Else lamps, buttons, selectors and meters go into the row of
 *  the selected one or the last one, and everything else to the middle of the door, where such parts usually are, or below that. */
export function addDoorPart(c: LayoutCabinet, library: Library, on: Door, what: NewDoorPart, around: Around): { cabinet: LayoutCabinet; id: string } {
  const { near = null, drawn = [], taken = [] } = around;
  const { width_mm: wide, height_mm: high } = bodyIn(on, c.drawing.geometry.body), { tag, size: usual, at } = NEW[what.kind], id = newId();
  const alike = partsOf(c).filter((p) => p.on === on && ROWS.some((kinds) => kinds.includes(what.kind) && kinds.includes(p.kind)));
  const like = alike.find((p) => p.id === near) ?? alike[alike.length - 1];
  const part: DoorPart = {
    id, on, x_mm: rounded(wide / 2), y_mm: Math.round((at * high) / 5) * 5, width_mm: usual.w, height_mm: usual.h, text: "",
    ...(what.kind === "hmi" && { brand: HMIS[0].brand, model: HMIS[0].model }), ...(what.kind === "meter" && { unit: "V" }), ...what,
    tag: freeTag(what.tag ?? tag, [...taken, ...partsOf(c).map((p) => p.tag)]),
  };
  if (part.kind === "own") { const { w, h } = doorSize(part, library); Object.assign(part, { width_mm: w, height_mm: h }); }
  if (what.x_mm === undefined) { // else somebody dragged it to its place
    const free = (x: number, y: number) => isFree(c, library, { ...part, x_mm: x, y_mm: y }, around);
    const hole = holesIn(drawn, holeOf(part)).map(({ x, y, w, h }) => ({ x: rounded(x + w / 2), y: rounded(y + h / 2) })).find((p) => free(p.x, p.y));
    let to = hole ?? (like ? beside(c, library, like, part, around) : null);
    for (let y = part.y_mm; !to && y <= high; y += 5) if (free(part.x_mm, y)) to = { x: part.x_mm, y };
    if (to) Object.assign(part, { x_mm: to.x, y_mm: to.y });
  }
  return { cabinet: withParts(c, [...partsOf(c), part]), id };
}

/** One more of the same beside it, with the next tag. null = there is no room in this row. */
export function copyBeside(c: LayoutCabinet, library: Library, id: string, around: Around): { cabinet: LayoutCabinet; id: string } | null {
  const me = partsOf(c).find((p) => p.id === id), to = me && beside(c, library, me, me, around);
  if (!me || !to) return null;
  const copy = { ...me, id: newId(), x_mm: to.x, y_mm: to.y, tag: freeTag(me.tag, [...(around.taken ?? []), ...partsOf(c).map((p) => p.tag)]), text: me.kind === "plate" ? me.text : "" };
  return { cabinet: withParts(c, [...partsOf(c), copy]), id: copy.id };
}

const change = (c: LayoutCabinet, ids: readonly string[], f: (p: DoorPart) => DoorPart): LayoutCabinet => withParts(c, partsOf(c).map((p) => (ids.includes(p.id) ? f(p) : p)));
export const updateDoorPart = (c: LayoutCabinet, id: string, patch: Partial<DoorPart>): LayoutCabinet => change(c, [id], (p) => ({ ...p, ...patch }));
export const moveDoorParts = (c: LayoutCabinet, ids: readonly string[], dx: number, dy: number): LayoutCabinet => change(c, ids, (p) => ({ ...p, x_mm: rounded(p.x_mm + dx), y_mm: rounded(p.y_mm + dy) }));
export const removeDoorParts = (c: LayoutCabinet, ids: readonly string[]): LayoutCabinet => withParts(c, partsOf(c).filter((p) => !ids.includes(p.id)));

/** Left and right of them the same room: all on one door go to its middle together. */
export const centreDoorParts = (c: LayoutCabinet, library: Library, ids: readonly string[]): LayoutCabinet => DOORS.reduce((now, on) => {
  const parts = partsOf(c).filter((p) => p.on === on && ids.includes(p.id)), box = boxAround(parts.map((p) => doorBox(p, library)));
  return moveDoorParts(now, parts.map((p) => p.id), bodyIn(on, c.drawing.geometry.body).width_mm / 2 - (box.x + box.w / 2), 0);
}, c);

/** On another cabinet they stay as far from the middle of the door and from the top as they were. */
export function onCabinet(parts: DoorPart[], from: Cabinet, to: Cabinet): DoorPart[] {
  const dx = (to.geometry.body.width_mm - from.geometry.body.width_mm) / 2;
  return parts.map((p) => ({ ...p, x_mm: rounded(p.x_mm + dx) }));
}

export interface DoorSnap {
  dx: number;
  dy: number;
  /** Lines that show what holds it: upright at x, flat at y. */
  x?: number;
  y?: number;
}

export interface Dragged {
  /** All that move, and the one that the mouse has. */
  ids: readonly string[];
  held: string;
  /** The holes that this one fits into. */
  holes: readonly Box[];
  /** Something so near holds it, in mm. */
  reach: number;
  /** Without that it goes in steps of so many mm. */
  step: number;
}

/**
 * Parts that are dragged so far: what holds them. The one that the mouse has goes to the line of another part, to the same
 * distance as its neighbours have, between two of them, or below another part. A hole that it fits into comes first. All of them
 * together stop in the middle of the door.
 */
export function snapDoorParts(c: LayoutCabinet, library: Library, { ids, held, holes, reach, step }: Dragged, dx: number, dy: number): DoorSnap {
  const all = partsOf(c), me = all.find((p) => p.id === held), moving = all.filter((p) => ids.includes(p.id));
  if (!me) return { dx: 0, dy: 0 };
  const others = all.filter((p) => p.on === me.on && !ids.includes(p.id)), x = me.x_mm + dx, y = me.y_mm + dy;
  const hole = holes.map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })).find((m) => Math.hypot(m.x - x, m.y - y) <= 2 * reach);
  if (hole) return { dx: rounded(hole.x - me.x_mm), dy: rounded(hole.y - me.y_mm), x: rounded(hole.x), y: rounded(hole.y) };
  const best = (places: { to: number; at: number }[]) => // `to` = where it would move by, `at` = where the line is
    places.filter((p) => Math.abs(p.to) <= reach).sort((a, b) => Math.abs(a.to) - Math.abs(b.to))[0];

  const row = best(others.map((o) => ({ to: o.y_mm - y, at: o.y_mm })));
  const line = row ? others.filter((o) => Math.abs(o.y_mm - row.at) <= SAME_ROW).map((o) => o.x_mm).sort((a, b) => a - b) : [];
  const steps = line.length > 1 ? [line[0] - (line[1] - line[0]), ...line.slice(1).map((b, i) => (line[i] + b) / 2), line[line.length - 1] + (line[line.length - 1] - line[line.length - 2])] : [];
  const box = boxAround(moving.map((p) => doorBox(p, library))), middle = bodyIn(me.on, c.drawing.geometry.body).width_mm / 2;
  const column = best([
    { to: middle - (box.x + box.w / 2 + dx), at: middle },
    ...[...others.map((o) => o.x_mm), ...steps].map((at) => ({ to: at - x, at })),
  ]);
  const toStep = (v: number) => Math.round(v / step) * step - v;
  return { dx: rounded(dx + (column ? column.to : toStep(x))), dy: rounded(dy + (row ? row.to : toStep(y))), ...(column && { x: rounded(column.at) }), ...(row && { y: rounded(row.at) }) };
}

export interface DoorIssue { level: "error" | "warning"; code: string; message: string; ref: string }

/** The letters that belong to a part, with all others on its door. `mm`: see doorLetters.ts. */
export function lettersOf(p: DoorPart, c: LayoutCabinet, library: Library, mm: number): Letters[] {
  const box = doorBox(p, library), here = partsOf(c).filter((o) => o.on === p.on);
  if (p.kind === "plate") return plateLetters(p.text, box).map((l) => ({ ...l, y: box.y + l.y }));
  const all = here.map((o) => ({ text: printedText(o), box: doorBox(o, library) }));
  return lettersUnder(all[here.indexOf(p)], all, c.drawing.geometry.body.width_mm, mm);
}

/** What is wrong on the doors, in words. A part that is missing from the library is a mistake of its own (validate).
 *  `n` = the scale of the sheet on A3. */
export function doorIssues(c: LayoutCabinet, library: Library, n: number): DoorIssue[] {
  const out: DoorIssue[] = [], parts = partsOf(c), name = (p: DoorPart) => doorPartName(p, library), known = parts.filter((p) => p.kind in KIND_NAME && p.on in DOOR_NAME);
  for (const p of parts) if (!known.includes(p)) out.push({ level: "error", code: "BAD_DOOR_PART", message: `this app doesn't know what ${p.tag ? name(p) : "a part on a door"} is. Delete it, or open the project with a newer version`, ref: p.id });
  const here = known.filter((p) => {
    const { w, h } = doorSize(p, library);
    if (!(w > 0 && h > 0)) out.push({ level: "error", code: "BAD_SIZE", message: `${name(p)} on ${where(p.on)} is ${w} × ${h} mm`, ref: p.id });
    else if (p.on === "door2" && !c.drawing.geometry.views.door2) out.push({ level: "error", code: "NO_DOOR", message: `${name(p)} is on the inner door, but this cabinet has none. So it is not drawn`, ref: p.id });
    else return true;
    return false;
  });
  for (const [i, p] of here.entries()) {
    const box = doorBox(p, library), { width_mm: w, height_mm: h } = bodyIn(p.on, c.drawing.geometry.body);
    if (!boxWithinPlate(box, { w, h })) out.push({ level: "warning", code: "OFF_DOOR", message: `${name(p)} extends beyond ${where(p.on)}`, ref: p.id });
    if (sizeUnconfirmed(library[p.lib_key ?? ""])) out.push({ level: "warning", code: "SIZE_UNCONFIRMED", message: `${name(p)} on ${where(p.on)}: the size ${box.w} × ${box.h} mm is not confirmed`, ref: p.id });
    const high = Math.min(...lettersOf(p, c, library, n).map((l) => (l.em * ARIAL_CAP_PER_EM) / n)).toFixed(1);
    if (Number(high) < READABLE_MM) out.push({
      level: "warning", code: "TEXT_SMALL", ref: p.id,
      message: `${p.kind === "plate" ? `the letters on ${name(p)}` : `there is so little room beside ${name(p)} that the letters under it`} are only ${high} mm high on A3${p.kind === "plate" ? ". Fewer lines or a larger plate help" : ""}`,
    });
    for (const o of here.slice(0, i)) if (o.on === p.on && boxesOverlap(box, doorBox(o, library))) out.push({ level: "warning", code: "OVERLAP", message: `${name(o)} overlaps ${name(p)} on ${where(p.on)}`, ref: p.id });
  }
  return out;
}
/** Those that lie on another one. */
export const doorOverlaps = (c: LayoutCabinet, library: Library): Set<string> => {
  const parts = partsOf(c);
  return new Set(parts.filter((p) => parts.some((o) => o !== p && o.on === p.on && boxesOverlap(doorBox(p, library), doorBox(o, library)))).map((p) => p.id));
};
