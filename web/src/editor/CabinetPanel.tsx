/**
 * The right side of the tab "Cabinet": the cabinet and its options, or what is chosen on its doors. The panel is only shown
 * there, so what it needs is one press away.
 */
import { choose, optionFacts } from "../model/cabinetOptions";
import { ownPanel } from "../model/cabinetPanel";
import type { Place } from "../model/places";
import type { LayoutModel, Library } from "../model/types";
import type { Issue } from "../model/validate";
import { usePictures } from "../store/usePictures";
import CabinetOptionsForm from "./CabinetOptionsForm";
import CabinetSection from "./CabinetSection";
import type { EditPart } from "./CustomPartFields";
import DoorPartPanel from "./DoorPartPanel";
import IssueList from "./IssueList";
import type { SetModel } from "./PropertiesPanel";

interface Props {
  model: LayoutModel;
  library: Library;
  issues: Issue[];
  set: SetModel;
  editPart: EditPart;
  /** What is chosen on the doors. */
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  onCopy: (id: string) => boolean;
  onProblem: (message: string) => void;
  /** Choose the cabinet, or another one. null = only for admins: then nothing about it can be changed. */
  onCabinet: (() => void) | null;
  /** Go to the other tab. */
  onPanel: () => void;
  /** …and select this there. null: the plate. */
  onShow: (place: Place | null) => void;
}

export default function CabinetPanel({ model, library, issues, set, editPart, selected, onSelect, onCopy, onProblem, onCabinet, onPanel, onShow }: Props) {
  const { cabinet, plate } = model, own = cabinet && ownPanel(cabinet.drawing);
  const [pictures] = usePictures(cabinet?.drawing.id);
  const facts = cabinet && pictures && optionFacts(cabinet, pictures), there = (what: "lock" | "master_key") => !!cabinet?.[what] && !!facts && !facts.problems[what];
  const movable = [there("lock") && "the handle", there("master_key") && "the master key lock"].filter(Boolean).join(" and ");
  if (onCabinet && selected.length) return (
    <aside className="panel">
      <DoorPartPanel model={model} library={library} selected={selected} onSelect={onSelect} set={set} editPart={editPart} onCopy={onCopy} onProblem={onProblem} />
      <IssueList model={model} issues={issues} onShow={onShow} />
    </aside>
  );
  return (
    <aside className="panel">
      <CabinetSection model={model} set={set} onCabinet={onCabinet} onOptions={null} brief={!!onCabinet} />
      {cabinet && onCabinet && (
        <>
          <h3 className="mt">Options</h3>
          <CabinetOptionsForm key={cabinet.drawing.id} cabinet={cabinet} pictures={pictures}
            onChoose={(change, again) => set((m) => (m.cabinet ? { ...m, cabinet: choose(m.cabinet, change) } : m), again)} />
          {movable && <p className="muted small">The mouse can move {movable} up and down.</p>}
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
