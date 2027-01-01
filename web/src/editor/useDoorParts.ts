/** The parts on the doors, and the fans and filters on the sides: what is chosen, and what people do with it. Each of it is one Undo step. */
import { useMemo, useState } from "react";
import { readLines } from "../model/cabinetLines";
import { lockAreas, makersPictures } from "../model/cabinetOptions";
import type { PlateIn } from "../model/cabinetPanel";
import { scaleOnA3, sideRoom } from "../model/cabinetSheet";
import { isSide, type SideAreas } from "../model/cabinetSides";
import { newCustomPart } from "../model/confirm";
import { addCover, countCovers, coversOf, isCover, moveCovers, noMore, removeCovers, type CoverKind } from "../model/covers";
import { holeOf, holesIn } from "../model/doorHoles";
import {
  addDoorPart, copyBeside, doorsOf, moveDoorParts, removeDoorParts, snapDoorParts, usualDoor, type Around, type Door, type Dragged, type NewDoorPart,
} from "../model/doorParts";
import type { Point } from "../model/geometry";
import { SPEC_LINES } from "../model/specLines";
import { panelTags } from "../model/tags";
import type { CabinetView, Cover, LayoutModel, LibItem, Library } from "../model/types";
import type { Show } from "../render/cabinetScreen";
import { knownPictures } from "../store/cabinetStore";
import type { SetModel } from "./PropertiesPanel";

interface Editor {
  model: LayoutModel;
  library: Library;
  /** Where there is room on the sides of the cabinet. null = its drawing is still on its way. */
  areas: SideAreas | null;
  set: SetModel;
  /** `set`, together with a new part made for this layout: one Undo step. */
  setWithPart: (m: LayoutModel, item: LibItem) => void;
  /** Which views are in sight. */
  show: Show;
  onShow: (show: Show) => void;
}

export function useDoorParts({ model, library, areas, set, setWithPart, show, onShow }: Editor) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [own, setOwn] = useState(""); // the part of the library that is chosen to be added
  const { cabinet } = model, parts = cabinet?.parts;
  const selected = useMemo(() => { // Undo can take one away
    const there = new Set([...(cabinet?.parts ?? []), ...coversOf(cabinet ?? {})].map((o) => o.id));
    return chosen.filter((id) => there.has(id) || (id === SPEC_LINES && cabinet));
  }, [chosen, cabinet]);
  /** A fan or a filter is always chosen alone: it can only go up and down. The spec lines, too: they have fields of their own. */
  function select(ids: string[]) {
    const last = ids[ids.length - 1] ?? "", alone = (id: string) => isCover(id) || id === SPEC_LINES;
    setChosen(alone(last) ? [last] : ids.filter((id) => !alone(id)));
  }
  const inSight = (on: CabinetView) => show === "all" || show === on || (show === "sides" && isSide(on));
  const room = cabinet && areas ? sideRoom({ cabinet, plate: model.plate }, areas) : null;

  /** What there is around a new part on this door. The drawing of the cabinet can still be on its way. */
  function around(on: Door, layout: PlateIn): Around {
    const pictures = knownPictures(layout.cabinet.drawing.id);
    return {
      mm: scaleOnA3(layout), near: selected[0], taken: panelTags(model),
      ...(pictures && { drawn: readLines(makersPictures(layout, pictures)[on] ?? ""), locks: on === "front" ? lockAreas(layout, pictures) : [] }),
    };
  }

  /** A new part. `at` = where somebody let it go, else it goes to the door in sight, or where such a part usually is. */
  function add(what: NewDoorPart, at?: { on: Door; to: Point; near: Pick<Dragged, "reach" | "step"> }) {
    if (!cabinet) return;
    const seen = doorsOf(what.kind, cabinet.drawing).find((d) => d === show), on = at?.on ?? seen ?? usualDoor(what.kind, cabinet.drawing), there = around(on, { cabinet, plate: model.plate });
    const custom = what.kind === "own" && !what.lib_key ? newCustomPart(`custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) : null;
    const lib = custom ? { ...library, [custom.lib_key]: custom } : library, name = model.project.name.trim();
    const done = addDoorPart(cabinet, lib, on, {
      ...what, ...(custom && { lib_key: custom.lib_key }), ...(what.kind === "plate" && name !== "Untitled" && { text: name.toUpperCase() }), ...(at && { x_mm: at.to.x, y_mm: at.to.y }),
    }, there);
    if (at) {
      const part = done.cabinet.parts!.find((p) => p.id === done.id)!;
      const { dx, dy } = snapDoorParts(done.cabinet, lib, { ids: [done.id], held: done.id, holes: holesIn(there.drawn ?? [], holeOf(part)), ...at.near }, 0, 0);
      done.cabinet = moveDoorParts(done.cabinet, [done.id], dx, dy);
    }
    const next = { ...model, cabinet: done.cabinet };
    if (custom) setWithPart(next, custom); else set(next);
    select([done.id]);
    if (!inSight(on)) onShow("all");
  }

  /** One more of the same beside it. false = there is no room. */
  function copy(id: string): boolean {
    const on = parts?.find((p) => p.id === id)?.on, done = cabinet && on && copyBeside(cabinet, library, id, around(on, { cabinet, plate: model.plate }));
    if (!done) return false;
    set({ ...model, cabinet: done.cabinet });
    select([done.id]);
    return true;
  }

  /** One more fan or filter. `at` = where somebody let it go, else where such a thing usually is. */
  function addToSide(kind: CoverKind, at?: Pick<Cover, "side" | "y_mm">) {
    if (!cabinet || !room || noMore(cabinet, kind, room)) return;
    const done = addCover(cabinet, kind, room, at);
    set({ ...model, cabinet: done.cabinet });
    find(done.id, done.cabinet);
  }
  /** So many of them. */
  function count(kind: CoverKind, n: number) {
    if (!cabinet || !room) return;
    const before = coversOf(cabinet).length, next = countCovers(cabinet, kind, n, room), last = coversOf(next).filter((o) => o.kind === kind).pop();
    set({ ...model, cabinet: next });
    if (last && coversOf(next).length > before) find(last.id, next); else select([]);
  }

  function move(ids: readonly string[], dx: number, dy: number, again = false) {
    const cover = ids.some(isCover);
    if (cover && !dy) return; // no Undo step for nothing
    set((m) => (m.cabinet ? { ...m, cabinet: cover ? moveCovers(m.cabinet, ids, dy) : moveDoorParts(m.cabinet, ids, dx, dy) } : m), again);
  }
  function remove() {
    set((m) => (m.cabinet ? { ...m, cabinet: removeCovers(removeDoorParts(m.cabinet, selected), selected) } : m));
    select([]);
  }

  /** A key while the drawing of the cabinet is in front. `arrow` = its direction. */
  function onKey(e: KeyboardEvent, arrow?: readonly [number, number]) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") select((parts ?? []).filter((p) => inSight(p.on)).map((p) => p.id));
    else if (!selected.length) return;
    else if (selected[0] === SPEC_LINES) { if (e.key === "Escape") select([]); } // they are changed in their fields
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
    else if (e.key === "Escape") select([]);
    else if (arrow) { e.preventDefault(); const mm = e.shiftKey ? 10 : 1; move(selected, arrow[0] * mm, arrow[1] * mm, e.repeat); }
  }

  /** Choose it, and make sure that people see it. */
  function find(id: string, on = cabinet) {
    select([id]);
    const view = on?.parts?.find((p) => p.id === id)?.on ?? coversOf(on ?? {}).find((o) => o.id === id)?.side;
    if (view ? !inSight(view) : id === SPEC_LINES) onShow("all");
  }

  return { selected, select, own, setOwn, add, copy, addToSide, count, room, move, onKey, find };
}
