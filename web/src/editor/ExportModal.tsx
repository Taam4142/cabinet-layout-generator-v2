/** What goes into the PDF, PNG, SVG or DXF of a layout that has a cabinet: only the panel, or the panel in its cabinet. */
import { useId, useMemo } from "react";
import type { FileType } from "../export/inBrowser";
import NoAnswer from "../lib/NoAnswer";
import { buildBom } from "../model/bom";
import { typedTwice } from "../model/cabinetBom";
import { missingOptions } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import type { Library } from "../model/types";
import { composeCabinetPages } from "../render/cabinetPages";
import { svgUrl } from "../render/embedSvg";
import { composePageSvg, type Paper } from "../render/page";
import type { DxfScale } from "../service/dxfClient";
import { usePictures } from "../store/usePictures";
import Modal from "./Modal";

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
  const id = useId(), { drawing } = model.cabinet, paper = file === "DXF" ? "A3" : chosen; // the tabs of a DXF are always A3
  const [pictures, load] = usePictures(drawing.id);

  const panel = useMemo(() => svgUrl(composePageSvg(model, library, paper).svg), [model, library, paper]);
  const both = useMemo(() => {
    if (!pictures) return null;
    const { svgs, scales } = composeCabinetPages(model, library, pictures, paper);
    return { urls: svgs.map(svgUrl), scale: `Scale: cabinet 1:${scales[0]}, panel 1:${scales[1]}`, missing: missingOptions(model.cabinet, pictures) };
  }, [model, library, paper, pictures]);
  // the list of materials is in no other file
  const twice = useMemo(() => (file === "DXF" && cabinet ? typedTwice(model, buildBom(model, library).rows).length : 0), [model, library, file, cabinet]);

  return (
    <Modal title="Export" className="export-modal" onClose={onClose} problem={problem}
      actions={<>
        <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        <button type="button" data-focus disabled={!!doing} onClick={onExport}>{doing ? `${doing}…` : `Download ${file}`}</button>
      </>}>
      <div className="export-what">
        <label className={cabinet ? "" : "on"}>
          <strong><input type="radio" name={id} checked={!cabinet} onChange={() => onChange({ cabinet: false })} /> Panel only</strong>
          <span className="export-pages"><img src={panel} alt="" /></span>
          Same as today.
        </label>
        <label className={cabinet ? "on" : ""}>
          <strong><input type="radio" name={id} checked={cabinet} onChange={() => onChange({ cabinet: true })} /> Panel in cabinet</strong>
          <span className="export-pages">
            {both ? both.urls.map((url, i) => <img key={i} src={url} alt="" />)
              : <><span>{pictures === undefined && "Loading the drawing of the cabinet…"}</span><span /></>}
          </span>
          The cabinet first, then the panel on its own, large.
        </label>
      </div>
      {pictures === null && <NoAnswer onRetry={load}>The drawing of the cabinet didn't load.</NoAnswer>}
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
      {twice > 0 && <p className="modal-note bad">{twice === 1 ? "1 line of the BOM may be counted twice. Open the BOM and look at it first." : `${twice} lines of the BOM may be counted twice. Open the BOM and look at them first.`}</p>}
      {cabinet && both?.missing.map((text) => <p key={text} className="modal-note bad">{text}</p>)}
    </Modal>
  );
}
