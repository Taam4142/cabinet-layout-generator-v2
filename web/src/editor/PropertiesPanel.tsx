/**
 * The right panel: per-entity editors (element / duct / set / label), the plate +
 * title-block fields, row heights and the validation list. Extracted verbatim from
 * App.tsx (ROADMAP #8). Selection-derived values, rows and validation are computed
 * here; the model, library and selection state live in App.
 */
import { Fragment, useMemo, useRef, useState } from "react";
import type { Library, LibItem, RectLibItem, LayoutModel, Element, Duct, Group } from "../model/types";
import { refusal, type NumberRule } from "../model/numberRule";
import { STOPPER_BANDS } from "../model/library";
import { sizeUnconfirmed, withCustomSize, withSizeConfirmed } from "../model/confirm";
import { optionsText } from "../model/cabinetOptions";
import { withCabinet } from "../model/cabinetPanel";
import type { Issue } from "../model/validate";
import { marks } from "../model/marks";
import { allPlaces, placesOf, type Place } from "../model/places";
import { drawable } from "../model/resolve";
import { groupLayout } from "../model/sets";
import { detectRows, centerRowDevices, packRow, type RowResizeMode } from "../model/rows";
import { gapBefore, setGapBefore } from "../model/gap";
import {
  updateElement, updateDuct, updateGroup, updateLabel, moveEntity,
  setRotation, fitDuctWidth, explodeGroup, addLabel, addLabelPlate, replacePart,
} from "../model/edit";
import { selectRow } from "../model/marquee";
import type { Selection } from "./FabricStage";
import type { PartFields } from "../store/libraryStore";
import NumberInput from "./NumberInput";
import TextInput from "./TextInput";
import PartSelect from "./PartSelect";

export interface InsertTarget { kind: "element" | "group"; id: string; name: string }

/** Edit the drawing: one Undo step, or with `again` a part of the step before (a held arrow key). */
export type SetModel = (next: LayoutModel | ((m: LayoutModel) => LayoutModel), again?: boolean) => void;

interface Props {
  model: LayoutModel;
  library: Library;
  /** what `validate` found, mistakes first */
  issues: Issue[];
  set: SetModel;
  /** Edit a library part in this layout. */
  editPart: (libKey: string, f: (i: LibItem) => LibItem, again?: boolean) => void;
  /** `set`, together with a new part made for this layout: one Undo step. */
  setWithPart: (m: LayoutModel, item: LibItem) => void;
  selections: Selection[];
  setSelections: (s: Selection[]) => void;
  rowMode: RowResizeMode;
  setRowMode: (m: RowResizeMode) => void;
  onRowHeight: (index: number, height: number, again: boolean) => void;
  onPlateSize: (size: Partial<LayoutModel["plate"]>) => void;
  deleteSelected: () => void;
  sharedKeys: ReadonlySet<string>;
  isAdmin: boolean;
  /** Change a library part: here, or for everyone when it is shared. */
  savePart: (libKey: string, fields: PartFields) => void;
  onInsertFor: (t: InsertTarget) => void;
  /** Choose the cabinet, or another one. null = only for admins. */
  onCabinet: (() => void) | null;
  /** What this project chooses for its cabinet. null = only for admins. */
  onOptions: (() => void) | null;
}

export default function PropertiesPanel({
  model, library, issues, set, editPart, setWithPart, selections, setSelections,
  rowMode, setRowMode, onRowHeight, onPlateSize, deleteSelected, sharedKeys, isAdmin, savePart, onInsertFor, onCabinet, onOptions,
}: Props) {
  const places = useMemo(() => new Map(allPlaces(model).map((p) => [p.id, p])), [model]);
  const panel = useRef<HTMLElement>(null);
  const rows = useMemo(() => detectRows(model), [model]);
  const cabinet = model.cabinet?.drawing, options = model.cabinet ? optionsText(model.cabinet) : "";

  // exactly-one selection drives the per-entity editor; >1 shows a multi panel
  const single = selections.length === 1 ? selections[0] : null;
  const multi = selections.length > 1;
  const selEl = single?.kind === "element" ? model.elements.find((e) => e.id === single.id) ?? null : null;
  const selItem = selEl ? library[selEl.lib_key] : undefined;
  const gap = selEl && gapBefore(model, library, selEl.id); // null: it can't be drawn
  const selIsLabel = selItem?.source === "rect" && selItem.label_plate === true;
  const selDuct = single?.kind === "duct" ? model.ducts.find((d) => d.id === single.id) ?? null : null;
  const selGroup = single?.kind === "group" ? model.groups.find((g) => g.id === single.id) ?? null : null;
  const selLabel = single?.kind === "label" ? model.labels.find((l) => l.id === single.id) ?? null : null;
  const selRun = selGroup && groupLayout(selGroup, library); // null: it can't be drawn
  const selRed = !!selGroup && marks(model, library).some((m) => m.id === selGroup.id); // it or a cap of it
  const fitted = selDuct ? fitDuctWidth(model, selDuct.id) : model; // the same model: no room to fit it into

  // Change what is selected. A field may finish when something else is selected already (see useTyped),
  // so these take the drawing as it is then, and the fields of each thing have its id as `key`.
  const patchEl = (id: string, p: Partial<Element>, again?: boolean) => set((m) => updateElement(m, id, p), again);
  const patchDuct = (id: string, p: Partial<Duct>, again?: boolean) => set((m) => updateDuct(m, id, p), again);
  const patchGroup = (id: string, p: Partial<Group>, again?: boolean) => set((m) => updateGroup(m, id, p), again);
  /** With its label plate, like dragging. */
  const moveEl = (id: string, to: { x?: number; y?: number }, again: boolean) => set((m) => {
    const e = m.elements.find((x) => x.id === id);
    return e ? moveEntity(m, "element", id, to.x ?? e.x_mm, to.y ?? e.y_mm) : m;
  }, again);
  const patchProject = (p: Partial<LayoutModel["project"]>) => set((m) => ({ ...m, project: { ...m.project, ...p } }));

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
      {own.map((i) => <p key={i.message} className="mistake">{i.message}.</p>)}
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
        <Fragment key={selEl.id}>
          <h3>Element</h3>
          <BadPart model={model} library={library} libKey={selEl.lib_key} set={set} />
          {(() => {
            const it = library[selEl.lib_key];
            if (!it) return null;
            if (it.source === "rect" && it.custom) {
              const edit = (f: (i: RectLibItem) => RectLibItem, again?: boolean) => editPart(selEl.lib_key, (i) => f(i as RectLibItem), again);
              const open = sizeUnconfirmed(it);
              return (
                <>
                  <Field label="Part No" value={it.name} onChange={(v) => edit((i) => ({ ...i, name: v }))} />
                  <Num label="Width (mm)" above={0} value={it.width_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { width_mm: v }), again)} />
                  <Num label="Height (mm)" above={0} value={it.height_mm} onChange={(v, again) => edit((i) => withCustomSize(i, { height_mm: v }), again)} />
                  <Row label="Size confirmed">
                    <input type="checkbox" aria-label="Size confirmed" checked={!open} onChange={(e) => edit((i) => withSizeConfirmed(i, e.target.checked))} />
                  </Row>
                  {open && <p className="rail-note">Drawn dashed: nobody confirmed {it.width_mm} × {it.height_mm} mm yet. Type both numbers, or tick the box if they are right.</p>}
                </>
              );
            }
            return <Row label="Library"><span className="ro">{it.name}</span></Row>;
          })()}
          <Field label="Tag" value={selEl.tag} onChange={(v) => patchEl(selEl.id, { tag: v })} />
          <Num label="X (mm)" value={selEl.x_mm} onChange={(x, again) => moveEl(selEl.id, { x }, again)} />
          <Num label="Y (mm)" value={selEl.y_mm} onChange={(y, again) => moveEl(selEl.id, { y }, again)} />
          {gap !== null && (
            <Num label="Gap before (mm)" min={0} value={gap} step={0.1} title="Free space on its left. A new number moves this part and everything right of it in this row."
              onChange={(v, again) => set((m) => setGapBefore(m, library, selEl.id, v), again)} />
          )}
          <Num label="Duct clearance (mm)" min={0} value={selEl.clearance_to_duct_mm} step={0.5} onChange={(v, again) => patchEl(selEl.id, { clearance_to_duct_mm: v }, again)} />
          <Row label="Rotation"><span className="ro">{selEl.rot_deg}°</span> <button type="button" aria-label="Turn by 90°" onClick={rotateSelected}>+90°</button></Row>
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
        </Fragment>
      ) : selDuct ? (
        <Fragment key={selDuct.id}>
          <h3>Wire duct</h3>
          <Num label="X (mm)" value={selDuct.x_mm} onChange={(v, again) => patchDuct(selDuct.id, { x_mm: v }, again)} />
          <Num label="Y (mm)" value={selDuct.y_mm} onChange={(v, again) => patchDuct(selDuct.id, { y_mm: v }, again)} />
          <Num label="Length (mm)" above={0} value={selDuct.length_mm} onChange={(v, again) => patchDuct(selDuct.id, { length_mm: v }, again)} />
          <Num label="Width (mm)" above={0} value={selDuct.width_mm} onChange={(v, again) => patchDuct(selDuct.id, { width_mm: v }, again)} />
          <Num label="Label H (mm)" above={0} value={selDuct.label_h_mm} onChange={(v, again) => patchDuct(selDuct.id, { label_h_mm: v }, again)} />
          <div className="panel-actions">
            {selDuct.rot_deg % 180 === 0 && (
              <button type="button" disabled={fitted === model} onClick={() => set(fitted)}
                title={fitted === model ? "There is no room between the side ducts" : "Re-span this duct exactly between the side ducts"}>Fit width</button>
            )}
            <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
          </div>
        </Fragment>
      ) : selGroup ? (
        <Fragment key={selGroup.id}>
          <h3>Set ×{selGroup.count}</h3>
          <BadPart model={model} library={library} libKey={selGroup.lib_key} set={set} />
          {library[selGroup.lib_key] && <Row label="Library"><span className="ro">{library[selGroup.lib_key].name}</span></Row>}
          <Field label="First tag" value={selGroup.tag_start ?? ""} onChange={(v) => patchGroup(selGroup.id, { tag_start: v || null })} />
          <Num label="X (mm)" value={selGroup.x_mm} onChange={(v, again) => patchGroup(selGroup.id, { x_mm: v }, again)} />
          <Num label="Y (mm)" value={selGroup.y_mm} onChange={(v, again) => patchGroup(selGroup.id, { y_mm: v }, again)} />
          <Num label="Count" min={1} whole value={selGroup.count} onChange={(v, again) => patchGroup(selGroup.id, { count: v }, again)} />
          <Num label="Internal gap (mm)" min={0} value={selGroup.internal_gap_mm} step={0.1} onChange={(v, again) => patchGroup(selGroup.id, { internal_gap_mm: v }, again)} />
          <Row label="Rotation"><span className="ro">{selGroup.rot_deg}°</span> <button type="button" aria-label="Turn by 90°" onClick={rotateSelected}>+90°</button></Row>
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
        </Fragment>
      ) : selLabel ? (
        <Fragment key={selLabel.id}>
          <h3>Label</h3>
          <Field label="Text" value={selLabel.text} onChange={(v) => set((m) => updateLabel(m, selLabel.id, { text: v }))} />
          <Row label="Anchored to"><span className="ro">{selLabel.anchor}</span></Row>
          <p className="muted small">Drag the label on the plate to reposition it relative to its part.</p>
          <button type="button" className="danger" onClick={deleteSelected}>Delete</button>
        </Fragment>
      ) : (
        <Fragment key="plate">
          {(cabinet || onCabinet) && (
            <>
              <h3>Cabinet</h3>
              <div className="prow cabinet-row">
                {cabinet ? <span><strong>{cabinet.brand} {cabinet.model}</strong><br />{cabinet.width_mm} × {cabinet.height_mm} × {cabinet.depth_mm} mm</span> : <span className="muted">None yet</span>}
                {onCabinet && (
                  <span className="pval">
                    <button type="button" onClick={onCabinet}>{cabinet ? "Change…" : "Choose…"}</button>
                    {cabinet && <button type="button" title="The panel stays as it is" onClick={() => set((m) => withCabinet(m, null))}>Remove</button>}
                  </span>
                )}
              </div>
              {model.cabinet && (options || onOptions) && (
                <div className="prow cabinet-row">
                  <span className={options ? "" : "muted"}>{options || "No options chosen"}</span>
                  {onOptions && <span className="pval"><button type="button" title="Side of the lock, handle, master key lock, limit switch, lamp" onClick={onOptions}>Options…</button></span>}
                </div>
              )}
            </>
          )}
          <h3 className={cabinet || onCabinet ? "mt" : ""}>Plate</h3>
          <Num label="Width (mm)" above={0} lazy value={model.plate.width_mm} onChange={(v) => onPlateSize({ width_mm: v })} />
          <Num label="Height (mm)" above={0} lazy value={model.plate.height_mm} onChange={(v) => onPlateSize({ height_mm: v })} />
          <p className="muted small">Select something on the drawing to change it here. Press a part in the library to add it, or drag it to its place.</p>

          <h3 className="mt">Title block</h3>
          <p className="muted small">
            Prints on the PDF/PNG sheet and the DXF "A3 SHEET" layout. Blank fields stay blank
            {onCabinet && model.cabinet ? ", but with the cabinet a blank Sheet says 1 OF 2 and 2 OF 2." : "."}
          </p>
          <Field label="Title line 2" value={model.project.title2 ?? ""} onChange={(v) => patchProject({ title2: v })} />
          <Field label="Project no." value={model.project.project_no ?? ""} onChange={(v) => patchProject({ project_no: v })} />
          <Field label="Drawing no." value={model.project.drawing_no ?? ""} onChange={(v) => patchProject({ drawing_no: v })} />
          <Field label="Sheet" value={model.project.sheet_no ?? ""} onChange={(v) => patchProject({ sheet_no: v })} />
          <Field label="Rev" value={model.project.rev} onChange={(v) => patchProject({ rev: v })} />
          <Field label="Rev date" value={model.project.date ?? ""} onChange={(v) => patchProject({ date: v })} />
          <Field label="Rev description" value={model.project.rev_desc ?? ""} onChange={(v) => patchProject({ rev_desc: v })} />
          <Field label="By" value={model.project.by ?? ""} onChange={(v) => patchProject({ by: v })} />
          <Field label="Chk" value={model.project.chk ?? ""} onChange={(v) => patchProject({ chk: v })} />
          <Field label="Eng" value={model.project.eng ?? ""} onChange={(v) => patchProject({ eng: v })} />
          <Field label="Appr" value={model.project.appr ?? ""} onChange={(v) => patchProject({ appr: v })} />
          <Field label="Client" value={model.project.client ?? ""} onChange={(v) => patchProject({ client: v })} />
          <Field label="Designer" value={model.project.designer ?? ""} onChange={(v) => patchProject({ designer: v })} />

          {rows.length > 0 && (
            <>
              <h3 className="mt">Rows ({rows.length})</h3>
              <Row label="Resize mode">
                <select aria-label="Resize mode" value={rowMode} onChange={(e) => setRowMode(e.target.value as RowResizeMode)}>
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
                      onCommit={(v, again) => onRowHeight(i, v, again)} />
                    <button type="button" title="Auto-pack this row from the left duct" aria-label={`Pack row ${i + 1}`} onClick={() => set(packRow(model, library, i).model)}>Pack</button>
                    <button type="button" title="Centre this row's devices vertically" aria-label={`Centre row ${i + 1}`} onClick={() => set(centerRowDevices(model, library, i))}>↕</button>
                  </span>
                </div>
              ))}
            </>
          )}
        </Fragment>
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
        <NumberInput step={0.5} lazy value={item.rail_offset_mm ?? item.height_mm / 2} aria-label="Rail offset (mm)" onCommit={(v) => onChange({ rail_offset_mm: v })} />
      </Row>
      {bom && (
        <>
          <p className="bom-fields-head">BOM details <span>(shown in the Bill of Materials)</span></p>
          <Row label="Manufacturer"><TextInput aria-label="Manufacturer" value={item.manufacturer ?? ""} onCommit={(v) => onChange({ manufacturer: v })} /></Row>
          <Row label="Model"><TextInput aria-label="Model" value={item.model ?? ""} onCommit={(v) => onChange({ model: v })} /></Row>
          <Row label="Description"><TextInput aria-label="Description" value={item.description ?? ""} onCommit={(v) => onChange({ description: v })} /></Row>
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
  return <Row label={label}><TextInput aria-label={label} value={value} onCommit={onChange} /></Row>;
}
function Num({ label, value, step = 1, lazy, title, onChange, ...rule }: NumberRule & {
  label: string; value: number; step?: number; lazy?: boolean; title?: string; onChange: (v: number, again: boolean) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const use = (v: number, again: boolean) => {
    const why = refusal(v, rule);
    setRefused(why && `${why} It stays ${value}.`);
    if (!why) onChange(v, again);
  };
  return (
    <>
      <Row label={label}><NumberInput aria-label={label} title={title} step={step} lazy={lazy} value={value} onInput={() => setRefused(null)} onCommit={use} /></Row>
      {refused && <p className="refused" role="alert">{refused}</p>}
    </>
  );
}
