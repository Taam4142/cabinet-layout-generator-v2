/**
 * The check before a cabinet goes into the list: what the app found in the drawing, to correct by hand, and the names and
 * sizes beside it. Nothing is saved before a person has seen it. The same window edits a cabinet of the list.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  entryOf, listSize, missing, namesake, panelBox, panelMm, type CabinetForm,
} from "../model/cabinetEntry";
import { findInside } from "../model/cabinetDepth";
import { drawnCabinet, findCabinet, type CabinetDrawing, type FoundSize, type Marks } from "../model/cabinetFinder";
import { readLine } from "../model/cabinetLines";
import { mark, toMark, turnSides, without, type Tool } from "../model/cabinetMarks";
import type { Box, Point } from "../model/geometry";
import type { Cabinet, Rect } from "../model/types";
import { addCabinet } from "../store/cabinetStore";
import CabinetPicture from "./CabinetPicture";
import Modal from "./Modal";
import NumberInput from "./NumberInput";
import { useHistory } from "./useHistory";

/** What a person has done in this window. */
export interface Work { marks: Marks; form: CabinetForm }

interface Props {
  title: string;
  /** what happened just before, for example "EX-06 is saved." */
  note?: string;
  drawing: CabinetDrawing;
  start: Work;
  /** starts with "Mark by hand" */
  marking?: boolean;
  list: readonly Cabinet[];
  /** the cabinet of the list that is edited here; null = a new one */
  old: Cabinet | null;
  userId: string;
  onSaved: (saved: Cabinet, replaced: Cabinet | null) => void;
  /** the list isn't what it was */
  onListOld: () => void;
  onSkip?: () => void;
  onBack: (work: Work) => void;
}

const TOOLS: Record<Tool, { name: string; how: string }> = {
  front: { name: "Front", how: "Draw a box round the front view." },
  inner: { name: "Plate", how: "Draw a box round the plate view: the doors are open, the panel is in sight." },
  door2: { name: "Inner", how: "Draw a box round the inner view: the second door, behind the front door. Most cabinets have none." },
  side: { name: "Side", how: "Draw a box round the side view." },
  left: { name: "Left side", how: "Draw a box round the left side." },
  right: { name: "Right side", how: "Draw a box round the right side." },
  edges: { name: "Blue frame", how: "Click the line where the cabinet ends. A roof or a handle that sticks out stays outside of the blue frame." },
  panel: { name: "Panel", how: "Click into the panel, or draw a box along its edges." },
  nuts: { name: "Nuts", how: "Click a nut to add it or to take it off." },
  lines: { name: "Lines", how: "Click a line to leave it out or to take it back in. Or draw a box round some of them." },
};
const VIEW_TOOLS: Tool[] = ["front", "inner", "door2", "side", "left", "right"];
const GO_ON: Tool[] = ["edges", "nuts", "lines"]; // usually more than one click

/** As it stands in a field. */
const mm = (v: number | null | undefined) => (v == null ? null : +v.toFixed(1));

export default function CheckCabinetModal({ title, note, drawing, start, marking: startMarking, list, old, userId, onSaved, onListOld, onSkip, onBack }: Props) {
  const lines = useMemo(() => drawing.lines.map(readLine), [drawing]);
  const { present: marks, commit, undo, redo, canUndo, canRedo } = useHistory(() => start.marks);
  const found = useMemo(() => findCabinet(drawing, marks), [drawing, marks]);
  const scene = useMemo(() => ({ drawing, lines, marks, found }), [drawing, lines, marks, found]);
  const [form, setForm] = useState(start.form);
  const change = (some: Partial<CabinetForm>) => setForm((f) => ({ ...f, ...some }));

  /* marking by hand */
  const [marking, setMarking] = useState(startMarking ?? false);
  const [chosen, setChosen] = useState<Tool | null>(null);
  const [says, setSays] = useState(""); // why the last click meant nothing
  const tool = marking ? chosen ?? toMark(scene) : null;
  const choose = (t: Tool | null) => { setChosen(t); setSays(""); };
  function use(where: Point | Box, reach: number) {
    const next = tool && mark(tool, where, scene, reach);
    if (!next) return;
    if (typeof next === "string") { setSays(next); return; }
    commit(() => next);
    choose(GO_ON.includes(tool) ? tool : null); // null: on to the next thing that is missing
  }
  const none = () => { if (tool) commit((m) => without(tool as "side", { marks: m, found })); choose(null); };
  const step = (go: () => void) => { go(); setSays(""); };

  /* the numbers */
  const real = (k: keyof FoundSize) => mm(found.size?.[k] && found.mm ? found.size[k] * found.mm : null);
  const setReal = (k: keyof FoundSize) => (v: number, again: boolean) => { if (v > 0) commit((m) => ({ ...m, real: { ...m.real, [k]: v } }), again); };
  const listed = listSize(found, form);
  const [panelTyped, setPanelTyped] = useState<Partial<Rect>>({}); // as long as one of the four numbers is missing
  const panel = { ...panelTyped, ...panelMm(found) };
  const setPanel = (k: keyof Rect) => (v: number, again: boolean) => {
    if (v < 0 || (v === 0 && (k === "width_mm" || k === "height_mm"))) return;
    const all = { ...panel, [k]: v }, box = panelBox(found, all);
    setPanelTyped(box ? {} : all);
    if (box) commit((m) => ({ ...m, panel: box }), again);
  };

  const plateAt = useMemo(() => { const drawn = drawnCabinet(found); return drawn && findInside(drawn.geometry, drawn.pictures).plate; }, [found]);

  /* saving */
  const [busy, setBusy] = useState(false);
  // This window opens by itself where the last one was: a double click there must not save one that nobody has looked at.
  const [justOpen, setJustOpen] = useState(true);
  useEffect(() => { const t = setTimeout(() => setJustOpen(false), 700); return () => clearTimeout(t); }, []);
  const [problem, setProblem] = useState("");
  const other = namesake(list.filter((c) => c.id !== old?.id), form);
  const touched = marks !== start.marks || JSON.stringify(form) !== JSON.stringify(start.form);
  const blocked = missing(found, marks, form)
    ?? (old && other ? `"${other.model}" is in the list already. Type another name.` : old && !touched ? "Nothing is changed yet." : null);
  const last = useRef({ text: "", id: "" }); // the same cabinet again, because no answer came: it keeps its id
  async function save() {
    const entry = entryOf(found, marks, form);
    if (!entry || blocked || busy || justOpen) return;
    const text = JSON.stringify(entry.cabinet), replaces = old ?? other ?? null;
    if (last.current.text !== text) last.current = { text, id: crypto.randomUUID() };
    const cabinet = { id: last.current.id, ...entry.cabinet };
    setBusy(true);
    setProblem("");
    const wrong = await addCabinet(cabinet, entry.pictures, userId, replaces);
    setBusy(false);
    if (!wrong) { onSaved(cabinet, replaces); return; }
    setProblem(`Not saved. ${wrong}`);
    onListOld();
  }

  function back() {
    if (old && touched && !window.confirm("Leave without saving the changes?")) return;
    onBack({ marks, form });
  }
  /** Escape goes back one step only. */
  const close = () => { if (busy) return; if (chosen) choose(null); else if (marking) setMarking(false); else back(); };
  const keys = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || (e.target as Element).matches("input, select, textarea")) return;
    const key = e.key.toLowerCase(), again = key === "y" || (key === "z" && e.shiftKey);
    if (!again && key !== "z") return;
    e.preventDefault();
    step(again ? redo : undo);
  };

  const has = (v: string) => found.views.some((o) => o.view === v), sides = (["left", "right"] as const).filter(has);
  const tools: Tool[] = ["front", "inner", ...(sides.length ? (["right", "left"] as const) : (["side"] as const)), "door2", "edges", "panel", "nuts", "lines"];
  const text = (label: string, key: "brand" | "series" | "model", example: string) => (
    <label className="prow"><span className="plabel">{label}</span>
      <input type="text" value={form[key]} placeholder={example} onChange={(e) => change({ [key]: e.target.value })} /></label>
  );
  const size = (label: string, key: keyof FoundSize) => (
    <div className="prow sizes"><span className="plabel">{label}</span>
      <NumberInput min={1} step={1} aria-label={`${label} in the drawing (mm)`} className={found.views.length && !real(key) ? "needed" : ""} value={real(key)} onCommit={setReal(key)} />
      <NumberInput min={1} step={10} aria-label={`${label} in the list (mm)`} value={listed[key]} disabled={!listed[key]} onCommit={(v) => { if (v > 0) change({ size: { ...form.size, [key]: v } }); }} />
    </div>
  );
  const pair = (label: string, a: [keyof Rect, string], b: [keyof Rect, string]) => (
    <div className="prow sizes"><span className="plabel">{label}</span>
      {[a, b].map(([key, name]) => (
        <NumberInput key={key} min={0} step={0.5} aria-label={`${name} (mm)`} className={found.mm && panel[key] === undefined ? "needed" : ""} value={mm(panel[key])} onCommit={setPanel(key)} />
      ))}
    </div>
  );
  const tick = (ok: boolean, name: string): ReactNode => <li key={name} className={ok ? "ok" : "bad"}>{ok ? "✓" : "✕"} {name}</li>;
  const drawn = form.drawn.filter((p) => p.qty > 0);

  return (
    <Modal title={title} className="check-modal" onClose={close} problem={problem}
      actions={<>
        <p className="check-next" role="status">{blocked ?? (old ? "Projects that already use this cabinet keep the old drawing." : other ? `"${other.model}" is in the list already. This one takes its place; projects that use the old one keep it.` : "")}</p>
        {onSkip && <button type="button" className="ghost" title="Leave this one for later and go on with the next" disabled={busy || justOpen} onClick={onSkip}>Skip</button>}
        <button type="button" className="ghost" disabled={busy} onClick={back}>Back</button>
        <button type="button" disabled={!!blocked || busy || justOpen} onClick={() => void save()}>
          {busy ? "Saving…" : old ? "Save changes" : other ? `Replace ${other.model}` : "Save cabinet"}
        </button>
      </>}>
      <div className="check" onKeyDown={keys}>
        <div className="check-drawing">
          <p className={`check-how${says ? " says" : tool ? " now" : ""}`} role="status">
            {says || (tool ? TOOLS[tool].how : marking ? "Choose below what you want to change."
              : <>{note && <span className="ok">✓ {note} </span>}White goes into the app, grey is left out. Blue is the cabinet itself, yellow the panel.</>)}
            {tool && VIEW_TOOLS.includes(tool) && <button type="button" className="link" onClick={none}>There is none in this file</button>}
          </p>
          <CabinetPicture scene={scene} tool={tool} onUse={use} />
          {drawing.unread > 0 && (
            <p className="warn-units">⚠ {drawing.unread} thing{drawing.unread > 1 ? "s" : ""} in this file can't be shown. Look if something is missing in the picture.</p>
          )}
          {marking ? (
            <div className="check-tools" role="toolbar" aria-label="Mark by hand">
              {tools.map((t) => <button key={t} type="button" aria-pressed={t === tool} onClick={() => choose(t === chosen ? null : t)}>{TOOLS[t].name}</button>)}
              <span className="right" />
              <button type="button" disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => step(undo)}>↶</button>
              <button type="button" disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={() => step(redo)}>↷</button>
              <button type="button" className="done" onClick={() => { setMarking(false); choose(null); }}>Done</button>
            </div>
          ) : (
            <div className="check-found">
              <ul>
                {tick(has("front"), "Front view")}{tick(has("inner"), "Plate view")}
                {sides.length ? sides.map((s) => tick(true, TOOLS[s].name)) : tick(false, "Side view")}
                {has("door2") && tick(true, "Inner view")}
                {tick(!!found.panel, "Panel")}{found.panel && <li className={found.panel.nuts.length ? "ok" : ""}>{found.panel.nuts.length ? `✓ ${found.panel.nuts.length}` : "– No"} nuts</li>}
              </ul>
              <button type="button" onClick={() => setMarking(true)}>Mark by hand…</button>
            </div>
          )}
        </div>

        <div className="check-form">
          {text("Brand", "brand", "e.g. ACME")}{text("Series", "series", "e.g. EX")}{text("Model", "model", "e.g. EX-06")}
          <label className="prow"><span className="plabel">Type</span>
            <select value={form.type} onChange={(e) => change({ type: e.target.value as Cabinet["type"] })}>
              <option value="" disabled>Choose…</option>
              <option value="floor">Floor</option><option value="wall">Wall</option><option value="pole">Pole</option>
            </select>
          </label>
          {!old && start.form.type && start.form.type === form.type && <p className="rail-note">The type is the same as for the last {form.series || "one"}.</p>}

          <h4>Cabinet (mm) <span>Drawing</span><span>List</span></h4>
          {size("Width", "w")}{size("Height, with roof", "h")}{size("Depth", "d")}
          <p className="rail-note">The drawing keeps the exact size. The list shows a round one.</p>
          <div className="prow"><span className="plabel">Steel, how thick</span>
            <NumberInput min={0} step={0.1} aria-label="Steel, how thick (mm)" placeholder="not known" value={form.steel ?? null} onCommit={(v) => change({ steel: v > 0 ? v : undefined })} /></div>
          <p className="rail-note">{form.steel ? "Compare it with the maker's catalog: a title block can be wrong. Spec lines can use it." : "For the spec lines on the sheet. The maker often writes it into the title block, for example 1.4 mm.t"}</p>

          <h4>Panel (mm)</h4>
          {pair("Width, height", ["width_mm", "Panel width"], ["height_mm", "Panel height"])}
          {pair("From left, from top", ["x_mm", "Panel from the left"], ["y_mm", "Panel from the top"])}

          <div className="prow"><span className="plabel">Behind the front</span>
            <NumberInput min={0} step={0.5} aria-label="Plate behind the front (mm)" placeholder="not known" value={form.plateAt ?? mm(plateAt)} onCommit={(v) => change({ plateAt: v > 0 && v !== mm(plateAt) ? v : undefined })} /></div>
          <p className="rail-note">{form.plateAt ? "You typed how far the plate is behind the front of the cabinet." : plateAt ? "The plate is so far behind the front: the app found it in the side view." : "The side view doesn't show the plate. Type how far it is behind the front of the cabinet, if you know it: for the depth check."}</p>

          {sides.length === 1 && (
            <label className="prow"><span className="plabel">Side view shows</span>
              <select value={sides[0]} onChange={() => commit(turnSides)}><option value="right">Right side</option><option value="left">Left side</option></select>
            </label>
          )}
          {sides.length > 1 && (
            <div className="prow"><span className="plabel">Side views</span>
              <button type="button" className="swap" title="The left one is the right one, and the other way round" onClick={() => commit(turnSides)}>⇄ Swap left and right</button>
            </div>
          )}

          <details>
            <summary>In the drawing already: {drawn.map((p) => `${p.qty} ${p.description}`).join(", ") || "no parts"}</summary>
            <p className="rail-note">Parts that the maker has drawn. The list of materials will count them, and they are not drawn a second time.</p>
            {form.drawn.map((p, i) => {
              const put = (some: Partial<typeof p>) => change({ drawn: form.drawn.map((o, j) => (j === i ? { ...o, ...some } : o)) });
              return (
                <div key={i} className="prow">
                  <input type="text" className="part" aria-label="Part" value={p.description} placeholder="Name of the part" onChange={(e) => put({ description: e.target.value })} />
                  <NumberInput min={0} aria-label={`How many: ${p.description}`} value={p.qty} onCommit={(v) => put({ qty: Math.max(0, Math.floor(v)) })} />
                </div>
              );
            })}
            <button type="button" className="swap" onClick={() => change({ drawn: [...form.drawn, { description: "", qty: 1 }] })}>+ Another part</button>
          </details>
        </div>
      </div>
    </Modal>
  );
}
