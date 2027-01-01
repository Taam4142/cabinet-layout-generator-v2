/**
 * The parts on the doors in the drawing, and the fans and filters on the sides: what is where, and how people choose and move it with
 * mouse, pen or finger. A click chooses a part, with Shift or Ctrl one more; a click beside them chooses nothing. What is dragged goes
 * with the mouse, and other parts, holes and the middle of the door hold it. A fan goes only up and down. A finger has to choose a
 * part first: else it moves the drawing.
 */
import { useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { readLines } from "../model/cabinetLines";
import { makersPictures } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import { isSide, type SideAreas } from "../model/cabinetSides";
import { coverBox, coverIssues, coverRange, drawnCovers, moveCovers, type CoverKind } from "../model/covers";
import { glassOf, holeOf, holesIn } from "../model/doorHoles";
import { doorBox, doorOverlaps, DOORS, doorsOf, KIND_NAME, moveDoorParts, snapDoorParts, type Door, type Dragged, type DoorSnap, type NewDoorPart } from "../model/doorParts";
import type { Box, Point } from "../model/geometry";
import { SPEC_LINES } from "../model/specLines";
import type { CabinetPictures, CabinetView, Cover, Library } from "../model/types";
import { dragTo, type ScreenView } from "../render/cabinetScreen";
import { coverPieces, doorPieces } from "../render/doorDrawing";

/** What a part at the left side has with it when somebody drags it: a NewDoorPart as JSON, or `{ kind }` of a fan or a filter. */
export const DOOR_PART = "text/door-part";

/** What people can do with the parts. */
export interface DoorEditing {
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onMove: (ids: readonly string[], dx: number, dy: number) => void;
  /** Something from the left side was let go there. */
  onDrop: (what: NewDoorPart, on: Door, at: Point, near: Pick<Dragged, "reach" | "step">) => void;
  /** The same for a fan or a filter. */
  onDropCover: (kind: CoverKind, at: Pick<Cover, "side" | "y_mm">) => void;
  /** Other things hold a part that comes near. */
  align: boolean;
}

interface Around {
  model: InCabinet;
  library: Library;
  views: readonly ScreenView[];
  /** The cabinet as it is stored. */
  pictures: CabinetPictures;
  /** Where there is room on its sides. */
  areas: SideAreas;
  /** Where each view is, in mm. */
  places: readonly Point[];
  /** null = people can only look at the parts. */
  edit: DoorEditing | null;
  pxPerMm: number;
  /** Where the mouse or a finger is, in px and in mm of the whole drawing. */
  at: (e: { clientX: number; clientY: number }) => { px: Point; mm: Point };
}

interface Press { id: number; mm: Point; px: Point; part: string | null; more: boolean; moves: boolean; far: boolean }

/** What the mouse has: in which view and where it is now, the same in words, and the lines that hold it. */
export interface Held extends Pick<DoorSnap, "x" | "y"> { on: CabinetView; box: Box; says: string }

const number = (mm: number): number => +mm.toFixed(1);

export function useDoors({ model: { cabinet, plate }, library, views, pictures, areas, places, edit, pxPerMm, at }: Around) {
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<(Pick<Dragged, "ids" | "held" | "holes"> & DoorSnap) | null>(null);
  const near = { reach: edit?.align ? 6 / pxPerMm : 0, step: pxPerMm >= 2 ? 1 : 5 }; // 6 px; finer steps where people see them

  // what is dragged is drawn where it is now
  const now = drag ? moveCovers(moveDoorParts(cabinet, drag.ids, drag.dx, drag.dy), drag.ids, drag.dy) : cabinet, n = views[0]?.n ?? 1;
  const front = views.find((v) => v.view === "front")?.lines ?? "", { body } = cabinet.drawing.geometry, glass = useMemo(() => glassOf(readLines(front), body), [front, body]);
  const pieces = useMemo(() => ({ ...doorPieces(now, library, glass, n), ...coverPieces(now, areas, n) }), [now, library, glass, areas, n]);
  const wrong = useMemo(() => new Set([...doorOverlaps(now, library), ...coverIssues(now, areas).flatMap((i) => i.refs)]), [now, library, areas]);

  function holds(): Held | null {
    const part = drag && now.parts?.find((p) => p.id === drag.held), cover = drag && drawnCovers(now).find((o) => o.id === drag.held);
    if (cover) return { on: cover.side, box: coverBox(cover, areas), says: `${number(cover.y_mm)} mm from the top` };
    if (!part || !DOORS.includes(part.on)) return null;
    const box = doorBox(part, library), { x, y } = part.kind === "plate" ? box : { x: part.x_mm, y: part.y_mm }; // people know a name plate by its corner
    return { on: part.on, box, says: `X ${number(x)}, Y ${number(y)}`, x: drag.x, y: drag.y };
  }

  const cancel = () => { press.current = null; setDrag(null); };
  /** true = it is about a part: the drawing stays where it is. */
  function down(e: PointerEvent): boolean {
    if (!edit) return false;
    if (press.current) { cancel(); return false; } // a second finger
    const part = (e.target as Element).getAttribute("data-part"), more = e.shiftKey || e.ctrlKey || e.metaKey, chosen = !!part && edit.selected.includes(part);
    // the spec lines stay where they are, and wait for the end of the press: then the cursor can stay in their boxes
    const moves = !!part && part !== SPEC_LINES && !more && (chosen || e.pointerType !== "touch");
    press.current = { id: e.pointerId, ...at(e), part, more, moves, far: false };
    if (moves && !chosen) edit.onSelect([part]);
    return moves;
  }
  function move(e: PointerEvent): boolean {
    const p = press.current;
    if (!edit || !p || p.id !== e.pointerId) return false;
    const { mm, px } = at(e);
    if (!p.far && Math.hypot(px.x - p.px.x, px.y - p.px.y) < (e.pointerType === "touch" ? 8 : 3)) return p.moves;
    p.far = true;
    const part = p.moves ? cabinet.parts?.find((o) => o.id === p.part) : undefined, cover = p.moves ? drawnCovers(cabinet).find((o) => o.id === p.part) : undefined;
    if (cover) {
      // one on the other side that is about as high holds it
      const range = coverRange(cover.mm, areas[cover.side]), to = cover.y_mm + mm.y - p.mm.y, far = (y: number) => Math.abs(y - to);
      const like = edit.align ? drawnCovers(cabinet).filter((o) => o.side !== cover.side).map((o) => o.y_mm).sort((a, b) => far(a) - far(b))[0] : undefined;
      setDrag({ ids: [cover.id], held: cover.id, holes: [], dx: 0, dy: range ? dragTo({ ...range, usual: like }, to, pxPerMm) - cover.y_mm : 0 });
    }
    if (!part) return p.moves;
    const { ids, holes } = drag ?? { ids: edit.selected.includes(part.id) ? edit.selected : [part.id], holes: edit.align ? holesIn(readLines(makersPictures({ cabinet, plate }, pictures)[part.on] ?? ""), holeOf(part)) : [] };
    setDrag({ ids, held: part.id, holes, ...snapDoorParts(cabinet, library, { ids, held: part.id, holes, ...near }, mm.x - p.mm.x, mm.y - p.mm.y) });
    return true;
  }
  function up(e: PointerEvent) {
    const p = press.current;
    if (!edit || !p || p.id !== e.pointerId) return;
    if (drag) { if (drag.dx || drag.dy) edit.onMove(drag.ids, drag.dx, drag.dy); }
    else if (!p.far && p.part) edit.onSelect(!p.more ? [p.part] : edit.selected.includes(p.part) ? edit.selected.filter((id) => id !== p.part) : [...edit.selected, p.part]);
    else if (!p.far && edit.selected.length) edit.onSelect([]);
    cancel();
  }

  const brings = (e: DragEvent) => !!edit && e.dataTransfer.types.includes(DOOR_PART);
  /** Something from the left side is over the drawing, or was let go there. Where it can't be nothing happens. */
  const onDragOver = (e: DragEvent) => { if (brings(e)) e.preventDefault(); };
  function onDrop(e: DragEvent) {
    if (!edit || !brings(e)) return;
    e.preventDefault();
    const { kind, lib_key } = JSON.parse(e.dataTransfer.getData(DOOR_PART)) as NewDoorPart | { kind: CoverKind; lib_key?: undefined }, { mm } = at(e);
    views.forEach(({ view, own: { w, h } }, i) => {
      const x = mm.x - places[i].x, y = mm.y - places[i].y;
      if (x < 0 || y < 0 || x > w || y > h) return;
      if (kind === "fan" || kind === "filter") { if (isSide(view)) edit.onDropCover(kind, { side: view, y_mm: y }); return; }
      const on = kind in KIND_NAME && doorsOf(kind, cabinet.drawing).find((d) => d === view); // it can come from any other page
      if (on) edit.onDrop({ kind, ...(lib_key && { lib_key: String(lib_key) }) }, on, { x, y }, near);
    });
  }

  return {
    /** What is on each door and each side, one in front of the other, and what lies on something else or beside its side. */
    pieces, wrong,
    /** The cabinet with what is dragged where it is at this moment. */
    now,
    held: holds(),
    down, move, up, cancel, onDragOver, onDrop,
  };
}
export type Doors = ReturnType<typeof useDoors>;
