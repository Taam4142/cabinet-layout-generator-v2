/** The tabs above the drawing: the panel, and the cabinet around it. There it can show only one view, large. At the right is what the small
 *  dashed circles on the plate are. */
import { VIEW_NAME } from "../model/cabinet";
import type { Cabinet } from "../model/types";
import type { Show } from "../render/cabinetScreen";

export type Tab = "panel" | "cabinet";

const NAMES: [Show, string][] = [["all", "All"], ["front", VIEW_NAME.front], ["door2", VIEW_NAME.door2], ["inner", VIEW_NAME.inner], ["sides", "Sides"]];

interface Props {
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** of this layout */
  cabinet: Cabinet | undefined;
  show: Show;
  onShow: (show: Show) => void;
}

export default function StageTabs({ tab, onTab, cabinet, show, onShow }: Props) {
  return (
    <div className={`stage-tabs${tab === "panel" ? " on-panel" : ""}`}>
      <nav aria-label="Drawing">
        <button type="button" aria-pressed={tab === "panel"} onClick={() => onTab("panel")}>Panel</button>
        <button type="button" aria-pressed={tab === "cabinet"} onClick={() => onTab("cabinet")}>
          {cabinet ? `Cabinet: ${[cabinet.brand, cabinet.model].filter(Boolean).join(" ")}` : "Cabinet"}
        </button>
      </nav>
      {cabinet && (tab === "panel" || show === "all" || show === "inner") && cabinet.geometry.nuts.length > 0 && (
        <span className="nut-key">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" /></svg>
          <span>Nuts<span className="more"> of the cabinet</span></span>
        </span>
      )}
      {tab === "cabinet" && cabinet && (
        <span className="show" role="group" aria-label="Show">
          <span aria-hidden="true">Show</span>
          <span className="seg">
            {NAMES.filter(([s]) => s !== "door2" || cabinet.geometry.views.door2).map(([s, name]) => (
              <button key={s} type="button" aria-pressed={show === s} onClick={() => onShow(s)}>{name}</button>
            ))}
          </span>
        </span>
      )}
    </div>
  );
}
