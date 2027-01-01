/** What goes into the PDF, PNG, SVG or DXF of a layout that has a cabinet: only the panel, or the panel in its cabinet. */
import { useId } from "react";
import type { FileType } from "../export/inBrowser";
import type { InCabinet } from "../model/cabinetPanel";
import type { Library } from "../model/types";
import type { Paper } from "../render/page";
import type { DxfScale } from "../service/dxfClient";
import Modal from "./Modal";
import SheetChoice from "./SheetChoice";
import { useSheets } from "./useSheets";

export type ExportFile = FileType | "DXF";

export interface ExportChoice {
  file: ExportFile;
  paper: Paper;
  /** of the DXF with only the panel */
  dxfScale: DxfScale;
  /** the panel in its cabinet, or only the panel */
  cabinet: boolean;
}

interface Props extends ExportChoice {
  model: InCabinet;
  library: Library;
  /** what the app does right now, "" = nothing */
  doing: string;
  problem: string | null;
  onChange: (choice: Partial<ExportChoice>) => void;
  onExport: () => void;
  onClose: () => void;
}

/** What comes out: [only the panel, in its cabinet]. */
const FILES: Record<ExportFile, [string, string]> = {
  PDF: ["One page.", "One file with 2 pages."],
  PNG: ["One picture.", "Two pictures, one for each page."],
  SVG: ["One drawing, without frame and title block.", "Two drawings, without frame and title block."],
  DXF: ["One file: the panel, and the tabs A3 SHEET and BOM.", "One file: both drawings in real size, and the tabs CABINET, PANEL and BOM."],
};

export default function ExportModal({ model, library, file, paper: chosen, dxfScale, cabinet, doing, problem, onChange, onExport, onClose }: Props) {
  const id = useId(), paper = file === "DXF" ? "A3" : chosen; // the tabs of a DXF are always A3
  const sheets = useSheets(model, library, paper), { both, bomSays } = sheets;

  return (
    <Modal title="Export" className="export-modal" onClose={onClose} problem={problem}
      actions={<>
        <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        <button type="button" data-focus disabled={!!doing} onClick={onExport}>{doing ? `${doing}…` : `Download ${file}`}</button>
      </>}>
      <SheetChoice sheets={sheets} cabinet={cabinet} onChange={(c) => onChange({ cabinet: c })} panelSays="Only the panel, large." />
      <div className="export-file">
        <span id={`${id}file`}>File type</span>
        <span className="seg" role="group" aria-labelledby={`${id}file`}>
          {(Object.keys(FILES) as ExportFile[]).map((f) => (
            <button key={f} type="button" aria-pressed={f === file} onClick={() => onChange({ file: f })}>{f}</button>
          ))}
        </span>
        {file === "DXF" && !cabinet && (
          <label>Scale{" "}
            <select value={dxfScale} onChange={(e) => onChange({ dxfScale: e.target.value as DxfScale })}>
              <option value="1:1">1:1</option><option value="1:100">1:100</option>
            </select>
          </label>
        )}
        {(file === "PDF" || file === "PNG") && (
          <label>Paper{" "}
            <select value={paper} onChange={(e) => onChange({ paper: e.target.value as Paper })}>
              <option value="A4">A4</option><option value="A3">A3</option>
            </select>
          </label>
        )}
        {file !== "SVG" && <span className="export-scale">{cabinet ? both?.scale : file !== "DXF" && "Not to scale"}</span>}
      </div>
      <p className="modal-note">{FILES[file][cabinet ? 1 : 0]}</p>
      {cabinet && file === "DXF" && bomSays && <p className="modal-note bad">{bomSays}</p>}
      {cabinet && both?.missing.map((text) => <p key={text} className="modal-note bad">{text}</p>)}
    </Modal>
  );
}
