/**
 * The parts on the doors in the drawing: what is where, and how people choose and move it with mouse, pen or finger. A click
 * chooses a part, with Shift or Ctrl one more; a click beside them chooses nothing. What is dragged goes with the mouse, and other
 * parts, holes and the middle of the door hold it. A finger has to choose a part first: else it moves the drawing.
 */
import { useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { readLines } from "../model/cabinetLines";
import { makersPictures } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import { glassOf, holeOf, holesIn } from "../model/doorHoles";
import { doorBox, doorOverlaps, DOORS, doorsOf, KIND_NAME, moveDoorParts, snapDoorParts, type Door, type Dragged, type DoorSnap, type NewDoorPart } from "../model/doorParts";
import type { Point } from "../model/geometry";
import type { CabinetPictures, Library } from "../model/types";
import type { ScreenView } from "../render/cabinetScreen";
import { doorPieces } from "../render/doorDrawing";

/** What a part at the left side has with it when somebody drags it: a NewDoorPart as JSON. */
export const DOOR_PART = "text/door-part";

/** What people can do with the parts. */
export interface DoorEditing {
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onMove: (ids: readonly string[], dx: number, dy: number) => void;
  /** Something from the left side was let go there. */
  onDrop: (what: NewDoorPart, on: Door, at: Point, near: Pick<Dragged, "reach" | "step">) => void;
  /** Other things hold a part that comes near. */
  align: boolean;
}

interface Around {
  model: InCabinet;
  library: Library;
  views: readonly ScreenView[];
  /** The cabinet as it is stored. */
  pictures: CabinetPictures;
  /** Where each view is, in mm. */
  places: readonly Point[];
  /** null = people can only look at the parts. */
  edit: DoorEditing | null;
  pxPerMm: number;
  /** Where the mouse or a finger is, in px and in mm of the whole drawing. */
  at: (e: { clientX: number; clientY: number }) => { px: Point; mm: Point };
}

interface Press { id: number; mm: Point; px: Point; part: string | null; more: boolean; moves: boolean; far: boolean }

export function useDoors({ model: { cabinet, plate }, library, views, pictures, places, edit, pxPerMm, at }: Around) {
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<(Pick<Dragged, "ids" | "held" | "holes"> & DoorSnap) | null>(null);
  const near = { reach: edit?.align ? 6 / pxPerMm : 0, step: pxPerMm >= 2 ? 1 : 5 }; // 6 px; finer steps where people see them

  // what is dragged is drawn where it is now
  const now = drag ? moveDoorParts(cabinet, drag.ids, drag.dx, drag.dy) : cabinet, n = views[0]?.n ?? 1;
  const front = views.find((v) => v.view === "front")?.lines ?? "", { body } = cabinet.drawing.geometry, glass = useMemo(() => glassOf(readLines(front), body), [front, body]);
  const pieces = useMemo(() => doorPieces(now, library, glass, n), [now, library, glass, n]);
  const over = useMemo(() => doorOverlaps(now, library), [now, library]);
  const held = drag && now.parts?.find((p) => p.id === drag.held);

  const cancel = () => { press.current = null; setDrag(null); };
  /** true = it is about a part: the drawing stays where it is. */
  function down(e: PointerEvent): boolean {
    if (!edit) return false;
    if (press.current) { cancel(); return false; } // a second finger
    const part = (e.target as Element).getAttribute("data-part"), more = e.shiftKey || e.ctrlKey || e.metaKey, chosen = !!part && edit.selected.includes(part);
    const moves = !!part && !more && (chosen || e.pointerType !== "touch");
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
    const part = p.moves ? cabinet.parts?.find((o) => o.id === p.part) : undefined;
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
    const { kind, lib_key } = JSON.parse(e.dataTransfer.getData(DOOR_PART)) as NewDoorPart, { mm } = at(e);
    if (!(kind in KIND_NAME)) return; // it can come from any other page
    views.forEach(({ view, own: { w, h } }, i) => {
      const x = mm.x - places[i].x, y = mm.y - places[i].y, on = doorsOf(kind, cabinet.drawing).find((d) => d === view);
      if (on && x >= 0 && y >= 0 && x <= w && y <= h) edit.onDrop({ kind, ...(lib_key && { lib_key: String(lib_key) }) }, on, { x, y }, near);
    });
  }

  return {
    /** What is on each door, one in front of the other, and what lies on something else. */
    pieces, over,
    /** What the mouse has: the part, where it is now, and the lines that hold it. */
    held: held && DOORS.includes(held.on) ? { part: held, box: doorBox(held, library), x: drag.x, y: drag.y } : null,
    down, move, up, cancel, onDragOver, onDrop,
  };
}
export type Doors = ReturnType<typeof useDoors>;
