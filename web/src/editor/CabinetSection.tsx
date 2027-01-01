/** The cabinet of this layout, at the right side of both tabs: which one it is, and in a few words what was chosen for it. */
import { optionsText } from "../model/cabinetOptions";
import { withCabinet } from "../model/cabinetPanel";
import { columnsOf } from "../model/specLines";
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
  const cabinet = model.cabinet?.drawing, options = model.cabinet ? optionsText(model.cabinet) : "";
  const many = (n: number, one: string, more: string) => (n ? `${n} ${n === 1 ? one : more}` : "");
  const typed = [many(model.cabinet?.parts?.length ?? 0, "part on its doors", "parts on its doors"), many(columnsOf(model.cabinet ?? {}).flat().length, "spec line", "spec lines"),
    many(Object.keys(model.cabinet?.bom ?? {}).length, "line of the BOM with your own words", "lines of the BOM with your own words")].filter(Boolean).join(" and ");
  function remove() {
    if (typed && !window.confirm(`Remove the cabinet? This goes with it: ${typed}. Undo brings all of it back.`)) return;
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
