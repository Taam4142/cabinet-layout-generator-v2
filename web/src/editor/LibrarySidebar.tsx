/**
 * The left palette: DXF upload (button + drag-drop), the category bands, the
 * Objects block (ducts / custom part) and the Add-a-set form. Extracted verbatim
 * from App.tsx (ROADMAP #8). The add-set form's own field state lives here; the
 * library itself and the upload lifecycle stay in App. In the tab "Cabinet" the
 * upload stays, and under it come the parts for the doors (DoorLibrary.tsx).
 */
import { useRef, useState, type ReactNode } from "react";
import { BANDS, byName } from "../model/library";
import { sizeUnconfirmed } from "../model/confirm";
import type { Library } from "../model/types";
import type { SharedParts } from "../store/sharedParts";
import NoAnswer from "../lib/NoAnswer";
import NumberInput from "./NumberInput";
import PartSelect from "./PartSelect";
import { onlyDxf, type Upload } from "./partFiles";
import { useFileDrop } from "./useFileDrop";

export interface SetSpec {
  libKey: string;
  count: number;
  tagStart: string;
  capStart: string; // "" = no cap
  capEnd: string;
}

interface Props {
  library: Library;
  /** are the shared parts here? */
  sharedState: SharedParts["state"];
  onRetryShared: () => Promise<unknown>;
  upload: Upload;
  /** the DXF service */
  svc: "checking" | "online" | "offline";
  /** the drawings to send, and what was refused already */
  onUpload: (files: File[], problems: string[]) => void;
  onCloseProblems: () => void;
  onAddPart: (libKey: string) => void;
  onEditPart: (libKey: string) => void;
  onDeletePart: (libKey: string) => void;
  onAddDuct: (orientation: "horizontal" | "vertical") => void;
  onAddRail: (upright: boolean) => void;
  onAddCustomPart: () => void;
  onAddSet: (spec: SetSpec) => void;
  /** Another tab is open: what people can add there. null = the panel is open. */
  other: { title: string; upload: string | null; parts: ReactNode } | null;
}

export default function LibrarySidebar({
  library, sharedState, onRetryShared, upload, svc,
  onUpload, onCloseProblems,
  onAddPart, onEditPart, onDeletePart, onAddDuct, onAddRail, onAddCustomPart, onAddSet, other,
}: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Add-Set form state
  const [setLibKey, setSetLibKey] = useState(""); // "" = not chosen yet
  const [setCount, setSetCount] = useState(12);
  const [setTagStart, setSetTagStart] = useState("B101");
  const [setCapStart, setSetCapStart] = useState(""); // "" = no cap
  const [setCapEnd, setSetCapEnd] = useState("");
  // what was chosen may have left the library since (another layout, a deleted part)
  const known = (key: string) => (library[key] ? key : "");
  const spec: SetSpec = {
    libKey: known(setLibKey), count: setCount, tagStart: setTagStart, capStart: known(setCapStart), capEnd: known(setCapEnd),
  };

  const { now, of, rest } = upload;
  const take = (files: File[]) => {
    if (!files.length) return;
    const { dxf, problems } = onlyDxf(files);
    onUpload(dxf, problems);
  };
  const dragOver = useFileDrop({ take, busy: () => !now && !!document.querySelector("dialog[open]") }); // another window is open

  const uploading = (label: string) => (
    <>
      <input ref={fileRef} type="file" accept=".dxf" multiple style={{ display: "none" }}
        onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <button type="button" className={`upload-btn${dragOver ? " dragover" : ""}`} disabled={!!now}
        onClick={() => fileRef.current?.click()}>
        {now ? `${svc === "online" ? "Uploading" : "Waking the DXF service, up to a minute"}…${of > 1 ? ` ${of - rest.length} of ${of}` : ""}`
          : dragOver ? "⬇ Drop the files anywhere" : label}
      </button>
      {upload.problems.length > 0 && (
        <div className="upload-err" role="alert">
          {upload.problems.map((p, i) => <p key={i}>✗ {p}</p>)}
          <button type="button" onClick={onCloseProblems}>Close</button>
        </div>
      )}
      {svc === "offline" && !upload.problems.length && (
        <p className="upload-hint">⚠ The DXF service doesn't answer, so you can't upload or export DXF now. PDF, PNG and SVG work.</p>
      )}
    </>
  );
  if (other) return ( // what is typed for a set stays, and a file can still be dropped
    <aside className="library">
      <h3>{other.title}</h3>
      {other.upload && uploading(other.upload)}
      {other.parts}
    </aside>
  );
  return (
    <aside className="library">
      <h3>Library</h3>
      {uploading("⬆ Upload equipment DXF (or drop files here)")}

      {sharedState === "loading" && <p className="muted small">Loading the shared parts…</p>}
      {sharedState === "failed" && <NoAnswer onRetry={onRetryShared}>The shared parts didn't load.</NoAnswer>}

      {BANDS.map((band) => {
        const items = Object.values(library).filter((it) => it.band === band.band).sort(byName);
        return (
          <div key={band.band} className="band">
            <div className="band-name">{band.band}. {band.name}</div>
            {items.map((it) => (
              <div key={it.lib_key} className="lib-row">
                <button type="button" className="lib-item" title={`${it.name || "(unnamed)"} · ${it.width_mm}×${it.height_mm} mm — click or drag to add`}
                  draggable onDragStart={(e) => e.dataTransfer.setData("text/lib-key", it.lib_key)}
                  onClick={() => onAddPart(it.lib_key)}>
                  {it.name || "(unnamed)"}{sizeUnconfirmed(it) ? " *" : ""}
                </button>
                <button type="button" className="lib-mini" title="Edit part (name, category, BOM details)" aria-label={`Edit ${it.name || "(unnamed)"}`} onClick={() => onEditPart(it.lib_key)}>✎</button>
                <button type="button" className="lib-mini" title="Delete from library" aria-label={`Delete ${it.name || "(unnamed)"} from the library`} onClick={() => onDeletePart(it.lib_key)}>✕</button>
              </div>
            ))}
            {items.length === 0 && sharedState === "ready" && <p className="band-empty">— empty —</p>}
          </div>
        );
      })}
      <div className="addset">
        <div className="band-name">Objects</div>
        <button type="button" className="lib-item" onClick={() => onAddDuct("horizontal")}>+ Wire duct (row)</button>
        <button type="button" className="lib-item" onClick={() => onAddDuct("vertical")}>+ Wire duct (vertical)</button>
        <button type="button" className="lib-item" title="Under the selected part, or in the next row that has none. The first part of a row brings its rail by itself" onClick={() => onAddRail(false)}>+ DIN rail (row)</button>
        <button type="button" className="lib-item" title="An upright rail. Turn parts by 90° and drag them onto it" onClick={() => onAddRail(true)}>+ DIN rail (vertical)</button>
        <button type="button" className="lib-item" title="A blank device you size and name yourself (for parts without a CAD file)" onClick={onAddCustomPart}>+ Custom part</button>
      </div>

      <div className="addset">
        <div className="band-name">Add a set</div>
        <PartSelect library={library} value={spec.libKey} none="— choose a part —" label="Part of the set" onChange={setSetLibKey} />
        <div className="addset-row">
          <label>× <NumberInput min={1} aria-label="Parts in the set" value={setCount} onCommit={(v) => setSetCount(Math.max(1, Math.floor(v)))} /></label>
          <label>tag <input type="text" value={setTagStart} onChange={(e) => setSetTagStart(e.target.value)} placeholder="B101" /></label>
        </div>
        {/* optional caps flanking the run (e.g. an end cover on a terminal strip) */}
        <label className="addset-cap">start
          <PartSelect library={library} value={spec.capStart} none="— none —" label="Start cap" onChange={setSetCapStart} />
        </label>
        <label className="addset-cap">end
          <PartSelect library={library} value={spec.capEnd} none="— none —" label="End cap" onChange={setSetCapEnd} />
        </label>
        <button type="button" className="lib-item" disabled={!spec.libKey} title={spec.libKey ? undefined : "Choose a part first"}
          onClick={() => onAddSet(spec)}>
          Add set ×{setCount}
        </button>
      </div>

      <p className="muted small">* size is an unconfirmed estimate (replace via datasheet/DXF upload).</p>
    </aside>
  );
}
