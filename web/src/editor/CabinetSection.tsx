/** The cabinet of this layout, at the right side of both tabs: which one it is, and in a few words what was chosen for it. */
import { optionsText } from "../model/cabinetOptions";
import { withCabinet } from "../model/cabinetPanel";
import type { LayoutModel } from "../model/types";
import type { SetModel } from "./PropertiesPanel";

export interface CabinetButtons {
  /** Choose the cabinet, or another one. null = only for admins. */
  onCabinet: (() => void) | null;
  /** Go to where people choose the options. null = only for admins. */
  onOptions: (() => void) | null;
}

interface Props extends CabinetButtons {
  model: LayoutModel;
  set: SetModel;
  /** The options themselves are below, so their summary isn't needed. */
  brief?: boolean;
}

export default function CabinetSection({ model, set, onCabinet, onOptions, brief }: Props) {
  const cabinet = model.cabinet?.drawing, options = model.cabinet ? optionsText(model.cabinet) : "", n = model.cabinet?.parts?.length ?? 0;
  function remove() {
    if (n && !window.confirm(`Remove the cabinet? What is on its doors goes with it: ${n === 1 ? "1 part" : `${n} parts`}. Undo brings all of it back.`)) return;
    set((m) => withCabinet(m, null));
  }
  return (
    <>
      <h3>Cabinet</h3>
      <div className="prow cabinet-row">
        {cabinet ? <span><strong>{cabinet.brand} {cabinet.model}</strong><br />{cabinet.width_mm} × {cabinet.height_mm} × {cabinet.depth_mm} mm</span> : <span className="muted">None yet</span>}
        {onCabinet && (
          <span className="pval">
            <button type="button" onClick={onCabinet}>{cabinet ? "Change…" : "Choose…"}</button>
            {cabinet && <button type="button" title="The panel stays as it is" onClick={remove}>Remove</button>}
          </span>
        )}
      </div>
      {model.cabinet && !brief && (options || onOptions) && (
        <div className="prow cabinet-row">
          <span className={options ? "" : "muted"}>{options || "No options chosen"}</span>
          {onOptions && <span className="pval"><button type="button" title="Side of the lock, handle, master key lock, limit switch, lamp" onClick={onOptions}>Options…</button></span>}
        </div>
      )}
    </>
  );
}
