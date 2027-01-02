/**
 * Equipment upload confirm dialog (SKILL.md §3.1).
 *
 * Shows the SVG the service rendered (the picture) + the measured size; the
 * engineer picks a CATEGORY and CONFIRMs before the part joins the library, or
 * Cancels. When signed in, a checkbox offers to add it to the SHARED library.
 * A drawing that isn't in mm by its own header is never converted silently: the
 * engineer chooses the unit by the size it gives.
 */
import { useState } from "react";
import { BANDS } from "../model/library";
import type { UploadResult } from "../service/dxfClient";
import { partSvg, svgUrl } from "../render/embedSvg";
import { why } from "../lib/why";
import { DRAWN_IN, sizeIn, type Upload } from "./partFiles";
import DepthField from "./DepthField";
import Modal from "./Modal";
import NumberInput from "./NumberInput";
import OffRailField from "./OffRailField";

/** BOM part data captured at upload (all optional — blank stays "-" in the BOM). */
export interface BomMeta {
  manufacturer: string;
  model: string;
  description: string;
}

export interface PartForm {
  name: string;
  shared: boolean;
  band: number;
  meta: BomMeta;
  railOffsetMm: number;
  /** null = not known */
  depthMm: number | null;
  /** null = as its category says */
  offRail: boolean | null;
  /** how many mm one unit of the drawing is */
  toMm: number;
}

interface Props {
  result: UploadResult;
  defaultName: string;
  /** "2 of 5", or "" for a single file */
  position: string;
  /** how many files wait behind this one */
  waiting: number;
  like: Upload["like"];
  /** true when signed in (cloud), so the part can be shared. */
  canShare: boolean;
  /** throws when the service can't convert the drawing */
  onConfirm: (form: PartForm) => Promise<void>;
  onSkip: () => void;
  onCancel: () => void;
}

export default function UploadModal({ result, defaultName, position, waiting, like, canShare, onConfirm, onSkip, onCancel }: Props) {
  const [name, setName] = useState(defaultName);
  const [shared, setShared] = useState(like?.shared ?? false);
  const [band, setBand] = useState<number>(like?.band ?? BANDS[0].band);
  const [manufacturer, setManufacturer] = useState(like?.manufacturer ?? "");
  const [model, setModel] = useState("");
  const [description, setDescription] = useState("");
  const noUnit = result.units === "not given";
  // null = the file says inches (or cm, …). Many such files are drawn in mm all the same, so somebody must look
  const [toMm, setToMm] = useState<number | null>(result.units_confirmed || noUnit ? 1 : null);
  // rail datum: prefer the DXF origin (from the service); else default to the centre
  const railIn = (mm: number) => +((result.rail_offset_mm ?? result.height_mm / 2) * mm).toFixed(3);
  const [railOffset, setRailOffset] = useState<number>(railIn(1));
  const [offRail, setOffRail] = useState<boolean | null>(null);
  const [depth, setDepth] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const ready = !!name.trim() && toMm !== null && !busy;
  const confirm = async () => {
    if (!ready) return;
    setBusy(true);
    setProblem("");
    try {
      await onConfirm({
        name: name.trim(), shared: canShare && shared, band, railOffsetMm: railOffset, depthMm: depth, offRail, toMm,
        meta: { manufacturer: manufacturer.trim(), model: model.trim(), description: description.trim() },
      });
    } catch (e) {
      setProblem(why(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={`Confirm uploaded part${position && ` (${position})`}`} onClose={onCancel} problem={problem}
      actions={<>
        <button type="button" className="danger" onClick={onCancel}>{waiting ? `Cancel all ${waiting + 1}` : "Cancel"}</button>
        {waiting > 0 && <button type="button" className="ghost" title="Leave this one out and go on with the next" disabled={busy} onClick={onSkip}>Skip</button>}
        <button type="button" disabled={!ready} title={toMm === null ? "Choose the right size first" : undefined} onClick={() => void confirm()}>
          {busy ? "Converting to mm…" : canShare && shared ? "Add to shared library" : "Add to this project"}
        </button>
      </>}>
      <div className="upload-preview"><img alt="The part as it will be drawn" src={svgUrl(partSvg(result.svg, 800) ?? result.svg)} /></div>

      <p className="measured">
        Measured <strong>{toMm === null ? "?" : sizeIn(result, toMm)}</strong>
      </p>
      {!result.units_confirmed && (
        <p className="warn-units">
          {noUnit
            ? "⚠ The file doesn't say its unit. Is this the real size of the part? If not, choose another unit."
            : `⚠ The file says it is drawn in ${result.units}. Choose the line with the real size of the part.`}
        </p>
      )}
      <label className="prow">
        <span className="plabel">Drawn in</span>
        <select value={toMm ?? ""} onChange={(e) => { const mm = Number(e.target.value); setToMm(mm); setRailOffset(railIn(mm)); }}>
          {toMm === null && <option value="">— choose the right size —</option>}
          {DRAWN_IN.map(([unit, mm]) => <option key={unit} value={mm}>{unit}: {sizeIn(result, mm)}</option>)}
        </select>
      </label>

      <label className="prow">
        <span className="plabel">Rail line (mm from top)</span>
        <NumberInput step={0.5} value={railOffset} onCommit={setRailOffset} />
      </label>
      <p className="rail-note">
        {result.rail_from_origin
          ? "From the DXF origin (0,0) — the DIN-rail datum. Devices in a row align on this line so their rail hooks match."
          : "Default: the part's centre (the DXF 0,0 wasn't inside the outline). Set this to the rail line so devices align by the rail."}
      </p>

      <OffRailField value={offRail} band={band} onChange={setOffRail} />
      <DepthField value={depth} onChange={setDepth} />

      <label className="prow">
        <span className="plabel">Name</span>
        <input type="text" value={name} data-focus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void confirm(); }} />
      </label>

      <label className="prow">
        <span className="plabel">Category</span>
        <select value={band} onChange={(e) => setBand(Number(e.target.value))}>
          {BANDS.map((b) => <option key={b.band} value={b.band}>{b.band}. {b.name}</option>)}
        </select>
      </label>

      <p className="bom-fields-head">BOM details <span>(optional — shown in the Bill of Materials; editable later)</span></p>
      <label className="prow">
        <span className="plabel">Manufacturer</span>
        <input type="text" value={manufacturer} placeholder="e.g. MEANWELL" onChange={(e) => setManufacturer(e.target.value)} />
      </label>
      <label className="prow">
        <span className="plabel">Model</span>
        <input type="text" value={model} placeholder="e.g. NDR-120-24" onChange={(e) => setModel(e.target.value)} />
      </label>
      <label className="prow prow-col">
        <span className="plabel">Description</span>
        <textarea className="bom-desc" value={description} rows={2}
          placeholder="Full spec line — defaults to the name. e.g. MINIATURE CIRCUIT BREAKER PL9X, 2 POLES, 16A, RATED AC 230/400V, RATED BREAKING CAPACITY 6KA"
          onChange={(e) => {
            setDescription(e.target.value);
            e.currentTarget.style.height = "auto";
            e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 240)}px`;
          }} />
      </label>

      {canShare && (
        <label className="share-opt">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>Add to the <strong>shared library</strong> — keep it permanently, usable in every project by everyone.</span>
        </label>
      )}
    </Modal>
  );
}
