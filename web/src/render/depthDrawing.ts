/**
 * The depth check on the screen (pure): every part as a simple box in the side views, green, yellow or red (model/depth.ts). It is never
 * printed. All in mm from the top left corner of a view.
 */
import type { Inside } from "../model/cabinetDepth";
import { panelPlace, type PlateIn } from "../model/cabinetPanel";
import type { Side } from "../model/cabinetSides";
import { inMm, roomOf, type DepthCheck, type Meeting, type Room, type Solid } from "../model/depth";
import type { Box } from "../model/geometry";

export interface DepthBox extends Box {
  room: Room;
  /** An estimate: drawn dashed. */
  guess: boolean;
  /** What it is, for the mouse. */
  says: string;
}
export interface DepthLine { y: number; x1: number; x2: number; text: string; room: Room }
export interface DepthPicture { boxes: DepthBox[]; lines: DepthLine[]; plate: Box | null }

const ORDER: Record<Room, number> = { unknown: 0, free: 0, tight: 1, hit: 2 };

/** Seen from the right, the front is at the left. From the left it is the other way round. */
const turn = (side: Side, deep: number, x: number, w: number): number => (side === "right" ? x : deep - x - w);

/** Everything with its colour. Of a wire duct only the piece that something comes near is yellow or red. */
function coloured({ solids, rooms, meetings }: DepthCheck): (Solid & { room: Room })[] {
  return solids.flatMap((s) => {
    const room = rooms.get(s.id) ?? "free";
    if (!s.long || room === "free") return [{ ...s, room }];
    const near = meetings.filter((m) => m.from && (m.from === s || m.to === s) && roomOf(m) !== "free").map((m) => {
      const other = (m.from === s ? m.to! : m.from!).box, along = s.box.h > s.box.w; // an upright one is cut at the height of the other thing
      const from = along ? Math.max(s.box.y, other.y) : Math.max(s.box.x, other.x), to = along ? Math.min(s.box.y + s.box.h, other.y + other.h) : Math.min(s.box.x + s.box.w, other.x + other.w);
      return { ...s, room: roomOf(m), box: along ? { ...s.box, y: from, h: to - from } : { ...s.box, x: from, w: to - from } };
    });
    return near.length ? [{ ...s, room: "free" as const }, ...near] : [{ ...s, room }];
  });
}

/** What stands at the same height with the same depth is one box: people see only one. */
function boxesIn(check: DepthCheck, side: Side, deep: number): DepthBox[] {
  const seen = new Map<string, DepthBox & { names: string[]; d: number }>();
  for (const s of coloured(check)) {
    if ((s.on === "left" || s.on === "right") && s.on !== side) continue; // it is on the other wall
    const { room } = s, fan = s.on === side, key = [s.z, s.d, s.box.y, s.box.h].map((v) => v.toFixed(1)).join(" ") + room + s.guess + s.on;
    const one = seen.get(key);
    if (one) { one.names.push(s.name); continue; }
    seen.set(key, { x: turn(side, deep, s.z, s.d), y: s.box.y, w: s.d, h: s.box.h, room, guess: s.guess, says: "", names: [s.name], d: fan ? s.box.w : s.d });
  }
  const most = 4;
  return [...seen.values()].sort((a, b) => ORDER[a.room] - ORDER[b.room] || b.w * b.h - a.w * a.h).map(({ names, d, ...b }) => ({
    ...b, says: `${names.slice(0, most).join(", ")}${names.length > most ? ` and ${names.length - most} more` : ""}: ${inMm(d)} deep${b.guess ? " (an estimate)" : ""}`,
  }));
}

/** Where people see how much air there is: at what is too near, once for each thing on a door. If nothing is, at the two that are the nearest. */
function linesIn({ meetings }: DepthCheck, side: Side, deep: number): DepthLine[] {
  const nearest = new Map<string, Meeting>(), all = meetings.filter((m) => m.line && roomOf(m) !== "hit").sort((a, b) => a.mm - b.mm);
  for (const m of all) { const key = m.from?.id ?? ""; if (!nearest.has(key)) nearest.set(key, m); }
  const fine = meetings.every((m) => roomOf(m) === "free"), wanted = [...nearest.values()].filter((m, i) => (fine ? i === 0 : roomOf(m) === "tight")), out = new Map<string, DepthLine>();
  for (const m of wanted) {
    const { y, from, to } = m.line!, a = turn(side, deep, from, 0), b = turn(side, deep, to, 0), room = roomOf(m), text = inMm(m.mm);
    out.set(`${y.toFixed(0)} ${a.toFixed(0)} ${b.toFixed(0)}`, { y, x1: Math.min(a, b), x2: Math.max(a, b), text, room }); // lamps in a row: once
  }
  return [...out.values()];
}

/** The boxes in the view of one side. */
export function depthPicture(check: DepthCheck, { plate }: Inside, { cabinet: { drawing }, plate: size }: PlateIn, side: Side): DepthPicture {
  const { depth_mm: deep } = drawing.geometry.body, thick = 2;
  return {
    boxes: boxesIn(check, side, deep), lines: linesIn(check, side, deep),
    plate: plate === null ? null : { x: turn(side, deep, plate, thick), y: panelPlace(size, drawing).y_mm, w: thick, h: size.height_mm },
  };
}

/** In the plate view: what is too near, where it stands. Parts on a door have a frame of their own (DoorGrips). */
export const nearOnPlate = (check: DepthCheck): DepthBox[] => coloured(check)
  .filter((s) => s.on === "plate" && s.room !== "free")
  .map((s) => ({ ...s.box, room: s.room, guess: false, says: `${s.name}: ${inMm(s.d)} deep` }));
