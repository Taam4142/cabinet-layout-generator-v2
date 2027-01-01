/** What is chosen on the doors, at the right side of the tab "Cabinet": its fields, and what people can do with it. */
import {
  centreDoorParts, COLOURS, DOOR_NAME, doorBox, doorsOf, KIND_NAME, moveDoorParts, removeDoorParts, rowOf, updateDoorPart, type Door,
} from "../model/doorParts";
import { doorUnconfirmed } from "../model/confirm";
import { doorDepth, USUAL_DEPTH } from "../model/depth";
import { hmiBrands, hmiOf, HMIS, type Hmi } from "../model/hmi";
import type { DoorPart, LayoutCabinet, LayoutModel, Library } from "../model/types";
import BadPart from "./BadPart";
import CustomPartFields, { type EditPart } from "./CustomPartFields";
import { Field, Num, Row } from "./fields";
import type { SetModel } from "./PropertiesPanel";

interface Props {
  model: LayoutModel;
  library: Library;
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  set: SetModel;
  editPart: EditPart;
  /** One more of this beside it. false = there is no room. */
  onCopy: (id: string) => boolean;
  /** Something didn't work: say it. */
  onProblem: (message: string) => void;
}

const PLATE_LINES = ["Line 1", "Line 2", "Line 3"];

export default function DoorPartPanel({ model, library, selected, onSelect, set, editPart, onCopy, onProblem }: Props) {
  const cabinet = model.cabinet!, parts = (cabinet.parts ?? []).filter((p) => selected.includes(p.id)), inside = parts.every((p) => p.on === "inner");
  // A field may finish when something else is chosen already, so these take the drawing as it is then
  const change = (f: (c: LayoutCabinet) => LayoutCabinet, again?: boolean) => set((m) => (m.cabinet ? { ...m, cabinet: f(m.cabinet) } : m), again);
  const patch = (id: string, p: Partial<DoorPart>, again?: boolean) => change((c) => updateDoorPart(c, id, p), again);
  const centre = <button type="button" title="The same room at their left and right" onClick={() => change((c) => centreDoorParts(c, library, selected))}>⬌ Centre {inside ? "in the cabinet" : "on the door"}</button>;
  const remove = (label: string) => <button type="button" className="danger" onClick={() => { change((c) => removeDoorParts(c, selected)); onSelect([]); }}>{label}</button>;

  if (parts.length !== 1) return (
    <>
      <h3>{parts.length} parts selected</h3>
      <p className="muted small">Shift-click adds or removes one, Ctrl+A = all, Esc = none. Arrow keys move them (Shift = 10 mm).</p>
      <div className="panel-actions">{centre}{remove(`Delete ${parts.length} parts`)}</div>
    </>
  );

  const p = parts[0], item = library[p.lib_key ?? ""], box = doorBox(p, library), plate = p.kind === "plate", doors = doorsOf(p.kind, cabinet.drawing);
  const x = plate ? box.x : p.x_mm, y = plate ? box.y : p.y_mm, number = (v: number) => +v.toFixed(2);
  const lines = p.text.split("\n"), colours = COLOURS[p.kind];

  return (
    <div key={p.id} className="door-form">
      <h3>{p.kind === "own" ? item?.name || "Your own part" : KIND_NAME[p.kind] ?? "Unknown part"}</h3>
      {p.kind === "own" && <BadPart model={model} library={library} libKey={p.lib_key ?? ""} set={set} />}
      {p.kind === "hmi" && <HmiFields part={p} patch={(c, again) => patch(p.id, c, again)} />}
      {plate && PLATE_LINES.map((label, i) => (
        <Field key={label} label={label} value={lines[i] ?? ""} onChange={(v) => patch(p.id, { text: PLATE_LINES.map((_, k) => (k === i ? v : lines[k] ?? "")).join("\n").trimEnd() })} />
      ))}
      {item?.source === "rect" && item.custom && <CustomPartFields item={item} editPart={editPart} />}
      <Field label="Tag" value={p.tag} onChange={(v) => patch(p.id, { tag: v })} />
      {!plate && <Field label="Text under it" value={p.text} placeholder={p.tag} onChange={(v) => patch(p.id, { text: v })} />}
      {p.kind === "meter" && <Field label="Unit" value={p.unit ?? ""} placeholder="none" onChange={(v) => patch(p.id, { unit: v })} />}
      {colours && (
        <Row label="Colour">
          <select aria-label="Colour" title="For the parts list. The drawing has no colours" value={p.colour ?? ""} onChange={(e) => patch(p.id, { colour: e.target.value || undefined })}>
            <option value="">— not chosen —</option>
            {[...colours, ...(p.colour && !colours.includes(p.colour) ? [p.colour] : [])].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Row>
      )}
      {(plate || p.kind === "meter") && <SizeFields part={p} patch={(c, again) => patch(p.id, c, again)} />}
      {(doors.length > 1 || !doors.includes(p.on)) && (
        <Row label="Place">
          <select aria-label="Place" value={doors.includes(p.on) ? p.on : ""} onChange={(e) => patch(p.id, { on: e.target.value as Door })}>
            {!doors.includes(p.on) && <option value="">{DOOR_NAME[p.on] ?? "Unknown"}: not there</option>}
            {doors.map((d) => <option key={d} value={d}>{DOOR_NAME[d]}</option>)}
          </select>
        </Row>
      )}
      <DepthRow part={p} library={library} patch={(c, again) => patch(p.id, c, again)} />
      <Num label="X (mm)" value={number(x)} onChange={(v, again) => change((c) => moveDoorParts(c, [p.id], v - x, 0), again)} />
      <Num label="Y (mm)" value={number(y)} onChange={(v, again) => change((c) => moveDoorParts(c, [p.id], 0, v - y), again)} />
      <p className="muted small">
        From the top left corner of the cabinet to {plate ? "that of the plate" : p.kind === "own" ? "the middle of the part" : "the middle of the hole"}.
        {!plate && " Without a text its tag is printed under it."}{colours && " The colour is only for the parts list."}
      </p>
      <div className="panel-actions">
        {centre}
        <button type="button" title="All parts on the same line. Then centre, move or delete them together" onClick={() => onSelect(rowOf(cabinet, p.id).map((o) => o.id))}>⬌ Select row</button>
        <button type="button" title="One more of the same, with the next tag" 
          onClick={() => { if (!onCopy(p.id)) onProblem("There is no room for one more in this row. Move something, or add it from the left side."); }}>Copy beside</button>
        {remove("Delete")}
      </div>
    </div>
  );
}

type Patch = (change: Partial<DoorPart>, again?: boolean) => void;

function SizeFields({ part: p, patch }: { part: DoorPart; patch: Patch }) {
  return (
    <>
      <Num label="Width (mm)" above={0} value={p.width_mm} onChange={(v, again) => patch({ width_mm: v }, again)} />
      <Num label="Height (mm)" above={0} value={p.height_mm} onChange={(v, again) => patch({ height_mm: v }, again)} />
    </>
  );
}

/** How far it reaches behind the door. A name plate doesn't, and a part of the library has the number there. */
function DepthRow({ part: p, library, patch }: { part: DoorPart; library: Library; patch: Patch }) {
  const depth = doorDepth(p, library), item = library[p.lib_key ?? ""];
  if (p.kind === "own") return p.on === "inner" || !item || (item.source === "rect" && item.custom) ? null : (
    <p className="muted small">{depth ? `${depth.mm} mm deep.` : "Nobody knows how deep it is yet. Type it in the library, then the depth check counts it. For a shared part an admin has to do that."}</p>
  );
  if (!USUAL_DEPTH[p.kind]) return null;
  return (
    <>
      <Num label="Behind the door (mm)" title="How far it reaches into the cabinet" above={0} value={depth?.mm ?? null} onChange={(v, again) => patch({ depth_mm: v }, again)} />
      {depth?.guess && <p className="muted small">{depth.mm} mm is only an estimate. The data sheet has the right number.</p>}
    </>
  );
}

const OTHER = "other";

/** Brand and model decide the size. One that isn't in the list is typed. */
function HmiFields({ part: p, patch }: { part: DoorPart; patch: Patch }) {
  const known = hmiOf(p.brand, p.model), use = ({ brand, model, front }: Hmi) => patch({ brand, model, width_mm: front.w, height_mm: front.h, depth_mm: undefined, confirm: undefined });
  const size = ({ w, h }: Hmi["front"]) => `${w} × ${h} mm`;
  return (
    <>
      <Row label="Brand">
        <select aria-label="Brand" value={known ? known.brand : OTHER} onChange={(e) => (e.target.value === OTHER ? patch({ brand: "", model: "", confirm: true }) : use(HMIS.find((h) => h.brand === e.target.value)!))}>
          {hmiBrands().map((b) => <option key={b} value={b}>{b}</option>)}
          <option value={OTHER}>Another one</option>
        </select>
      </Row>
      {known ? (
        <>
          <Row label="Model">
            <select aria-label="Model" value={known.model} onChange={(e) => use(hmiOf(known.brand, e.target.value)!)}>
              {HMIS.filter((h) => h.brand === known.brand).map((h) => <option key={h.model} value={h.model}>{h.model}, {h.inch}″</option>)}
            </select>
          </Row>
          <p className="muted small">
            Front {p.width_mm} × {p.height_mm} mm, hole in the door {size(known.hole)}, depth {known.depth} mm. Check the data sheet before you cut.
          </p>
        </>
      ) : (
        <>
          <Field label="Its brand" value={p.brand ?? ""} onChange={(v) => patch({ brand: v })} />
          <Field label="Its model" value={p.model ?? ""} onChange={(v) => patch({ model: v })} />
          <SizeFields part={p} patch={patch} />
          <Row label="Size confirmed"><input type="checkbox" aria-label="Size confirmed" checked={!doorUnconfirmed(p)} onChange={(e) => patch({ confirm: e.target.checked ? undefined : true })} /></Row>
          <p className="muted small">{doorUnconfirmed(p) ? "This is still the size of another one. Type width and height as people see it on the door, then tick the box. The data sheet has them." : "Width and height as people see it on the door. The data sheet has them."}</p>
        </>
      )}
    </>
  );
}
