/**
 * Is there room between the doors and the plate? (pure) Every part is a simple box here. When the doors are closed, what is on a door
 * reaches back to what is on the plate, and a fan reaches in from the side. Two boxes that face each other need some air for the
 * wires. Side by side they don't meet. Depths come out of data sheets: a part without one isn't checked, and is named.
 */
import type { Inside } from "./cabinetDepth";
import { panelPlace } from "./cabinetPanel";
import type { SideAreas } from "./cabinetSides";
import { coverBox, drawnCovers, type CoverKind, type PlacedCover } from "./covers";
import { doorBox, doorPartName, doorSize } from "./doorParts";
import { boxesOverlap, type Box } from "./geometry";
import { hmiOf } from "./hmi";
import { placedBoxes } from "./overlap";
import { listed } from "./places";
import type { Cover, DoorKind, DoorPart, LayoutCabinet, LayoutModel, Library } from "./types";

/** So much air is right between two things that face each other (the engineer, 2027-01-01). */
export const AIR_MM = 30;
/** Nobody can see or measure less. */
const TOUCH = 0.05;

/**
 * As long as nobody typed it: so far behind the door such a part usually reaches. Estimates, and they are called so wherever they
 * count. Lamps and switches of 22 mm: IDEC YW 42 to 46 mm with up to three contacts (66 with four), TEND TS2 45, LA38 about 53.
 * A digital power meter of 96 × 96: Schneider PM2230 61.6.
 */
export const USUAL_DEPTH: Partial<Record<DoorKind, number>> = { hmi: 60, lamp: 60, button: 60, selector: 60, meter: 62 };
/** The same for what is behind the cover of a fan or filter: so wide and high, and so far into the cabinet. Fans of 120 × 120 × 38 and
 *  172 × 150 × 51 mm are the usual ones; filters have holes of 124 and 224 mm. */
export const COVER_BODY: Record<CoverKind, Record<Cover["inch"], { size: number; depth: number }>> = {
  fan: { 4: { size: 120, depth: 38 }, 6: { size: 172, depth: 51 } }, filter: { 4: { size: 124, depth: 24 }, 6: { size: 224, depth: 25 } },
};

/** `guess`: an estimate, nobody typed it. */
export interface Depth { mm: number; guess: boolean }
const typed = (mm: number | undefined): Depth | null => (mm !== undefined && mm > 0 && Number.isFinite(mm) ? { mm, guess: false } : null);

/** How far a part reaches behind its door. null = nobody knows. */
export function doorDepth(p: DoorPart, library: Library): Depth | null {
  if (p.kind === "own") return typed(library[p.lib_key ?? ""]?.depth_mm);
  const usual = USUAL_DEPTH[p.kind];
  return typed(p.depth_mm) ?? typed(p.kind === "hmi" ? hmiOf(p.brand, p.model)?.depth : undefined) ?? (usual ? { mm: usual, guess: true } : null);
}
export const coverDepth = (o: Pick<PlacedCover, "kind" | "inch" | "depth_mm">): Depth => typed(o.depth_mm) ?? { mm: COVER_BODY[o.kind][o.inch].depth, guess: true };

/** Something in the cabinet as a box. */
export interface Solid {
  /** Of the part. */
  id: string;
  name: string;
  on: "plate" | "front" | "door2" | Cover["side"];
  /** From the front, from the top left corner of the cabinet. */
  box: Box;
  /** From the front to the back: where it begins, and how deep it is. */
  z: number;
  d: number;
  guess: boolean;
  /** A wire duct: only the piece of it that something comes near is in the way. */
  long?: true;
}

/** What stands on the plate, and the parts beside it. `unknown`: the parts of the library that have no depth yet. */
export function plateSolids(model: LayoutModel, library: Library, plate: number): { solids: Solid[]; unknown: string[] } {
  const { cabinet } = model, solids: Solid[] = [], unknown = new Set<string>();
  if (!cabinet) return { solids, unknown: [] };
  const at = panelPlace(model.plate, cabinet.drawing), groups = new Map(model.groups.map((g) => [g.id, g])), elements = new Map(model.elements.map((e) => [e.id, e])), ducts = new Map(model.ducts.map((d) => [d.id, d]));
  const put = (id: string, name: string, box: Box, d: number, long?: true) => solids.push({ id, name, on: "plate", box, z: plate - d, d, guess: false, ...(long && { long }) });
  /** The deepest of them counts. */
  const deepest = (keys: (string | null | undefined)[]): number => Math.max(0, ...keys.map((key) => {
    const depth = key ? typed(library[key]?.depth_mm) : null;
    if (key && !depth) unknown.add(key);
    return depth?.mm ?? 0;
  }));
  for (const { kind, id, label, box } of placedBoxes(model, library)) {
    const g = groups.get(id), d = kind === "duct" ? typed(ducts.get(id)!.label_h_mm)?.mm ?? 0 : deepest(g ? [g.lib_key, g.cap_start_key, g.cap_end_key] : [elements.get(id)!.lib_key]);
    if (d) put(id, label, { ...box, x: box.x + at.x_mm, y: box.y + at.y_mm }, d, kind === "duct" || undefined);
  }
  for (const p of cabinet.parts ?? []) {
    const { w, h } = doorSize(p, library), d = p.on === "inner" && w > 0 && h > 0 ? deepest([p.lib_key]) : 0;
    if (d) put(p.id, doorPartName(p, library), doorBox(p, library), d);
  }
  return { solids, unknown: [...unknown] };
}

/** What is on the doors and on the sides. */
export function doorSolids(c: LayoutCabinet, library: Library, { front, door2 }: Inside, areas: SideAreas | null): { solids: Solid[]; unknown: string[] } {
  const solids: Solid[] = [], unknown = new Set<string>(), wide = c.drawing.geometry.body.width_mm;
  for (const p of c.parts ?? []) {
    const { w, h } = doorSize(p, library), z = p.on === "front" ? front : p.on === "door2" ? door2 : null, depth = z === null ? null : doorDepth(p, library);
    if (z === null || !(w > 0 && h > 0)) continue;
    if (depth) solids.push({ id: p.id, name: `${doorPartName(p, library)} on the ${p.on === "front" ? "front" : "inner"} door`, on: p.on as "front" | "door2", box: doorBox(p, library), z, d: depth.mm, guess: depth.guess });
    else if (p.kind === "own" && p.lib_key) unknown.add(p.lib_key);
  }
  if (areas) for (const o of drawnCovers(c)) {
    const { mm, guess } = coverDepth(o), { size } = COVER_BODY[o.kind][o.inch], { x, w } = coverBox(o, areas), mid = x + w / 2;
    solids.push({
      id: o.id, name: o.name, on: o.side, box: { x: o.side === "left" ? 0 : wide - mm, y: o.y_mm - size / 2, w: mm, h: size },
      z: (o.side === "left" ? c.drawing.geometry.body.depth_mm - mid : mid) - size / 2, d: size, guess, // the left side is seen from the other direction
    });
  }
  return { solids, unknown: [...unknown] };
}

/** `unknown`: nobody knows where the plate or the second door is, so there is nothing to compare it with. */
export type Room = "free" | "tight" | "hit" | "unknown";

/** Two things that face each other. */
export interface Meeting {
  /** What is on a door or on a side; null = the door itself. */
  from: Solid | null;
  /** What it meets on the plate, or on a door; null = the plate itself, or the second door. */
  to: Solid | null;
  /** …or the back of the cabinet: nobody knows where the plate is, but so deep nothing can be. */
  back?: true;
  /** So much air is between them. Below 0: so much too deep. */
  mm: number;
  /** In the side view: at this height, from here to there. Not there for a fan: it comes from the side. */
  line?: { y: number; from: number; to: number };
}
/** In whole mm, as people read it. */
export const roomOf = ({ mm }: Meeting): Room => (mm < -TOUCH ? "hit" : Math.round(mm) < AIR_MM ? "tight" : "free");

export interface DepthCheck {
  solids: Solid[];
  /** How much room each of them has, the worst of all it faces. */
  rooms: Map<string, Room>;
  /** All that face each other. A fan or a filter only where it is in the way. */
  meetings: Meeting[];
  /** The two with the least air between them. null = nothing faces anything. */
  closest: Meeting | null;
  /** The second door, and the plate: as far as they are known. */
  hind: "front" | "door2";
  /** What nobody knows the place of. */
  lost: "plate" | "door2" | null;
}

/** So far are they from each other on one axis; below 0 they share so much of it. */
const apart = (a: number, along: number, b: number, blong: number): number => Math.max(b - (a + along), a - (b + blong));

/** `standing` = on the plate, `reaching` = on the doors and the sides. */
export function checkDepth(model: LayoutModel, standing: readonly Solid[], reaching: readonly Solid[], inside: Inside): DepthCheck {
  const meetings: Meeting[] = [], hind = inside.door2 === null ? "front" : "door2", { cabinet, plate } = model;
  const behind = (from: Solid, to: Solid | null, z: number, { y, h } = (to ?? from).box) => {
    const end = from.z + from.d;
    meetings.push({ from, to, mm: z - end, line: { y: (Math.max(from.box.y, y) + Math.min(from.box.y + from.box.h, y + h)) / 2, from: end, to: z } });
  };
  const panel = cabinet && inside.plate !== null ? { ...panelPlace(plate, cabinet.drawing), w: plate.width_mm, h: plate.height_mm } : null;

  for (const a of reaching) {
    if (a.on === "left" || a.on === "right") {
      // It comes from the side. Between that and the plate there is never much room, so 30 mm beside it would be too much to ask: it only has to keep off.
      for (const b of [...standing, ...reaching.filter((o) => o.on === "front" || o.on === "door2")]) {
        const dx = apart(a.box.x, a.box.w, b.box.x, b.box.w), dz = apart(a.z, a.d, b.z, b.d), mm = Math.max(dx, dz);
        if (mm < -TOUCH && apart(a.box.y, a.box.h, b.box.y, b.box.h) < 0) meetings.push({ from: a, to: b, mm });
      }
      continue;
    }
    for (const b of standing) if (boxesOverlap(a.box, b.box)) behind(a, b, b.z);
    if (a.on === "front" && inside.door2 !== null) behind(a, null, inside.door2);
    else if (panel && boxesOverlap(a.box, { ...panel, x: panel.x_mm, y: panel.y_mm })) behind(a, null, inside.plate!);
  }
  // and what stands on the plate needs room behind the closed door
  const door = hind === "door2" ? inside.door2! : inside.front;
  for (const b of standing) meetings.push({ from: null, to: b, mm: b.z - door, line: { y: b.box.y + b.box.h / 2, from: door, to: b.z } });

  // deeper than the cabinet itself: that is wrong wherever the plate is
  const deep = cabinet?.drawing.geometry.body.depth_mm ?? Infinity, blind = (s: Solid) => inside.plate === null || (s.on === "front" && inside.door2 === null && !!cabinet?.drawing.geometry.views.door2);
  for (const a of reaching) if (inside.plate === null && (a.on === "front" || a.on === "door2") && a.z + a.d > deep + TOUCH) meetings.push({ from: a, to: null, mm: deep - a.z - a.d, back: true });

  const solids = [...standing, ...reaching], rooms = new Map<string, Room>(solids.map((s) => [s.id, s.on !== "plate" && blind(s) ? "unknown" : "free"]));
  const worst: Record<Room, number> = { unknown: -1, free: 0, tight: 1, hit: 2 };
  let closest: Meeting | null = null;
  for (const m of meetings) {
    const room = roomOf(m);
    for (const s of [m.from, m.to]) if (s && !(room === "free" && s.on === "front" && blind(s) && inside.door2 === null) && worst[room] > worst[rooms.get(s.id)!]) rooms.set(s.id, room);
    if (!closest || m.mm < closest.mm) closest = m;
  }
  return { solids, rooms, meetings, closest, hind, lost: inside.plate === null ? "plate" : inside.door2 === null && cabinet?.drawing.geometry.views.door2 ? "door2" : null };
}

/** All of it in one step. null = nobody knows where the plate is. */
export function depthOf(model: LayoutModel, library: Library, inside: Inside, areas: SideAreas | null): DepthCheck & { unknown: string[] } {
  const standing = inside.plate === null ? { solids: [], unknown: [] } : plateSolids(model, library, inside.plate);
  const reaching = model.cabinet ? doorSolids(model.cabinet, library, inside, areas) : { solids: [], unknown: [] };
  return { ...checkDepth(model, standing.solids, reaching.solids, inside), unknown: [...new Set([...standing.unknown, ...reaching.unknown])] };
}

const DOOR = { front: "the front door", door2: "the inner door" } as const;
/** The two of a meeting, in words. */
export function namesOf({ from, to, back }: Meeting, hind: DepthCheck["hind"]): [string, string] {
  return [from?.name ?? DOOR[hind], back ? "the back of the cabinet" : to?.name ?? (from?.on === "front" && hind === "door2" ? DOOR.door2 : "the plate")];
}
/** "21 mm", "0.4 mm" */
export const inMm = (mm: number): string => `${Math.abs(mm) < 1 ? +Math.abs(mm).toFixed(1) : Math.round(Math.abs(mm))} mm`;

export interface DepthIssue { level: "error" | "warning"; code: "TOO_DEEP" | "LITTLE_ROOM" | "NOT_CHECKED"; message: string; ref: string }

/** What is too near, in words. One line for each thing on a door or a side, and one for the door itself, however many parts it meets. */
export function depthIssues({ solids, rooms, meetings, hind, lost }: DepthCheck): DepthIssue[] {
  const out: DepthIssue[] = [], blind = solids.filter((s) => rooms.get(s.id) === "unknown"), byFrom = new Map<string, Meeting[]>();
  for (const m of meetings) if (roomOf(m) !== "free") byFrom.set(m.from?.id ?? "", [...(byFrom.get(m.from?.id ?? "") ?? []), m]);
  for (const all of byFrom.values()) for (const room of ["hit", "tight"] as const) {
    const here = all.filter((m) => roomOf(m) === room).sort((a, b) => a.mm - b.mm);
    if (!here.length) continue;
    const { from, to } = here[0], [name] = namesOf(here[0], hind), others = listed(here.map((m) => ({ id: "", kind: "door", name: namesOf(m, hind)[1] })));
    const guess = here.some((m) => m.from?.guess || m.to?.guess) ? ". A depth here is only an estimate" : "";
    out.push({
      ref: (from ?? to)!.id,
      ...(room === "hit" ? { level: "error", code: "TOO_DEEP", message: `${name} and ${others} are in each other's way: ${inMm(here[0].mm)} too deep${guess}` }
        : { level: "warning", code: "LITTLE_ROOM", message: `only ${inMm(here[0].mm)} between ${name} and ${others}. Less than ${AIR_MM} mm is little room for wires${guess}` }),
    });
  }
  if (blind.length) out.push({
    level: "warning", code: "NOT_CHECKED", ref: blind[0].id,
    message: `nobody has checked if there is enough room for ${listed(blind.map((s) => ({ id: "", kind: "door", name: s.name })))}. Type at "Depth" how far the ${lost === "door2" ? "inner door" : "plate"} is behind the front`,
  });
  return out;
}
