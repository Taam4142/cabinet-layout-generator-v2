/** Two cards to choose from: only the panel, or the panel in its cabinet. With small pictures of the sheets (useSheets). */
import { useId } from "react";
import NoAnswer from "../lib/NoAnswer";
import type { Sheets } from "./useSheets";

interface Props {
  sheets: Sheets;
  /** the panel in its cabinet */
  cabinet: boolean;
  onChange: (cabinet: boolean) => void;
  /** What stands under "Panel only". */
  panelSays: string;
}

export default function SheetChoice({ sheets: { panel, both, pictures, load }, cabinet, onChange, panelSays }: Props) {
  const id = useId();
  return (
    <>
      <div className="export-what">
        <label className={cabinet ? "" : "on"}>
          <strong><input type="radio" name={id} checked={!cabinet} onChange={() => onChange(false)} /> Panel only</strong>
          <span className="export-pages"><img src={panel} alt="" /></span>
          {panelSays}
        </label>
        <label className={cabinet ? "on" : ""}>
          <strong><input type="radio" name={id} checked={cabinet} onChange={() => onChange(true)} /> Panel in cabinet</strong>
          <span className="export-pages">
            {both ? both.urls.map((url, i) => <img key={i} src={url} alt="" />)
              : <><span>{pictures === undefined && "Loading the drawing of the cabinet…"}</span><span /></>}
          </span>
          The cabinet first, then the panel on its own, large.
        </label>
      </div>
      {pictures === null && <NoAnswer onRetry={load}>The drawing of the cabinet didn't load.</NoAnswer>}
    </>
  );
}
