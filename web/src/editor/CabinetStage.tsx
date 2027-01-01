/**
 * The tab "Cabinet": the drawing of the cabinet (CabinetDrawing), or why there is none.
 */
import { useState } from "react";
import NoAnswer from "../lib/NoAnswer";
import { inCabinet } from "../model/cabinetPanel";
import type { SideAreas } from "../model/cabinetSides";
import type { LayoutModel } from "../model/types";
import { usePictures } from "../store/usePictures";
import CabinetDrawing, { type DrawingProps } from "./CabinetDrawing";

interface Props extends DrawingProps {
  model: LayoutModel;
  /** Where there is room on the sides of the cabinet. null = its drawing is still on its way. */
  areas: SideAreas | null;
  /** false = the other tab is in front. Then nothing is worked out, and the view stays as it is. */
  active: boolean;
  /** Choose a cabinet. null = only for admins. */
  onChoose: (() => void) | null;
}

export default function CabinetStage({ model, library, areas, active, onChoose, ...rest }: Props) {
  const [now, setNow] = useState({ model, library });
  if (active && (now.model !== model || now.library !== library)) setNow({ model, library });
  const [pictures, load] = usePictures(now.model.cabinet?.drawing.id);

  return (
    <div className="cabinet-stage" hidden={!active}>
      {!inCabinet(now.model) ? (
        <div className="stage-says">
          <h2>No cabinet yet</h2>
          <p>Choose one to see this panel inside its cabinet: front, inside and side.</p>
          {onChoose && <button type="button" onClick={onChoose}>Choose a cabinet…</button>}
        </div>
      ) : pictures && areas ? (
        <CabinetDrawing key={now.model.cabinet.drawing.id} {...rest} model={now.model} library={now.library} pictures={pictures} areas={areas} />
      ) : (
        <div className="stage-says">
          {pictures === undefined ? <p>Loading the drawing of the cabinet…</p> : <NoAnswer onRetry={load}>The drawing of the cabinet didn't load.</NoAnswer>}
        </div>
      )}
    </div>
  );
}
