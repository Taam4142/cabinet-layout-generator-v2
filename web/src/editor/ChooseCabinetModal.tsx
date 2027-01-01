/** The cabinet of the open project: the first one, or another one. The panel keeps its size, or gets the one that the cabinet is made for. */
import { useId, useState } from "react";
import { namesake } from "../model/cabinetEntry";
import { ownPanel, tooBig, type PanelSize } from "../model/cabinetPanel";
import type { Cabinet, LayoutModel } from "../model/types";
import CabinetsModal from "./CabinetsModal";

interface Props {
  model: LayoutModel;
  userId: string;
  isAdmin: boolean;
  svc: "checking" | "online" | "offline";
  /** `size`: the new one of the panel, {} = it stays as it is */
  onUse: (cabinet: Cabinet, size: Partial<PanelSize>) => void;
  onClose: () => void;
}

const mm = (...sizes: number[]) => `${sizes.join(" × ")} mm`;

export default function ChooseCabinetModal({ model: { plate, cabinet }, userId, isAdmin, svc, onUse, onClose }: Props) {
  const now = cabinet?.drawing, radios = useId();
  const [resize, setResize] = useState(false);

  return (
    <CabinetsModal title={now ? "Change cabinet" : "Choose a cabinet"} start={now} userId={userId} isAdmin={isAdmin} svc={svc} onClose={onClose} choose={(chosen, list) => {
      const own = chosen && ownPanel(chosen), fits = own?.width_mm === plate.width_mm && own.height_mm === plate.height_mm;
      const gone = now && list && !list.some((c) => c.id === now.id);
      return {
        above: now ? (
          <p className="modal-note">
            Now: <strong>{now.brand} {now.model}</strong>, {mm(now.width_mm, now.height_mm, now.depth_mm)}.
            {gone && (namesake(list, now) ? " The list has a newer drawing of it." : " It isn't in the list any more.")} Nothing on the panel moves.
          </p>
        ) : <p className="modal-note">Your panel goes in the middle of the cabinet. Nothing on it moves.</p>,
        below: (
          <fieldset className="panel-size">
            <legend>Panel size</legend>
            {fits ? <p>{mm(plate.width_mm, plate.height_mm)}, the size for this cabinet</p> : (
              <>
                <label><input type="radio" name={radios} checked={!resize} onChange={() => setResize(false)} /> Keep mine, {mm(plate.width_mm, plate.height_mm)}</label>
                <label>
                  <input type="radio" name={radios} checked={resize} onChange={() => setResize(true)} />
                  {own ? ` Use this cabinet's, ${mm(own.width_mm, own.height_mm)}` : " Use the cabinet's"}
                </label>
                {chosen && !resize && tooBig(plate, chosen) && <p className="too-big">Yours is bigger than the panel of this cabinet.</p>}
              </>
            )}
          </fieldset>
        ),
        buttons: (
          <button type="button" disabled={!chosen || (chosen.id === now?.id && (fits || !resize))} onClick={() => onUse(chosen!, resize ? own! : {})}>
            {!chosen ? "Use this cabinet" : now && now.id !== chosen.id ? `Change to ${chosen.model}` : `Use ${chosen.model}`}
          </button>
        ),
      };
    }} />
  );
}
