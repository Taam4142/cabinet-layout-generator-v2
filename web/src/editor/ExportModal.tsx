/** What goes into the PDF, PNG or SVG of a layout that has a cabinet: only the panel, or the panel in its cabinet. */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { FileType } from "../export/inBrowser";
import NoAnswer from "../lib/NoAnswer";
import { missingOptions } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import type { CabinetPictures, Library } from "../model/types";
import { composeCabinetPages } from "../render/cabinetPages";
import { svgUrl } from "../render/embedSvg";
import { composePageSvg, type Paper } from "../render/page";
import { picturesOf } from "../store/cabinetStore";
import Modal from "./Modal";

export interface ExportChoice {
  file: FileType;
  paper: Paper;
  /** the panel in its cabinet, or only the panel */
  cabinet: boolean;
}

interface Props extends ExportChoice {
  model: InCabinet;
  library: Library;
  busy: boolean;
  problem: string | null;
  onChange: (choice: Partial<ExportChoice>) => void;
  onExport: () => void;
  onClose: () => void;
}

/** What comes out: [only the panel, in its cabinet]. */
const FILES: Record<FileType, [string, string]> = {
  PDF: ["One page.", "One file with 2 pages."],
  PNG: ["One picture.", "Two pictures, one for each page."],
  SVG: ["One drawing, without frame and title block.", "Two drawings, without frame and title block."],
};

export default function ExportModal({ model, library, file, paper, cabinet, busy, problem, onChange, onExport, onClose }: Props) {
  const id = useId(), { drawing } = model.cabinet;
  const [pictures, setPictures] = useState<CabinetPictures | null>(); // undefined = on the way, null = no answer
  const load = useCallback(() => picturesOf(drawing.id).then(setPictures), [drawing.id]);
  useEffect(() => { void load(); }, [load]);

  const panel = useMemo(() => svgUrl(composePageSvg(model, library, paper).svg), [model, library, paper]);
  const both = useMemo(() => {
    if (!pictures) return null;
    const { svgs, scales } = composeCabinetPages(model, library, pictures, paper);
    return { urls: svgs.map(svgUrl), scale: `Scale: cabinet 1:${scales[0]}, panel 1:${scales[1]}`, missing: missingOptions(model.cabinet, pictures) };
  }, [model, library, paper, pictures]);

  return (
    <Modal title="Export" className="export-modal" onClose={onClose} problem={problem}
      actions={<>
        <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        <button type="button" data-focus disabled={busy} onClick={onExport}>{busy ? `Making the ${file}…` : `Download ${file}`}</button>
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
          {(Object.keys(FILES) as FileType[]).map((f) => (
            <button key={f} type="button" aria-pressed={f === file} onClick={() => onChange({ file: f })}>{f}</button>
          ))}
        </span>
        {file !== "SVG" && (
          <label>Paper{" "}
            <select value={paper} onChange={(e) => onChange({ paper: e.target.value as Paper })}>
              <option value="A4">A4</option><option value="A3">A3</option>
            </select>
          </label>
        )}
        {file !== "SVG" && <span className="export-scale">{cabinet ? both?.scale : "Not to scale"}</span>}
      </div>
      <p className="modal-note">{FILES[file][cabinet ? 1 : 0]}</p>
      {cabinet && both?.missing.map((text) => <p key={text} className="modal-note bad">{text}</p>)}
    </Modal>
  );
}
