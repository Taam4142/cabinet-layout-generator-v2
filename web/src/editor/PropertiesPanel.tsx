/**
 * The right panel: per-entity editors (element / duct / set / label), the plate +
 * title-block fields, row heights and the validation list. Extracted verbatim from
 * App.tsx (ROADMAP #8). Selection-derived values, rows and validation are computed
 * here; the model, library and selection state live in App.
 */
import { useMemo, useRef } from "react";
import type { Library, LibItem, RectLibItem, LayoutModel } from "../model/types";
import { STOPPER_BANDS } from "../model/library";
import { sizeUnconfirmed, withCustomSize, withSizeConfirmed } from "../model/confirm";
import type { Issue } from "../model/validate";
import { marks } from "../model/marks";
import { allPlaces, placesOf, type Place } from "../model/places";
import { drawable } from "../model/resolve";
import { groupLayout } from "../model/sets";
import { detectRows, centerRowDevices, packRow, type RowResizeMode } from "../model/rows";
import {
  updateElement, updateDuct, updateGroup, updateLabel,
  setRotation, fitDuctWidth, explodeGroup, addLabel, addLabelPlate, replacePart,
} from "../model/edit";
import { selectRow } from "../model/marquee";
import type { Selection } from "./FabricStage";
import type { PartFields } from "../store/libraryStore";
import NumberInput from "./NumberInput";
import TextInput from "./TextInput";
import PartSelect from "./PartSelect";

export interface InsertTarget { kind: "element" | "group"; id: string; name: string }

interface Props {
  model: LayoutModel;
  library: Library;
  /** what `validate` found, mistakes first */
  issues: Issue[];
  set: (m: LayoutModel) => void;
  /** Edit a library part in this layout. */
  editPart: (libKey: string, f: (i: LibItem) => LibItem) => void;
  /** `set`, together with a new part made for this layout: one Undo step. */
  setWithPart: (m: LayoutModel, item: LibItem) => void;
  selections: Selection[];
  setSelections: (s: Selection[]) => void;
  rowMode: RowResizeMode;
  setRowMode: (m: RowResizeMode) => void;
  onRowHeight: (index: number, height: number) => void;
  deleteSelected: () => void;
  sharedKeys: ReadonlySet<string>;
  isAdmin: boolean;
  /** Change a library part: here, or for everyone when it is shared. */
  savePart: (libKey: string, fields: PartFields) => void;
  onInsertFor: (t: InsertTarget) => void;
}

export default function PropertiesPanel({
  model, library, issues, set, editPart, setWithPart, selections, setSelections,
  rowMode, setRowMode, onRowHeight, deleteSelected, sharedKeys, isAdmin, savePart, onInsertFor,
}: Props) {
  const places = useMemo(() => new Map(allPlaces(model).map((p) => [p.id, p])), [model]);
  const panel = useRef<HTMLElement>(null);
  const rows = useMemo(() => detectRows(model), [model]);

  // exactly-one selection drives the per-entity editor; >1 shows a multi panel
  const single = selections.length === 1 ? selections[0] : null;
  const multi = selections.length > 1;
  const selEl = single?.kind === "element" ? model.elements.find((e) => e.id === single.id) ?? null : null;
  const selItem = selEl ? library[selEl.lib_key] : undefined;
  const selIsLabel = selItem?.source === "rect" && selItem.label_plate === true;
  const selDuct = single?.kind === "duct" ? model.ducts.find((d) => d.id === single.id) ?? null : null;
  const selGroup = single?.kind === "group" ? model.groups.find((g) => g.id === single.id) ?? null : null;
  const selLabel = single?.kind === "label" ? model.labels.find((l) => l.id === single.id) ?? null : null;
  const selRun = selGroup && groupLayout(selGroup, library); // null: it can't be drawn
  const selRed = !!selGroup && marks(model, library).some((m) => m.id === selGroup.id); // it or a cap of it
  const fitted = selDuct ? fitDuctWidth(model, selDuct.id) : model; // the same model: no room to fit it into

  function rotateSelected() {
    if (!single || (single.kind !== "element" && single.kind !== "group")) return;
    const cur = selEl?.rot_deg ?? selGroup?.rot_deg ?? 0;
    set(setRotation(model, single.kind, single.id, cur + 90));
  }

  function addPartLabel(kind: "element" | "group", refId: string) {
    const { model: m2, id } = addLabel(model, kind, refId);
    set(m2);
    setSelections([{ id, kind: "label" }]);
  }

  /** The plate is selected afterwards, so you can type its marker straight away. */
  function addPlateToStopper() {
    const r = selEl && addLabelPlate(model, selEl.id, library);
    if (!r) return;
    setWithPart(r.model, r.part);
    setSelections([{ id: r.id, kind: "element" }]);
  }

  /** Select what an issue is about (null: the plate). Its fields are at the top. */
  function show(place: Place | null) {
    setSelections(place ? [{ id: place.id, kind: place.kind }] : []);
    panel.current?.scrollTo({ top: 0 });
  }

  // mistakes of what is selected, without those of its part: `BadPart` says them
  const shown = selections.length ? single?.id : "plate";
  const own = issues.filter((i) => i.level === "error" && i.ref === shown && i.code !== "MISSING_PART" && i.code !== "BAD_SIZE");

  return (
    <aside className="panel" ref={panel}>
      {own.map((i) => <p key={i.code} className="mistake">{i.message}.</p>)}
      {multi ? (
        <>
          <h3>{selections.length} objects selected</h3>
          <p className="muted small">
            Shift+drag to sweep more (left→right = fully inside; right→left = touching), Shift-click to
            add/remove one, Ctrl+A = all, Esc = clear. Arrow keys nudge (Shift = 10mm), Delete removes all.
          </p>
          <button type="button" className="danger" onClick={deleteSelected}>Delete {selections.length} objects</button>
        </>
      ) : selEl ? (
        <>
          <h3>Element</h3>
          <BadPart model={model} library={library} libKey={selEl.lib_key} set={set} />
          {(() => {
            const it = library[selEl.lib_key];
            if (!it) return null;
            if (it.source === "rect" && it.custom) {
              const edit = (f: (i: RectLibItem) => RectLibItem) => editPart(selEl.lib_key, (i) => f(i as RectLibItem));
              const open = sizeUnconfirmed(it);
              return (
                <>
                  <Field label="Part No" value={it.name} onChange={(v) => edit((i) => ({ ...i, name: v }))} />
                  <Num label="Width (mm)" value={it.width_mm} onChange={(v) => v > 0 && edit((i) => withCustomSize(i, { width_mm: v }))} />
                  <Num label="Height (mm)" value={it.height_mm} onChange={(v) => v > 0 && edit((i) => withCustomSize(i, { height_mm: v }))} />
                  <Row label="Size confirmed">
                    <input type="checkbox" aria-label="Size confirmed" checked={!open} onChange={(e) => edit((i) => withSizeConfirmed(i, e.target.checked))} />
                  </Row>
                  {open && <p className="rail-note">Drawn dashed: nobody confirmed {it.width_mm} × {it.height_mm} mm yet. Type both numbers, or tick the box if they are right.</p>}
                </>
              );
            }
            return <Row label="Library"><span className="ro">{it.name}</span></Row>;
          })()}
          <Field label="Tag" value={selEl.tag} onChange={(v) => set(updateElement(model, selEl.id, { tag: v }))} />
          <Num label="X (mm)" value={selEl.x_mm} onChange={(v) => set(updateElement(model, selEl.id, { x_mm: v }))} />
          <Num label="Y (mm)" value={selEl.y_mm} onChange={(v) => set(updateElement(model, selEl.id, { y_mm: v }))} />
          <Num label="Gap before (mm)" value={selEl.gap_before_mm} step={0.1} onChange={(v) => set(updateElement(model, selEl.id, { gap_before_mm: v }))} />
          <Num label="Duct clearance (mm)" value={selEl.clearance_to_duct_mm} step={0.5} onChange={(v) => set(updateElement(model, selEl.id, { clearance_to_duct_mm: v }))} />
          <Row label="Rotation"><span className="ro">{selEl.rot_deg}°</span> <button type="button" onClick={rotateSelected}>+90°</button></Row>
          {selItem && (
            <PartFieldset key={selEl.lib_key} item={selItem} bom={!selIsLabel} shared={sharedKeys.has(selEl.lib_key)}
              isAdmin={isAdmin} onChange={(f) => savePart(selEl.lib_key, f)} />
          )}
          <div className="panel-actions">
            {selItem && (
              <>
                <button type="button" title="Insert a part beside this one — the row shifts open automatically"
                  onClick={() => onInsertFor({ kind: "element", id: selEl.id, name: selItem.name })}>⇤⇥ Insert beside…</button>
                <button type="button" title="Select every device on this rail line (then arrow-nudge or delete the pack)"
                  onClick={() => setSelections(selectRow(model, library, { id: selEl.id, kind: "element" }))}>⬌ Select row</button>
              </>
            )}
            {STOPPER_BANDS.has(library[selEl.lib_key]?.band ?? -1) && (
              <button type="button" title="Drop a same-size label plate on this stopper (locked pair)" onClick={addPlateToStopper}>Add label plate</button>
            )}
            <button type="button" onClick={() => addPartLabel("element", selEl.id)}>+ Label</button>
            <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
          </div>
        </>
      ) : selDuct ? (
        <>
          <h3>Wire duct</h3>
          <Num label="X (mm)" value={selDuct.x_mm} onChange={(v) => set(updateDuct(model, selDuct.id, { x_mm: v }))} />
          <Num label="Y (mm)" value={selDuct.y_mm} onChange={(v) => set(updateDuct(model, selDuct.id, { y_mm: v }))} />
          <Num label="Length (mm)" value={selDuct.length_mm} onChange={(v) => v > 0 && set(updateDuct(model, selDuct.id, { length_mm: v }))} />
          <Num label="Width (mm)" value={selDuct.width_mm} onChange={(v) => v > 0 && set(updateDuct(model, selDuct.id, { width_mm: v }))} />
          <Num label="Label H (mm)" value={selDuct.label_h_mm} onChange={(v) => set(updateDuct(model, selDuct.id, { label_h_mm: v }))} />
          <div className="panel-actions">
            {selDuct.rot_deg % 180 === 0 && (
              <button type="button" disabled={fitted === model} onClick={() => set(fitted)}
                title={fitted === model ? "There is no room between the side ducts" : "Re-span this duct exactly between the side ducts"}>Fit width</button>
            )}
            <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
          </div>
        </>
      ) : selGroup ? (
        <>
          <h3>Set ×{selGroup.count}</h3>
          <BadPart model={model} library={library} libKey={selGroup.lib_key} set={set} />
          {library[selGroup.lib_key] && <Row label="Library"><span className="ro">{library[selGroup.lib_key].name}</span></Row>}
          <Field label="First tag" value={selGroup.tag_start ?? ""} onChange={(v) => set(updateGroup(model, selGroup.id, { tag_start: v || null }))} />
          <Num label="X (mm)" value={selGroup.x_mm} onChange={(v) => set({ ...model, groups: model.groups.map((g) => g.id === selGroup.id ? { ...g, x_mm: v } : g) })} />
          <Num label="Y (mm)" value={selGroup.y_mm} onChange={(v) => set({ ...model, groups: model.groups.map((g) => g.id === selGroup.id ? { ...g, y_mm: v } : g) })} />
          <Num label="Count" value={selGroup.count} onChange={(v) => set({ ...model, groups: model.groups.map((g) => g.id === selGroup.id ? { ...g, count: Math.max(1, Math.floor(v)) } : g) })} />
          <Num label="Internal gap (mm)" value={selGroup.internal_gap_mm} step={0.1} onChange={(v) => set({ ...model, groups: model.groups.map((g) => g.id === selGroup.id ? { ...g, internal_gap_mm: v } : g) })} />
          <Row label="Rotation"><span className="ro">{selGroup.rot_deg}°</span> <button type="button" onClick={rotateSelected}>+90°</button></Row>
          {/* caps flanking the run (end covers etc.) — editable on an existing set */}
          <Row label="Start cap">
            <PartSelect library={library} value={selGroup.cap_start_key ?? ""} none="— none —" label="Start cap"
              onChange={(k) => set(updateGroup(model, selGroup.id, { cap_start_key: k || null }))} />
          </Row>
          <Row label="End cap">
            <PartSelect library={library} value={selGroup.cap_end_key ?? ""} none="— none —" label="End cap"
              onChange={(k) => set(updateGroup(model, selGroup.id, { cap_end_key: k || null }))} />
          </Row>
          <div className="panel-actions">
            {selRun && (
              <>
                <button type="button" title="Insert a part beside this set — the row shifts open automatically"
                  onClick={() => onInsertFor({ kind: "group", id: selGroup.id, name: `set ${library[selGroup.lib_key].name}` })}>⇤⇥ Insert beside…</button>
                <button type="button" title="Select every device on this rail line (then arrow-nudge or delete the pack)"
                  onClick={() => setSelections(selectRow(model, library, { id: selGroup.id, kind: "group" }))}>⬌ Select row</button>
              </>
            )}
            <button type="button" onClick={() => addPartLabel("group", selGroup.id)}>+ Label</button>
            <button type="button" disabled={selRed} title={selRed ? "First repair what is red: it would be lost" : undefined}
              onClick={() => { set(explodeGroup(model, selGroup.id, library)); setSelections([]); }}>Explode</button>
            <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
          </div>
        </>
      ) : selLabel ? (
        <>
          <h3>Label</h3>
          <Field label="Text" value={selLabel.text} onChange={(v) => set(updateLabel(model, selLabel.id, { text: v }))} />
          <Row label="Anchored to"><span className="ro">{selLabel.anchor}</span></Row>
          <p className="muted small">Drag the label on the plate to reposition it relative to its part.</p>
          <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
        </>
      ) : (
        <>
          <h3>Plate</h3>
          <Num label="Width (mm)" value={model.plate.width_mm} onChange={(v) => v > 0 && set({ ...model, plate: { ...model.plate, width_mm: v } })} />
          <Num label="Height (mm)" value={model.plate.height_mm} onChange={(v) => v > 0 && set({ ...model, plate: { ...model.plate, height_mm: v } })} />
          <p className="muted small">Adjust the mounting-plate size, then press <strong>Fit</strong> to recenter the view. Select an item to edit it, or click/drag a library part to add one.</p>

          <h3 className="mt">Title block</h3>
          <p className="muted small">Prints on the PDF/PNG sheet and the DXF "A3 SHEET" layout. Blank fields stay blank.</p>
          {(() => {
            const setProj = (patch: Partial<LayoutModel["project"]>) =>
              set({ ...model, project: { ...model.project, ...patch } });
            return (
              <>
                <Field label="Title line 2" value={model.project.title2 ?? ""} onChange={(v) => setProj({ title2: v })} />
                <Field label="Project no." value={model.project.project_no ?? ""} onChange={(v) => setProj({ project_no: v })} />
                <Field label="Drawing no." value={model.project.drawing_no ?? ""} onChange={(v) => setProj({ drawing_no: v })} />
                <Field label="Sheet" value={model.project.sheet_no ?? ""} onChange={(v) => setProj({ sheet_no: v })} />
                <Field label="Rev" value={model.project.rev} onChange={(v) => setProj({ rev: v })} />
                <Field label="Rev date" value={model.project.date ?? ""} onChange={(v) => setProj({ date: v })} />
                <Field label="Rev description" value={model.project.rev_desc ?? ""} onChange={(v) => setProj({ rev_desc: v })} />
                <Field label="By" value={model.project.by ?? ""} onChange={(v) => setProj({ by: v })} />
                <Field label="Chk" value={model.project.chk ?? ""} onChange={(v) => setProj({ chk: v })} />
                <Field label="Eng" value={model.project.eng ?? ""} onChange={(v) => setProj({ eng: v })} />
                <Field label="Appr" value={model.project.appr ?? ""} onChange={(v) => setProj({ appr: v })} />
                <Field label="Client" value={model.project.client ?? ""} onChange={(v) => setProj({ client: v })} />
                <Field label="Designer" value={model.project.designer ?? ""} onChange={(v) => setProj({ designer: v })} />
              </>
            );
          })()}

          {rows.length > 0 && (
            <>
              <h3 className="mt">Rows ({rows.length})</h3>
              <Row label="Resize mode">
                <select value={rowMode} onChange={(e) => setRowMode(e.target.value as RowResizeMode)}>
                  <option value="push">Push below</option>
                  <option value="borrow">Borrow from next</option>
                </select>
              </Row>
              <p className="muted small">
                Type a height and press Enter. {rowMode === "push"
                  ? "Push below: the duct below moves and everything beneath shifts (plate unchanged; bottom content may go off-plate)."
                  : "Borrow from next: the next row shrinks/grows by the same amount, keeping the total height fixed."}
              </p>
              {rows.map((r, i) => (
                <div key={i} className="prow">
                  <span className="plabel">Row {i + 1} (mm)</span>
                  <span className="pval">
                    <NumberInput step={5} value={r.height} aria-label={`Row ${i + 1} (mm)`} title="Press Enter to use the new height"
                      onCommit={(v) => onRowHeight(i, v)} />
                    <button type="button" title="Auto-pack this row from the left duct" onClick={() => set(packRow(model, library, i).model)}>Pack</button>
                    <button type="button" title="Centre this row's devices vertically" onClick={() => set(centerRowDevices(model, library, i))}>↕</button>
                  </span>
                </div>
              ))}
            </>
          )}
        </>
      )}

      <h3 className="mt" id="validation">Validation</h3>
      {issues.length === 0 ? <p className="ok">No issues found.</p> : (
        <ul className="issues">
          {issues.map((i, n) => {
            const place = i.ref === "plate" ? null : places.get(i.ref ?? "");
            const text = <><code>{i.code}</code> {i.message}</>;
            return (
              <li key={n} className={i.level}>
                {place === undefined ? text : <button type="button" title="Show it" onClick={() => show(place)}>{text}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

/** The part can't be drawn: say why, and offer another one for all places that use it. */
function BadPart({ model, library, libKey, set }: Pick<Props, "model" | "library" | "set"> & { libKey: string }) {
  const item = library[libKey];
  if (drawable(item)) return null;
  const n = placesOf(model, libKey).length;
  return (
    <>
      <p className="mistake">
        This part {item ? `is ${item.width_mm} × ${item.height_mm} mm` : "is missing from the library"}, so there is a red box
        in its place. Use another part instead, or delete it.
        {n > 1 && ` All ${n} places that use it get the other part.`}
      </p>
      <Row label="Use instead">
        <PartSelect library={library} value="" none="— choose a part —" label="Use instead" onChange={(k) => k && set(replacePart(model, libKey, k))} />
      </Row>
    </>
  );
}

/** What belongs to the part itself, not to this one place. `key` must be the part: a field that is still
 *  being typed in belongs to the part it was opened for. */
function PartFieldset({ item, bom, shared, isAdmin, onChange }:
  { item: LibItem; bom: boolean; shared: boolean; isAdmin: boolean; onChange: (f: PartFields) => void }) {
  return (
    <fieldset className="part-fields" disabled={shared && !isAdmin}>
      <Row label="Rail offset (mm)">
        <NumberInput step={0.5} value={item.rail_offset_mm ?? item.height_mm / 2} aria-label="Rail offset (mm)" onCommit={(v) => onChange({ rail_offset_mm: v })} />
      </Row>
      {bom && (
        <>
          <p className="bom-fields-head">BOM details <span>(shown in the Bill of Materials)</span></p>
          <Row label="Manufacturer"><TextInput value={item.manufacturer ?? ""} onCommit={(v) => onChange({ manufacturer: v })} /></Row>
          <Row label="Model"><TextInput value={item.model ?? ""} onCommit={(v) => onChange({ model: v })} /></Row>
          <Row label="Description"><TextInput value={item.description ?? ""} onCommit={(v) => onChange({ description: v })} /></Row>
        </>
      )}
      {shared && <p className="rail-note">{isAdmin
        ? "Shared part: a change here is for everyone, at once. Undo doesn't take it back."
        : "Shared part: only an admin can change these fields."}</p>}
    </fieldset>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="prow"><span className="plabel">{label}</span><span className="pval">{children}</span></div>;
}
function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <Row label={label}><input type="text" value={value} onChange={(e) => onChange(e.target.value)} /></Row>;
}
function Num({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (v: number) => void }) {
  return <Row label={label}><input type="number" step={step} value={value} onChange={(e) => { const n = parseFloat(e.target.value); if (!Number.isNaN(n)) onChange(n); }} /></Row>;
}
