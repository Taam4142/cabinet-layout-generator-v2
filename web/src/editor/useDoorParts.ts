/** The parts on the doors: which of them are chosen, and what people do with them. Each of it is one Undo step. */
import { useMemo, useState } from "react";
import { readLines } from "../model/cabinetLines";
import { lockAreas, makersPictures } from "../model/cabinetOptions";
import type { PlateIn } from "../model/cabinetPanel";
import { scaleOnA3 } from "../model/cabinetSheet";
import { newCustomPart } from "../model/confirm";
import { holeOf, holesIn } from "../model/doorHoles";
import {
  addDoorPart, copyBeside, doorsOf, moveDoorParts, removeDoorParts, snapDoorParts, usualDoor, type Around, type Door, type Dragged, type NewDoorPart,
} from "../model/doorParts";
import type { Point } from "../model/geometry";
import { panelTags } from "../model/tags";
import type { LayoutModel, LibItem, Library } from "../model/types";
import type { Show } from "../render/cabinetScreen";
import { knownPictures } from "../store/cabinetStore";
import type { SetModel } from "./PropertiesPanel";

interface Editor {
  model: LayoutModel;
  library: Library;
  set: SetModel;
  /** `set`, together with a new part made for this layout: one Undo step. */
  setWithPart: (m: LayoutModel, item: LibItem) => void;
  /** Which views are in sight. */
  show: Show;
  onShow: (show: Show) => void;
}

export function useDoorParts({ model, library, set, setWithPart, show, onShow }: Editor) {
  const [chosen, select] = useState<string[]>([]);
  const [own, setOwn] = useState(""); // the part of the library that is chosen to be added
  const { cabinet } = model, parts = cabinet?.parts;
  const selected = useMemo(() => chosen.filter((id) => parts?.some((p) => p.id === id)), [chosen, parts]); // Undo can take one away
  const inSight = (on: Door) => show === "all" || show === on;

  /** What there is around a new part on this door. The drawing of the cabinet can still be on its way. */
  function around(on: Door, layout: PlateIn): Around {
    const pictures = knownPictures(layout.cabinet.drawing.id);
    return {
      mm: scaleOnA3(layout.cabinet.drawing, layout.plate), near: selected[0], taken: panelTags(model),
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

  const move = (ids: readonly string[], dx: number, dy: number, again = false) => set((m) => (m.cabinet ? { ...m, cabinet: moveDoorParts(m.cabinet, ids, dx, dy) } : m), again);
  function remove() {
    set((m) => (m.cabinet ? { ...m, cabinet: removeDoorParts(m.cabinet, selected) } : m));
    select([]);
  }

  /** A key while the drawing of the cabinet is in front. `arrow` = its direction. */
  function onKey(e: KeyboardEvent, arrow?: readonly [number, number]) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") select((parts ?? []).filter((p) => inSight(p.on)).map((p) => p.id));
    else if (!selected.length) return;
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
    else if (e.key === "Escape") select([]);
    else if (arrow) { e.preventDefault(); const mm = e.shiftKey ? 10 : 1; move(selected, arrow[0] * mm, arrow[1] * mm, e.repeat); }
  }

  /** Choose it, and make sure that people see it. */
  function find(id: string) {
    select([id]);
    const on = parts?.find((p) => p.id === id)?.on;
    if (on && !inSight(on)) onShow("all");
  }

  return { selected, select, own, setOwn, add, copy, move, onKey, find };
}
