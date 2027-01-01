/**
 * DXF drawings of cabinets on their way into the list, one cabinet in each file. They are read one after the other (the
 * free server has little memory), and each one is checked by a person before it is saved.
 */
import { useEffect, useRef, useState } from "react";
import { formFor, panelMm, viewsFound } from "../model/cabinetEntry";
import { findCabinet, type CabinetDrawing, type Marks } from "../model/cabinetFinder";
import { toMark } from "../model/cabinetMarks";
import type { Cabinet } from "../model/types";
import { why } from "../lib/why";
import { readCabinet, Refused } from "../service/dxfClient";
import CheckCabinetModal, { type Work } from "./CheckCabinetModal";
import Modal from "./Modal";
import { notDxf } from "./partFiles";
import { useFileDrop } from "./useFileDrop";

interface Row {
  id: number;
  file: File;
  /** refused: this file can't be used. failed: no answer, it can be tried again. */
  state: "waiting" | "reading" | "read" | "refused" | "failed" | "saved";
  problem?: string;
  drawing?: CabinetDrawing;
  /** what was done in the check window, for the next time that it opens */
  work?: Work;
  looks?: Looks;
}

/** What the table says about a drawing. It takes a moment to find that out, so only when something is new. */
interface Looks { views: { ok: boolean; text: string }; panel: string; byHand: boolean }
function look(drawing: CabinetDrawing, marks: Marks): Looks {
  const found = findCabinet(drawing, marks), { width_mm: w, height_mm: h } = panelMm(found);
  return {
    views: viewsFound(found, marks), byHand: toMark({ marks, found }) !== null,
    panel: w && h ? `${+w.toFixed(1)} × ${+h.toFixed(1)}` : found.panel ? "size not known" : "not found",
  };
}

interface Props {
  list: readonly Cabinet[];
  userId: string;
  /** the DXF service */
  svc: "checking" | "online" | "offline";
  onSaved: (saved: Cabinet, replaced: Cabinet | null) => void;
  onListOld: () => void;
  onClose: () => void;
}

export default function AddCabinetsModal({ list, userId, svc, onSaved, onListOld, onClose }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [checking, setChecking] = useState<{ id: number; note?: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const put = (id: number, some: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...some } : r)));

  /* one file after the other */
  const queue = useRef(Promise.resolve()), closed = useRef(false), count = useRef(0);
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);
  async function read({ id, file }: Row) {
    if (closed.current) return;
    put(id, { state: "reading" });
    try {
      const drawing = await readCabinet(file);
      put(id, { state: "read", drawing, looks: look(drawing, {}) });
    } catch (e) {
      put(id, { state: e instanceof Refused ? "refused" : "failed", problem: why(e) });
    }
  }
  const send = (some: Row[]) => { for (const r of some) queue.current = queue.current.then(() => read(r)); };

  function add(files: File[]) {
    const inOrder = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    const more = inOrder.map((file): Row => {
      const problem = notDxf(file.name);
      return { id: ++count.current, file, ...(problem ? { state: "refused", problem } : { state: "waiting" }) };
    });
    // the same file again, after it was corrected: it takes the place of the one that couldn't be read
    const names = new Set(files.map((f) => f.name));
    setRows((all) => [...all.filter((r) => !(names.has(r.file.name) && (r.state === "refused" || r.state === "failed"))), ...more]);
    send(more.filter((r) => r.state === "waiting"));
  }
  function again() {
    const some = rows.filter((r) => r.state === "failed");
    setRows((all) => all.map((r) => (r.state === "failed" ? { ...r, state: "waiting", problem: undefined } : r)));
    send(some);
  }
  const over = useFileDrop({ take: add, inFront: true });

  /* what is open would be lost */
  const open = rows.filter((r) => r.state === "read" || r.state === "waiting" || r.state === "reading");
  const isOpen = open.length > 0;
  useEffect(() => {
    if (!isOpen) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isOpen]);
  function close() {
    if (isOpen && !window.confirm(`${open.length === 1 ? "One cabinet is" : `${open.length} cabinets are`} not in the list yet. Close anyway?`)) return;
    onClose();
  }

  const row = rows.find((r) => r.id === checking?.id), at = row ? rows.indexOf(row) : -1;
  const usable = rows.filter((r) => r.state !== "refused" && r.state !== "failed");
  /** The next one that waits for its check, also from the start again. */
  const next = [...rows.slice(at + 1), ...rows.slice(0, Math.max(0, at))].find((r) => r.state === "read");
  const goOn = (note?: string) => setChecking(next ? { id: next.id, note } : null);

  const views = ({ state, problem, looks }: Row) => {
    if (problem) return <span className="bad">✕ {problem}</span>;
    if (looks) return <span className={looks.views.ok ? "ok" : "bad"}>{looks.views.ok ? "✓" : "✕"} {looks.views.text}</span>;
    return <span className="muted">{state === "waiting" ? "Waiting…" : svc === "online" ? "Reading…" : "Waking the DXF service, up to a minute…"}</span>;
  };

  return (
    <>
      <Modal title="Add cabinets" className="add-cabinets" onClose={close}
        actions={<button type="button" className="ghost" onClick={close}>Close</button>}>
        <p className="modal-note">The app looks for the front, the plate and the side view in each drawing. You check the result before it is saved.</p>
        <div className={`drop-box${over ? " over" : ""}`}>
          <span>Drop DXF files here, one cabinet in each file, or</span>
          <button type="button" data-focus onClick={() => pick.current?.click()}>Choose files…</button>
          <input ref={pick} type="file" accept=".dxf" multiple hidden onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </div>
        {rows.length > 0 && (
          <table className="cab-files">
            <thead><tr><th>File</th><th>Views</th><th>Panel (mm)</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="name">{r.file.name}</td><td>{views(r)}</td><td>{r.looks?.panel}</td>
                  <td className="do">
                    {r.state === "saved" ? <span className="ok">✓ Saved</span>
                      : r.looks ? <button type="button" className={r.looks.byHand ? "" : "main"} onClick={() => setChecking({ id: r.id })}>{r.looks.byHand ? "Mark by hand" : "Check and save"}</button>
                        : r.state === "refused" ? <button type="button" onClick={() => setRows((all) => all.filter((o) => o.id !== r.id))}>Remove</button>
                          : r.state === "failed" && <button type="button" onClick={again}>Try again</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
      {row?.drawing && (
        <CheckCabinetModal key={row.id} drawing={row.drawing} title={`Check the cabinet: ${row.file.name}${usable.length > 1 ? ` (${usable.indexOf(row) + 1} of ${usable.length})` : ""}`}
          note={checking?.note} start={row.work ?? { marks: {}, form: formFor(row.file.name, list, row.drawing.texts) }} marking={row.looks?.byHand}
          list={list} old={null} userId={userId} onListOld={onListOld}
          onSaved={(saved, replaced) => { put(row.id, { state: "saved", work: undefined, drawing: undefined }); onSaved(saved, replaced); goOn(`${saved.model} is saved.`); }}
          onSkip={next && (() => goOn())} onBack={(work) => { put(row.id, { work, looks: look(row.drawing!, work.marks) }); setChecking(null); }} />
      )}
    </>
  );
}
