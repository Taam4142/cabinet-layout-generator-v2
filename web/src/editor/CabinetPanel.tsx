/**
 * The right side of the tab "Cabinet": the cabinet, its options, its fans and filters, or what is chosen on its doors. The panel
 * is only shown there, so what it needs is one press away.
 */
import type { ComponentProps } from "react";
import { choose, optionFacts } from "../model/cabinetOptions";
import { ownPanel } from "../model/cabinetPanel";
import { coversOf, isCover, type CoverKind, type SideRoom } from "../model/covers";
import { ductsInTheWay, makeRoomFor } from "../model/fanRoom";
import type { Place } from "../model/places";
import { columnsOf, SPEC_LINES } from "../model/specLines";
import type { LayoutCabinet, LayoutModel, Library } from "../model/types";
import type { Issue } from "../model/validate";
import { usePictures } from "../store/usePictures";
import CabinetOptionsForm from "./CabinetOptionsForm";
import CabinetSection from "./CabinetSection";
import CoverForm from "./CoverForm";
import type { EditPart } from "./CustomPartFields";
import DepthForm from "./DepthForm";
import DoorPartPanel from "./DoorPartPanel";
import IssueList from "./IssueList";
import type { SetModel } from "./PropertiesPanel";
import SpecLinesForm from "./SpecLinesForm";

interface Props {
  model: LayoutModel;
  library: Library;
  issues: Issue[];
  set: SetModel;
  editPart: EditPart;
  /** What is chosen on the doors or on a side. */
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onCopy: (id: string) => boolean;
  /** So many fans or filters. */
  onCount: (kind: CoverKind, n: number) => void;
  /** What they need to find a place. null = the drawing of the cabinet is still on its way. */
  room: SideRoom | null;
  /** Who is signed in. */
  userId: string | null;
  /** How deep things are (DepthForm). */
  depth: ComponentProps<typeof DepthForm>["depth"];
  depthShown: boolean;
  onDepthShown: (shown: boolean) => void;
  /** Open this part of the library. */
  onEditPart: (libKey: string) => void;
  onProblem: (message: string) => void;
  /** Choose the cabinet, or another one. null = there is no server, and the list is there. */
  onCabinet: (() => void) | null;
  /** Go to the other tab. */
  onPanel: () => void;
  /** …and select this there. null: the plate. */
  onShow: (place: Place | null) => void;
}

export default function CabinetPanel({ model, library, issues, set, editPart, selected, onSelect, onCopy, onCount, room, userId, depth, depthShown, onDepthShown, onEditPart, onProblem, onCabinet, onPanel, onShow }: Props) {
  const { cabinet, plate } = model, own = cabinet && ownPanel(cabinet.drawing);
  const [pictures] = usePictures(cabinet?.drawing.id);
  const facts = cabinet && pictures && optionFacts(cabinet, pictures), there = (what: "lock" | "master_key") => !!cabinet?.[what] && !!facts && !facts.problems[what];
  const lines = columnsOf(cabinet ?? {}).flat().length;
  const movable = [there("lock") && "the handle", there("master_key") && "the master key lock"].filter(Boolean).join(" and ");
  const inDuct = depth ? coversOf(cabinet ?? {}).map((o) => o.id).filter((id) => ductsInTheWay(model, depth.check, id).length) : [];
  const change = (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => set((m) => (m.cabinet ? { ...m, cabinet: f(m.cabinet) } : m), again);
  if (cabinet && selected[0] === SPEC_LINES) return (
    <aside className="panel">
      <SpecLinesForm key={cabinet.drawing.id} cabinet={cabinet} userId={userId} onChange={change} onDone={() => onSelect([])} />
      <IssueList model={model} issues={issues} onShow={onShow} />
    </aside>
  );
  if (selected.length && !isCover(selected[0])) return (
    <aside className="panel">
      <DoorPartPanel model={model} library={library} selected={selected} onSelect={onSelect} set={set} editPart={editPart} onCopy={onCopy} onProblem={onProblem} />
      <IssueList model={model} issues={issues} onShow={onShow} />
    </aside>
  );
  return (
    <aside className="panel">
      <CabinetSection model={model} set={set} onCabinet={onCabinet} />
      {cabinet && (
        <>
          <h3 className="mt">Options</h3>
          <CabinetOptionsForm key={cabinet.drawing.id} cabinet={cabinet} pictures={pictures} onChoose={(what, again) => change((c) => choose(c, what), again)} />
          {movable && <p className="muted small">The mouse can move {movable} up and down.</p>}
          <CoverForm cabinet={cabinet} room={room} selected={selected} onSelect={onSelect} onCount={onCount} onChange={change} inDuct={inDuct} onMakeRoom={(id) => { if (depth) set((m) => makeRoomFor(m, depth.check, id)); }} />
          <DepthForm key={`depth ${cabinet.drawing.id}`} cabinet={cabinet} library={library} depth={depth} shown={depthShown} onShown={onDepthShown} onChange={change} onEditPart={onEditPart} />
          <h3 className="mt">Spec lines</h3>
          <p className="small">{lines ? `${lines === 1 ? "1 line" : `${lines} lines`} at the bottom right of the sheet.` : <span className="muted">None yet. Text at the bottom right of the sheet, for example colour, size and steel.</span>}</p>
          <div className="panel-actions"><button type="button" onClick={() => onShow({ id: SPEC_LINES, kind: "lines", name: "" })}>{lines ? "Change them" : "+ Add spec lines"}</button></div>
        </>
      )}

      <h3 className="mt">Panel</h3>
      <p className="small">
        {plate.width_mm} × {plate.height_mm} mm{own && ", in the middle of the cabinet"}.
        {own && (own.width_mm !== plate.width_mm || own.height_mm !== plate.height_mm) && <><br /><span className="muted">This cabinet's own panel is {own.width_mm} × {own.height_mm} mm.</span></>}
      </p>
      <div className="panel-actions"><button type="button" onClick={onPanel}>Edit in the Panel tab</button></div>

      <IssueList model={model} issues={issues} onShow={onShow} />
    </aside>
  );
}
