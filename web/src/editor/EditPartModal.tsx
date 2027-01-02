/**
 * Edit an existing library part — the same fields captured at upload (Name,
 * Category, and the BOM details Manufacturer / Model / Description), so a part can
 * be corrected or filled in later. Size is shown read-only (it comes from the DXF
 * / the part's definition, not free-edited — CLAUDE.md §2). Closes deliberately
 * (Save / Cancel / Esc), never on an outside click, so edits aren't lost.
 */
import { useState } from "react";
import { BANDS } from "../model/library";
import type { LibItem } from "../model/types";
import DepthField from "./DepthField";
import Modal from "./Modal";
import NumberInput from "./NumberInput";
import OffRailField from "./OffRailField";

export interface PartEdit {
  name: string;
  band: number;
  manufacturer: string;
  model: string;
  description: string;
  railOffsetMm: number;
  /** null = nobody knows it */
  depthMm: number | null;
  /** null = as its category says */
  offRail: boolean | null;
}

interface Props {
  item: LibItem;
  /** true when the part is in the shared catalog: saving updates it for everyone, and only an admin may. */
  shared: boolean;
  isAdmin: boolean;
  onSave: (patch: PartEdit) => void;
  onCancel: () => void;
}

export default function EditPartModal({ item, shared, isAdmin, onSave, onCancel }: Props) {
  const locked = shared && !isAdmin;
  const [name, setName] = useState(item.name);
  const [band, setBand] = useState<number>(item.band ?? BANDS[0].band);
  const [manufacturer, setManufacturer] = useState(item.manufacturer ?? "");
  const [model, setModel] = useState(item.model ?? "");
  const [description, setDescription] = useState(item.description ?? "");
  const [railOffset, setRailOffset] = useState<number>(item.rail_offset_mm ?? item.height_mm / 2);
  const [offRail, setOffRail] = useState<boolean | null>(item.off_rail ?? null);
  const [depth, setDepth] = useState<number | null>(item.depth_mm ?? null);

  const save = () => {
    if (name.trim()) onSave({
      name: name.trim(), band, manufacturer: manufacturer.trim(), model: model.trim(),
      description: description.trim(), railOffsetMm: railOffset, depthMm: depth, offRail,
    });
  };

  return (
    <Modal title={locked ? "Shared part" : "Edit part"} onClose={onCancel}
      actions={locked ? <button type="button" data-focus onClick={onCancel}>Close</button> : <>
        <button type="button" className="danger" onClick={onCancel}>Cancel</button>
        <button type="button" disabled={!name.trim()} onClick={save}>Save</button>
      </>}>
      {locked && <p className="modal-note">Everyone uses this part, so only an admin can change it.</p>}

      <p className="measured">
        Size <strong>{item.width_mm} × {item.height_mm} mm</strong>
        {item.source === "dxf" ? " (from the uploaded DXF)" : ""}
      </p>

      <fieldset className="part-fields" disabled={locked}>
        <label className="prow">
          <span className="plabel">Name</span>
          <input type="text" value={name} data-focus={locked ? undefined : true}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        </label>

        <label className="prow">
          <span className="plabel">Category</span>
          <select value={band} onChange={(e) => setBand(Number(e.target.value))}>
            {BANDS.map((b) => <option key={b.band} value={b.band}>{b.band}. {b.name}</option>)}
          </select>
        </label>

        <label className="prow">
          <span className="plabel">Rail line (mm from top)</span>
          <NumberInput step={0.5} value={railOffset} onCommit={setRailOffset} />
        </label>
        <p className="rail-note">
          Distance from the top edge down to the DIN-rail line — devices in a row align on this so their
          hooks match. Set it to the part's centre ({(item.height_mm / 2).toFixed(1)} mm) for centre alignment.
        </p>

        <OffRailField value={offRail} band={band} onChange={setOffRail} />
        <DepthField value={depth} onChange={setDepth} />

        <p className="bom-fields-head">BOM details <span>(shown in the Bill of Materials)</span></p>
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
            placeholder="Full spec line — defaults to the name."
            onChange={(e) => {
              setDescription(e.target.value);
              e.currentTarget.style.height = "auto";
              e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 240)}px`;
            }} />
        </label>
      </fieldset>

      {shared && isAdmin && <p className="bom-note">In the shared library — saving updates it for everyone.</p>}
    </Modal>
  );
}
