/**
 * The shell: editor state (model/history, library, selections, view) and the
 * wiring between the extracted pieces — Toolbar, LibrarySidebar, PropertiesPanel,
 * OpenDialog (ROADMAP #8) — plus the modals and the FabricStage canvas. Cloud
 * project state + handlers live in store/useCloudProjects.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newModel } from "./model/factory";
import { newCustomPart } from "./model/confirm";
import { choose, moved } from "./model/cabinetOptions";
import { inCabinet, withCabinet, type PanelSize } from "./model/cabinetPanel";
import { sideRoom } from "./model/cabinetSheet";
import { sideAreas } from "./model/cabinetSides";
import { findInside, insideOf } from "./model/cabinetDepth";
import { depthOf } from "./model/depth";
import { coversOf, settleCovers } from "./model/covers";
import type { Cabinet, Library, LibItem, DxfLibItem, LayoutDoc, LayoutModel } from "./model/types";
import { useAuth } from "./auth/AuthContext";
import { cloudEnabled } from "./lib/supabaseClient";
import { useTabTitle } from "./lib/tabTitle";
import { Plain, why } from "./lib/why";
import { projectLocal, snapshotOf } from "./store/projectStore";
import { useCloudProjects, type Status } from "./store/useCloudProjects";
import { useBackupHealth } from "./store/backupStatus";
import RevisionsModal from "./editor/RevisionsModal";
import { downloadLayout, pickLayoutFile } from "./store/localFile";
import { knownPictures, picturesOf, rememberPictures } from "./store/cabinetStore";
import { useDraft } from "./store/useDraft";
import { useLastOpen } from "./store/useLastOpen";
import { keepTab, tabBefore } from "./store/lastOpen";
import { usePictures } from "./store/usePictures";
import { useSharedParts } from "./store/useSharedParts";
import { addLibraryItem, updateLibraryItem, deleteLibraryItem, layoutsUsing, type PartFields } from "./store/libraryStore";
import { findOverlaps, tightClearances } from "./model/overlap";
import { mistakes, validate } from "./model/validate";
import { listed, placesOf, type Place } from "./model/places";
import { SPEC_LINES } from "./model/specLines";
import { usedKeys } from "./model/resolve";
import { changeRowHeight, detectRows, rowHeightProblem, type RowHeightEdit, type RowResizeMode } from "./model/rows";
import {
  addElement, moveEntity, deleteEntity,
  updateElement, updateDuct, updateGroup, updateRail, addSet, addDuct, updateLabel, ductDimsFromBox,
  type EntityKind,
} from "./model/edit";
import { useHistory } from "./editor/useHistory";
import { finishTyping } from "./editor/finishTyping";
import FabricStage, { type Selection } from "./editor/FabricStage";
import type { StageZoom } from "./editor/CabinetDrawing";
import CabinetStage from "./editor/CabinetStage";
import StageTabs, { type Tab } from "./editor/StageTabs";
import Toolbar from "./editor/Toolbar";
import LibrarySidebar, { type SetSpec } from "./editor/LibrarySidebar";
import PropertiesPanel, { type InsertTarget, type SetModel } from "./editor/PropertiesPanel";
import CabinetPanel from "./editor/CabinetPanel";
import DoorLibrary from "./editor/DoorLibrary";
import { useDoorParts } from "./editor/useDoorParts";
import { usePanel } from "./editor/usePanel";
import NumberInput from "./editor/NumberInput";
import OpenDialog from "./editor/OpenDialog";
import UploadModal, { type PartForm } from "./editor/UploadModal";
import BomModal from "./editor/BomModal";
import EditPartModal, { type PartEdit } from "./editor/EditPartModal";
import InsertModal from "./editor/InsertModal";
import ShareModal from "./editor/ShareModal";
import WelcomeModal from "./editor/WelcomeModal";
import CabinetsModal from "./editor/CabinetsModal";
import ChooseCabinetModal from "./editor/ChooseCabinetModal";
import ExportModal, { type ExportFile } from "./editor/ExportModal";
import NewProjectModal from "./editor/NewProjectModal";
import PlateModal from "./editor/PlateModal";
import { insertBeside } from "./model/insert";
import { addRail, dragRailEnds, railsGoAlong, railsKeepEnds, railsWithParts, sitsOnRail } from "./model/rails";
import { isUpright } from "./model/railShape";
import { toFreeSpot } from "./model/spot";
import { resizePlate, resizePlateWithDucts } from "./model/plate";
import { exportDxf, uploadDxf, ping, Refused, type DxfScale } from "./service/dxfClient";
import { NO_UPLOAD, next, notAdded, queue, stop, type Upload } from "./editor/partFiles";
import { downloadInCabinet, downloadSvg, downloadPng, downloadPdf } from "./export/inBrowser";
import { cabinetDxf } from "./render/cabinetDxf";
import { downloadBundle } from "./export/bundle";
import { clampZoom } from "./editor/zoom";
import type { Show } from "./render/cabinetScreen";
import type { Paper } from "./render/page";
import "./App.css";

/** Somebody types there, or walks through a list with the arrow keys. A tick box doesn't need any key of the drawing. */
const belongsToField = (t: EventTarget | null, arrow: boolean) =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLSelectElement && arrow)
  || (t instanceof HTMLInputElement && t.type !== "checkbox" && (t.type !== "radio" || arrow));

/** A layout opens with its panel. The drawing of the cabinet is there from the first time that somebody opens its tab (`seen`). */
const PANEL_TAB: { tab: Tab; seen: boolean; show: Show } = { tab: "panel", seen: false, show: "all" };

/** Where a part for a door goes in the library, if nobody chooses something else: Accessories. */
const FOR_A_DOOR = { band: 8, manufacturer: "", shared: false };

/** With the label plates that are locked to these parts. */
const withMate = (m: LayoutModel, ids: string[]): string[] => {
  const pairs = new Set(m.elements.filter((e) => e.pair_id && ids.includes(e.id)).map((e) => e.pair_id));
  return [...new Set([...ids, ...m.elements.filter((e) => e.pair_id && pairs.has(e.pair_id)).map((e) => e.id)])];
};

const withoutKey = (lib: Library, key: string): Library => { const c = { ...lib }; delete c[key]; return c; };

export default function App() {
  // the open layout: the drawing + the parts only this layout has. Undo covers both.
  const { present: doc, commit: step, undo: stepBack, redo: stepForward, reset, rewrite, canUndo, canRedo } =
    useHistory<LayoutDoc>(() => ({ model: newModel("Untitled", "tall_floor"), parts: {} }));
  const { model, parts } = doc;
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // every change of the drawing goes through here: a ✓ and a message about the change before are old then
  const changing = useCallback(() => setStatus((s) => (s.kind === "done" || (s.kind === "error" && s.edit) ? { kind: "idle" } : s)), []);
  const commit: typeof step = useCallback((f, again) => { changing(); step(f, again); }, [changing, step]);
  const undo = () => { changing(); stepBack(); };
  const redo = () => { changing(); stepForward(); };
  const auth = useAuth();
  const ready = auth.status === "ready"; // signed in + allow-listed
  const catalog = useSharedParts(auth); // the shared parts (library_items)
  const sharedLib = catalog.lib;
  // a shared part comes from the catalog, also when a file brought a copy: Save doesn't store that copy
  const library = useMemo<Library>(() => ({ ...parts, ...sharedLib }), [sharedLib, parts]);
  const isAdmin = auth.profile?.is_admin === true;
  /** Edit the drawing: one Undo step, or with `again` a part of the step before (a held arrow key). */
  const set = useCallback<SetModel>((next, again) => commit((d) => {
    const m = railsKeepEnds(d.model, typeof next === "function" ? next(d.model) : next, library); // a rail that goes to a duct still does when that duct moves
    return m === d.model ? d : { ...d, model: m };
  }, again), [commit, library]);
  const [selections, setSelections] = useState<Selection[]>([]);
  const [alignEnabled, setAlignEnabled] = useState(true); // rail-snap on drag
  const [pane, setPane] = useState<"parts" | "drawing" | "details">("drawing"); // a small screen shows one of the three
  const [zoom, setZoom] = useState(0.45); // px per mm (fit-to-view overrides on load)
  const [fitNonce, setFitNonce] = useState(0);
  const [stage, setStage] = useState(PANEL_TAB); // which of the two drawings is in front
  const cabinetStage = useRef<StageZoom>(null);
  const [cabinetZoom, setCabinetZoom] = useState(0); // of that one
  const openTab = (tab: Tab) => setStage((s) => ({ ...s, tab, seen: s.seen || tab === "cabinet" }));
  const onCabinet = stage.tab === "cabinet";
  const [tabOnce] = useState(tabBefore); // before the refresh
  useEffect(() => keepTab(stage.tab), [stage.tab]);
  const show = stage.show === "door2" && !model.cabinet?.drawing.geometry.views.door2 ? "all" : stage.show; // another cabinet, without a second door
  const onShow = (to: Show) => setStage((s) => ({ ...s, show: to }));
  // the free field on the sides of the cabinet, and where its doors and its plate are. Only its pictures have that, and they are big: they come when somebody needs them
  const drawing = model.cabinet?.drawing, known = useMemo(() => [...usedKeys(model)].some((k) => library[k]?.depth_mm), [model, library]);
  const [pictures] = usePictures(drawing && (stage.seen || known || model.cabinet!.parts || coversOf(model.cabinet!).length) ? drawing.id : undefined);
  const areas = useMemo(() => (drawing && pictures ? sideAreas(drawing.geometry, pictures) : null), [drawing, pictures]);
  const found = useMemo(() => (drawing && pictures ? findInside(drawing.geometry, pictures) : null), [drawing, pictures]);
  const inside = useMemo(() => (model.cabinet && found ? insideOf(model.cabinet, found) : null), [model.cabinet, found]);
  const depth = useMemo(() => (onCabinet && inside && found ? { check: depthOf(model, library, inside, areas), inside, found } : null), [onCabinet, model, library, inside, found, areas]);
  const [depthShown, setDepthShown] = useState(true);
  const doors = useDoorParts({ model, library, areas, set, setWithPart, show, onShow });
  const [dxfScale, setDxfScale] = useState<DxfScale>("1:100");
  const [paper, setPaper] = useState<Paper>("A3");
  const [upload, setUpload] = useState<Upload>(NO_UPLOAD);
  const [rowEdit, setRowEdit] = useState<{ index: number; x: number; y: number } | null>(null);
  const [lengths, setLengths] = useState(false); // stand on the wire ducts
  const [lengthEdit, setLengthEdit] = useState<{ id: string; x: number; y: number } | null>(null);
  const [rowMode, setRowMode] = useState<RowResizeMode>("push");
  const [plateAsk, setPlateAsk] = useState<{ to: LayoutModel["plate"]; cabinet?: Cabinet } | null>(null); // the new size, while it asks about the ducts

  // ── Phase 2: auth + cloud-saved projects ───────────────────────────────────
  // admin-only "Backup: N h ago" chip — a stopped nightly backup can't go unnoticed (RISK_REVIEW R4-1)
  const backup = useBackupHealth(ready && isAdmin);
  const [nameLater, setNameLater] = useState(false); // the welcome window was closed without a name

  // ── unsaved-changes guard (RISK_REVIEW R2) ──────────────────────────────────
  // "Dirty" = what a save would persist (model + the layout's own parts) differs from the
  // layout at the last save/open/new. Comparing the text means undo back to the saved state
  // reads as clean again. Both texts are made with the same shared parts, so it doesn't
  // look like a change when those arrive later.
  const sharedKeys = useMemo(() => new Set(Object.keys(sharedLib)), [sharedLib]);
  const [cleanDoc, setCleanDoc] = useState(doc); // baseline = the fresh blank
  const snapshot = useMemo(() => snapshotOf(doc, sharedKeys), [doc, sharedKeys]);
  const cleanSnap = useMemo(() => snapshotOf(cleanDoc, sharedKeys), [cleanDoc, sharedKeys]);
  const dirty = snapshot !== cleanSnap;

  /** Another layout comes into the editor: all of it in sight. */
  const showNew: typeof reset = (d) => { reset(d); setFitNonce((n) => n + 1); setPane("drawing"); setStage(PANEL_TAB); doors.select([]); };

  // cloud project state + handlers (open/save/duplicate/folders/history)
  const cloud = useCloudProjects({
    auth, ready, doc, shared: catalog.store, sharedKeys, dirty,
    reset: showNew, rewrite, setSelections, setStatus, setCleanDoc,
  });

  // browser leave-warning while dirty (close tab / back / reload)
  const dirtyNow = useRef(dirty);
  useEffect(() => { dirtyNow.current = dirty; });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      finishTyping(); // half a word in a field is unsaved work too
      if (dirtyNow.current) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // safety copy of unsaved work on this computer; offered at the next start after a crash or a refresh
  const userId = auth.profile?.id ?? null;
  const openRow = cloud.row;
  const unsaved = useMemo(
    () => (dirty ? { model, library: projectLocal(parts, sharedKeys), row: openRow, userId } : null),
    [dirty, model, parts, sharedKeys, openRow, userId]);
  const takeLastOpen = useLastOpen(openRow?.id ?? null, userId);
  const sameTab = () => { if (tabOnce === "cabinet") openTab("cabinet"); };
  useDraft({
    draft: unsaved, userId, mayAsk: catalog.state === "ready",
    open: async (d) => {
      const opened = await cloud.open(async () => d, { keepDirty: true });
      if (opened && d.model.cabinet) sameTab();
      return opened;
    },
    none: () => { const id = takeLastOpen(); if (id) void cloud.doOpenCloud(id).then(sameTab); }, // after a refresh
  });

  function startProject(name: string, cabinet: Cabinet | null) {
    // only nag when there actually is unsaved work
    if (dirty && !window.confirm("Start a new layout? Unsaved changes will be lost.")) return;
    setCabinetWindow(null);
    cloud.openNew({ model: newModel(name.trim() || "Untitled", "tall_floor", cabinet), parts: {} }, { keepDirty: !!name.trim() || !!cabinet });
  }

  async function doOpenFile() {
    if (dirty && !window.confirm("Open another layout? Unsaved changes here will be lost.")) return;
    const res = await pickLayoutFile();
    if (!res) { setStatus({ kind: "error", message: "This isn't a layout file. Choose one that was made with ⬇: its name ends with .json." }); return; }
    const { model: m, library: lib, pictures } = res;
    if (await cloud.open(async () => ({ model: m, library: lib, row: null })) && m.cabinet && pictures) rememberPictures(m.cabinet.drawing.id, pictures);
  }

  /** The layout as a file. Without a cloud that is the save. With one the team doesn't have it yet, so it stays unsaved. */
  async function doDownload() {
    const whole = await downloadLayout(model, library);
    if (!cloudEnabled) setCleanDoc(doc);
    if (!whole) setStatus({ kind: "error", message: "The pictures of the cabinet are not in the file: they didn't load. Everything else is in it." });
  }

  function doSignOut() {
    if (dirty && !window.confirm("You have unsaved changes. Sign out anyway?\n\n" +
      "They stay on this computer, and the app offers them to you when you sign in here again.")) return;
    void auth.signOut();
  }

  /** Ctrl+S. People press it out of habit: without a change it stores nothing, a history has room for 20 versions. */
  function saveByKey() {
    if (cloud.cloudBusy) return;
    if (!dirty) setStatus({ kind: "done", label: "Nothing new to save" });
    else if (ready) void cloud.doSaveCloud();
    else void doDownload();
  }
  const saveNow = useRef(saveByKey);
  useEffect(() => { saveNow.current = saveByKey; });

  const renameProject = (name: string) => set((m) => ({ ...m, project: { ...m.project, name } }));

  /** New row height, from the panel or from the box on the drawing. */
  const lastRowEdit = useRef<RowHeightEdit | null>(null);
  function doRowHeight(index: number, v: number, again: boolean) {
    const problem = rowHeightProblem(model, index, v, rowMode);
    if (problem) { setStatus({ kind: "error", message: problem, edit: true }); return; }
    const change = changeRowHeight(model, index, v, rowMode, lastRowEdit.current);
    lastRowEdit.current = { ...change, after: railsKeepEnds(change.before, change.after, library) };
    set(lastRowEdit.current.after, again);
  }
  const rowEditHeight = rowEdit && detectRows(model)[rowEdit.index]?.height;

  const ductEdit = lengthEdit && model.ducts.find((d) => d.id === lengthEdit.id);
  const railEdit = lengthEdit && model.rails?.find((r) => r.id === lengthEdit.id);
  /** The length of a duct or a rail, typed in the box on the drawing. */
  function doLength(id: string, v: number, again: boolean) {
    if (!(v > 0)) { setStatus({ kind: "error", message: `${railEdit ? "A DIN rail" : "A wire duct"} must be longer than 0 mm.`, edit: true }); return; }
    set((m) => (railEdit ? updateRail : updateDuct)(m, id, { length_mm: v }), again);
  }

  // live ezdxf-service availability (DXF upload/export need it; PDF/PNG/SVG don't)
  const [svc, setSvc] = useState<"checking" | "online" | "offline">("checking");
  const [showBom, setShowBom] = useState(false);
  const [showShare, setShowShare] = useState(false);
  // the cabinets of the team. `who` opened the window: it stays open if the server is away for a moment
  const [cabinetWindow, setCabinetWindow] = useState<{ what: "list" | "new" | "choose"; who: string } | null>(null);
  const openCabinets = ready && userId ? (what: "list" | "new" | "choose") => setCabinetWindow({ what, who: userId }) : null; // null: the list is on the server
  const chooseCabinet = openCabinets && (() => openCabinets("choose"));
  const [editKey, setEditKey] = useState<string | null>(null);
  const [insertFor, setInsertFor] = useState<InsertTarget | null>(null);
  const checkSvc = async () => {
    setSvc((s) => (s === "online" ? s : "checking"));
    setSvc((await ping()) ? "online" : "offline");
  };
  useEffect(() => {
    let alive = true;
    const run = async () => { const ok = await ping(); if (alive) setSvc(ok ? "online" : "offline"); };
    run();
    const t = setInterval(run, 20000); // re-check every 20s
    return () => { alive = false; clearInterval(t); };
  }, []);

  const onPanel = usePanel(model);
  const overlapIds = useMemo(() => findOverlaps(onPanel, library).ids, [onPanel, library]);
  const tightIds = useMemo(() => new Set(tightClearances(onPanel, library).map((b) => b.id)), [onPanel, library]);
  const issues = useMemo(() => validate(model, library, areas, inside), [model, library, areas, inside]);
  const selectedIds = useMemo(() => selections.map((s) => s.id), [selections]);

  /** Click on an entity: additive (Shift) toggles it; otherwise selects just it. */
  function selectEntity(meta: Selection, additive: boolean) {
    setSelections((cur) => {
      if (!additive) return [meta];
      return cur.some((s) => s.id === meta.id) ? cur.filter((s) => s.id !== meta.id) : [...cur, meta];
    });
  }

  /** Insert part(s) beside the anchor, auto-shifting the row open (model/insert.ts). */
  function doInsertBeside(libKey: string, side: "left" | "right", count: number) {
    if (!insertFor) return;
    const r = insertBeside(model, library, { kind: insertFor.kind, id: insertFor.id }, side, libKey, count);
    setInsertFor(null);
    if (!r) { setStatus({ kind: "error", message: "Nothing was put in: the part, or the one beside it, is gone.", edit: true }); return; }
    set(r.model);
    showAdded({ id: r.ids[0], kind: "element" });
  }

  function doAddSet(spec: SetSpec) {
    const { model: m2, id } = addSet(model, spec.libKey, spec.count, {
      tag_start: spec.tagStart || null,
      cap_start_key: spec.capStart || null,
      cap_end_key: spec.capEnd || null,
    });
    settle(m2, { id, kind: "group" }, set);
  }
  function showAdded(s: Selection) { setSelections([s]); setPane("drawing"); }
  /** Something new was added: put it on a free place and select it. `put` makes the edit. */
  function settle(m: LayoutModel, added: Selection, put: (m: LayoutModel) => void, lib = library) {
    const free = toFreeSpot(m, lib, added.id, selections.length === 1 ? selections[0].id : null);
    put(railsGoAlong(model, free ?? m, lib, [added.id]));
    showAdded(added);
    if (!free) setStatus({ kind: "error", message: "No free place on the plate for this. It is at the top left now, on top of other things.", edit: true });
  }
  function doAddDuct(orientation: "horizontal" | "vertical") {
    const { model: m2, id } = addDuct(model, orientation);
    set(m2);
    showAdded({ id, kind: "duct" });
  }
  function doAddRail(upright: boolean) {
    const { model: m2, id } = addRail(model, library, upright, selections.length === 1 ? selections[0].id : null);
    set(m2);
    showAdded({ id, kind: "rail" });
  }
  /** A new plate size, with `cabinet` if that is new too: one Undo step. It asks first if ducts touch the edge that moves. */
  function resizeThePlate(size: Partial<PanelSize>, cabinet?: Cabinet) {
    if (resizePlateWithDucts(model, size)) setPlateAsk({ to: { ...model.plate, ...size }, cabinet });
    else putPlate((m) => resizePlate(m, size), cabinet);
  }
  function putPlate(resize: (m: LayoutModel) => LayoutModel, cabinet?: Cabinet) {
    set((m) => (cabinet ? inNew(withCabinet(resize(m), cabinet)) : resize(m)));
    setPlateAsk(null);
    if (cabinet) setCabinetWindow(null);
  }
  /** In another cabinet, fans and filters go to where there is room for them on its sides. The window where people chose it has shown its drawing. */
  function inNew(m: LayoutModel): LayoutModel {
    const drawn = m.cabinet && coversOf(m.cabinet).length && knownPictures(m.cabinet.drawing.id);
    return inCabinet(m) && drawn ? { ...m, cabinet: settleCovers(m.cabinet, sideRoom(m, sideAreas(m.cabinet.drawing.geometry, drawn))) } : m;
  }
  function dropPart(libKey: string, x: number, y: number) {
    const { model: m2, id } = addElement(model, libKey, library, x, y);
    set(railsGoAlong(model, m2, library, [id]));
    setSelections([{ id, kind: "element" }]);
  }
  function resizeDuct(id: string, x: number, y: number, boxW: number, boxH: number) {
    const d = model.ducts.find((dd) => dd.id === id);
    if (!d) return;
    const dims = ductDimsFromBox(d.rot_deg, boxW, boxH);
    set(updateDuct(model, id, { x_mm: +x.toFixed(2), y_mm: +y.toFixed(2), ...dims }));
  }

  /** Delete every selected object in one action. */
  function deleteSelected() {
    if (selections.length === 0) return;
    let m = model;
    for (const s of selections) m = deleteEntity(m, s.kind, s.id);
    set(railsGoAlong(model, m, library, withMate(model, selections.map((s) => s.id))));
    setSelections([]);
  }
  /** Move every selected object by (dx,dy) mm — arrow-key nudge. Holding the key is one Undo step. */
  function nudge(dx: number, dy: number, held: boolean) {
    if (selections.length === 0) return;
    let m = model;
    const r = (n: number) => +n.toFixed(2);
    // selected elements + their locked pair-mates, deduped (so a pair moves once)
    const elIds = new Set<string>();
    for (const s of selections) if (s.kind === "element") {
      elIds.add(s.id);
      const e = m.elements.find((x) => x.id === s.id);
      if (e?.pair_id) for (const o of m.elements) if (o.pair_id === e.pair_id) elIds.add(o.id);
    }
    for (const id of elIds) { const e = m.elements.find((x) => x.id === id); if (e) m = updateElement(m, id, { x_mm: r(e.x_mm + dx), y_mm: r(e.y_mm + dy) }); }
    for (const s of selections) {
      if (s.kind === "duct") { const d = m.ducts.find((x) => x.id === s.id); if (d) m = updateDuct(m, s.id, { x_mm: r(d.x_mm + dx), y_mm: r(d.y_mm + dy) }); }
      else if (s.kind === "group") { const g = m.groups.find((x) => x.id === s.id); if (g) m = updateGroup(m, s.id, { x_mm: r(g.x_mm + dx), y_mm: r(g.y_mm + dy) }); }
      else if (s.kind === "rail") { // in a row that moves it stays from duct to duct
        const o = m.rails?.find((x) => x.id === s.id), alone = selections.length === 1;
        if (o) m = updateRail(m, s.id, { x_mm: r(o.x_mm + (alone || isUpright(o.rot_deg) ? dx : 0)), y_mm: r(o.y_mm + (alone || !isUpright(o.rot_deg) ? dy : 0)) });
      } else if (s.kind === "label") { const l = m.labels.find((x) => x.id === s.id); if (l) m = updateLabel(m, s.id, { dx_mm: r(l.dx_mm + dx), dy_mm: r(l.dy_mm + dy) }); }
    }
    set(m, held);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // a window is open: keys belong to it, never to the drawing behind it. Asking the page
      // instead of each window's state also covers windows that are added later.
      const inWindow = !!document.querySelector("dialog[open]");
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault(); // never the browser's "save this page", wherever the cursor is
        if (inWindow || e.repeat) return;
        finishTyping(true); // what is in a field counts too; after this the save sees it
        saveNow.current();
        return;
      }
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      };
      if (inWindow || belongsToField(e.target, !!arrows[e.key])) return;
      const undoKey = (e.ctrlKey || e.metaKey) && ["z", "y"].includes(e.key.toLowerCase());
      if (onCabinet && !undoKey) { // what is selected on the panel is out of sight: no key may move or delete it
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") e.preventDefault(); // nor mark all texts of the page
        doors.onKey(e, arrows[e.key]);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selections.length) { e.preventDefault(); deleteSelected(); }
      else if (arrows[e.key] && selections.length) {
        e.preventDefault();
        const stepMm = e.shiftKey ? 10 : 1; // Shift = coarse (10mm), otherwise 1mm
        nudge(arrows[e.key][0] * stepMm, arrows[e.key][1] * stepMm, e.repeat);
      } else if (e.key === "Escape" && selections.length) {
        setSelections([]);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        // select every device + label, and the rails they sit on (ducts excluded — same rule as the marquee)
        e.preventDefault();
        setSelections([
          ...model.elements.map((el) => ({ id: el.id, kind: "element" as const })),
          ...model.groups.map((g) => ({ id: g.id, kind: "group" as const })),
          ...(model.rails ?? []).map((r) => ({ id: r.id, kind: "rail" as const })),
          ...model.labels.map((l) => ({ id: l.id, kind: "label" as const })),
        ]);
      }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Make a file. `what` = its name in the messages. false = it didn't work. */
  async function make(what: string, work: () => void | Promise<void>, label = `Making the ${what}`): Promise<boolean> {
    setStatus({ kind: "busy", label });
    try { await work(); setStatus({ kind: "done", label: `${what} downloaded` }); return true; }
    catch (e) { setStatus({ kind: "error", message: `The ${what} was not made. ${why(e)}` }); return false; }
  }

  // with a cabinet, a window asks first what the file should show
  const [exporting, setExporting] = useState<{ open: boolean; file: ExportFile; cabinet: boolean }>({ open: false, file: "PDF", cabinet: true });
  function startExport(file: ExportFile) {
    if (inCabinet(model)) chooseExport({ open: true, file });
    else void makeDrawing(file, false);
  }
  /** Another choice there. What went wrong with the one before is old then. */
  function chooseExport(choice: Partial<typeof exporting>) {
    setExporting((e) => ({ ...e, ...choice }));
    setStatus((s) => (s.kind === "error" ? { kind: "idle" } : s));
  }
  const waking = svc === "online" ? undefined : "Waking the DXF service, up to a minute"; // it sleeps when nobody uses it
  const makeDrawing = (file: ExportFile, withCabinet: boolean) => make(file, async () => {
    if (!withCabinet || !inCabinet(model)) return file === "DXF" ? exportDxf(model, library, dxfScale) : { PDF: downloadPdf, PNG: downloadPng, SVG: downloadSvg }[file](model, library, paper);
    const pictures = await picturesOf(model.cabinet.drawing.id);
    if (!pictures) throw new Plain("The drawing of the cabinet didn't load. Check your internet connection and try again.");
    return file === "DXF" ? exportDxf(model, library, "1:1", cabinetDxf(model, library, pictures)) : downloadInCabinet(file, model, library, pictures, paper);
  }, file === "DXF" ? waking : undefined);
  const busy = status.kind === "busy";
  const problem = status.kind === "error" ? status.message : null; // a window in front hides the top bar, so it shows it too

  function addPart(libKey: string) {
    const { model: m2, id } = addElement(model, libKey, library);
    settle(m2, { id, kind: "element" }, set);
  }

  /** Save edits to a library part — name, category, and BOM fields (the same fields
   *  captured at upload). Updates the shared catalog too when the part is shared. */
  async function saveLibraryPart(libKey: string, patch: PartEdit) {
    setEditKey(null);
    await savePartFields(libKey, {
      name: patch.name, band: patch.band,
      manufacturer: patch.manufacturer, model: patch.model, description: patch.description,
      rail_offset_mm: patch.railOffsetMm,
      ...(patch.depthMm !== (library[libKey]?.depth_mm ?? null) && { depth_mm: patch.depthMm }), // only a new one: an older database has no place for it
      ...(patch.offRail !== (library[libKey]?.off_rail ?? null) && { off_rail: patch.offRail }), // the same
    });
  }

  /** Change fields of a library part. A part only this layout has: one Undo step. A shared part: in the
   *  catalog, for everyone and at once, so Undo can't take it back. Only admins get here with one. */
  async function savePartFields(libKey: string, fields: PartFields) {
    const old = sharedLib[libKey];
    const withFields = (i: LibItem, { depth_mm, off_rail, ...f }: PartFields): LibItem =>
      ({ ...i, ...f, ...("depth_mm" in fields && { depth_mm: depth_mm ?? undefined }), ...("off_rail" in fields && { off_rail: off_rail ?? undefined }) });
    // it doesn't sit on a rail any more, or it does now: the rails of this layout follow
    const now = { ...library, [libKey]: withFields(library[libKey], fields) }, refit = (m: LayoutModel) => (sitsOnRail(library[libKey]) === sitsOnRail(now[libKey]) ? m : railsWithParts(m, library, now));
    if (!old) { commit((d) => (d.parts[libKey] ? { model: refit(d.model), parts: { ...d.parts, [libKey]: withFields(d.parts[libKey], fields) } } : d)); return; }
    const show = (f: PartFields) => catalog.store.change((s) => (s[libKey] ? { ...s, [libKey]: withFields(s[libKey], f) } : s));
    show(fields);
    if (await updateLibraryItem(libKey, fields)) { set(refit); setStatus({ kind: "done", label: "Changed for everyone" }); return; }
    show(Object.fromEntries(Object.keys(fields).map((k) => [k, old[k as keyof PartFields]])));
    setStatus({ kind: "error", message: `"${old.name}" was not changed: the server said no or didn't answer.` });
  }

  /** Edit a part that only this layout has: one Undo step. */
  function editPart(libKey: string, f: (i: LibItem) => LibItem, again?: boolean) {
    commit((d) => (d.parts[libKey] ? { ...d, parts: { ...d.parts, [libKey]: f(d.parts[libKey]) } } : d), again);
  }
  /** Place a part made for this layout (custom part, label plate): drawing + part in one Undo step. */
  function setWithPart(m: LayoutModel, item: LibItem) {
    commit((d) => ({ model: m, parts: { ...d.parts, [item.lib_key]: item } }));
  }

  /** Remove a part from the library, a shared one for everybody (admins only). Not while a layout uses
   *  it: those places would be left without a part. */
  async function deleteLibraryPart(libKey: string) {
    if (cloud.cloudBusy) return;
    const item = library[libKey];
    const name = `"${item.name || "(unnamed)"}"`;
    const places = placesOf(model, libKey);
    if (places.length) {
      const on = ["plate", "cabinet"].filter((where) => places.some((p) => (p.kind === "door") === (where === "cabinet")));
      window.alert(`${name} is still on the ${on.join(" and the ")}: ${listed(places)}.\n\nDelete it there first, then here.`);
      return;
    }
    if (!sharedLib[libKey]) {
      if (window.confirm(`Delete ${name} from the library?`)) commit((d) => ({ ...d, parts: withoutKey(d.parts, libKey) }));
      return;
    }
    if (!isAdmin) { window.alert(`${name} is a shared part. Only an admin can delete it.`); return; }

    const users = await cloud.busyWhile("Checking the saved layouts", () => layoutsUsing(libKey));
    if (!users) {
      setStatus({ kind: "error", message: `Couldn't check which layouts use ${name}, so it was not deleted. Try again.` });
      return;
    }
    if (users.length) {
      const lines = users.slice(0, 10).map((u) => `• ${u.name}${u.id === cloud.row?.id ? " (open here: save it first)" : ""}`);
      if (users.length > 10) lines.push(`… and ${users.length - 10} more`);
      window.alert(`${name} was not deleted, because saved layouts still use it:\n\n${lines.join("\n")}\n\nTake it out there first.`);
      return;
    }
    if (!window.confirm(`Delete ${name} from the shared library, for everyone?\n\n` +
      "No saved layout uses it now. Older versions in History may: they would show a red box in its place.")) return;
    if (!(await cloud.busyWhile("Deleting", () => deleteLibraryItem(libKey)))) {
      setStatus({ kind: "error", message: `${name} was not deleted: the server said no or didn't answer.` });
      return;
    }
    catalog.store.change((s) => withoutKey(s, libKey));
    // an Undo step may still have it on the plate: that one keeps a copy of its own
    const without = (d: LayoutDoc): LayoutDoc =>
      ({ ...d, parts: usedKeys(d.model).has(libKey) ? { ...d.parts, [libKey]: item } : withoutKey(d.parts, libKey) });
    rewrite(without);
    setCleanDoc(without); // not an edit
    setStatus({ kind: "done", label: "Deleted" });
  }

  /**
   * A generic placeholder device (no CAD file yet): a per-instance rectangle the
   * engineer sizes and names in the panel. Each click makes its own library item
   * so editing one never touches another.
   */
  function addCustomPart() {
    const key = `custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const item = newCustomPart(key);
    const { model: m2, id } = addElement(model, key, { [key]: item });
    settle(m2, { id, kind: "element" }, (m) => setWithPart(m, item), { ...library, [key]: item });
  }

  // send the drawing whose turn it is. One that can't be used is noted, and the one behind it comes
  const partNow = upload.now;
  const partOpen = useRef(partNow);
  useEffect(() => {
    partOpen.current = partNow;
    if (!partNow || partNow.result) return;
    const { file } = partNow;
    const then = (change: (u: Upload) => Upload) => setUpload((u) => (u.now === partNow ? change(u) : u));
    uploadDxf(file).then(
      (result) => then((u) => ({ ...u, now: { file, result } })),
      (e: unknown) => then((u) => (e instanceof Refused
        ? next({ ...u, problems: [...u.problems, `${notAdded([file])} ${why(e)}`] })
        : stop(u, why(e)))));
  }, [partNow]);

  async function confirmUpload({ name, shared, band, meta, railOffsetMm, depthMm, offRail, toMm }: PartForm) {
    if (!partNow?.result) return;
    const part = toMm === 1 ? partNow.result : await uploadDxf(partNow.file, toMm);
    if (partOpen.current !== partNow) return; // the window was closed meanwhile
    const key = `up_${Date.now().toString(36)}`;
    const item: DxfLibItem = {
      lib_key: key, name, source: "dxf", band,
      rail_offset_mm: railOffsetMm, // DIN-rail datum (from the DXF origin, or the user's value)
      ...(depthMm ? { depth_mm: depthMm } : {}),
      ...(offRail !== null && { off_rail: offRail }),
      ...(meta.manufacturer ? { manufacturer: meta.manufacturer } : {}),
      ...(meta.model ? { model: meta.model } : {}),
      ...(meta.description ? { description: meta.description } : {}),
      width_mm: part.width_mm, height_mm: part.height_mm,
      block_ref: part.block_ref, svg_ref: part.svg,
    };
    // available in this project immediately, and not an edit: Undo must not lose the upload
    rewrite((d) => ({ ...d, parts: { ...d.parts, [key]: item } }));
    setUpload((u) => next({ ...u, like: { band, shared, manufacturer: meta.manufacturer } }));
    doors.setOwn(key); // in the Cabinet tab it can be added at once
    if (shared && ready && auth.profile) {
      const ok = await addLibraryItem(item, auth.profile.id);
      if (ok) {
        catalog.store.change((s) => ({ ...s, [key]: item }));
        rewrite((d) => (d.parts[key] ? { ...d, parts: withoutKey(d.parts, key) } : d)); // the catalog has it now
      } else setStatus({ kind: "error", message: `"${name}" is in this layout, but not in the shared library: the server said no or didn't answer. Upload it again to share it.` });
    }
  }

  useTabTitle(model.project.name);

  /** A press in the drawing of the cabinet. On a phone the spec lines lead to their boxes at once: there is nothing else to do with them. */
  function selectOnCabinet(ids: string[]) {
    doors.select(ids);
    if (ids[0] === SPEC_LINES) setPane("details");
  }

  /** What a line of the validation list is about: go there and select it. null: the plate. */
  function showPlace(place: Place | null) {
    if (place?.kind === "door" || place?.kind === "side" || place?.kind === "lines") { openTab("cabinet"); doors.find(place.id); return; }
    openTab("panel");
    setSelections(place ? [{ id: place.id, kind: place.kind }] : []);
  }

  function showMistakes() {
    setPane("details");
    requestAnimationFrame(() => document.getElementById("validation")?.scrollIntoView()); // the list has to be there first
  }

  return (
    <div className="app" data-pane={pane}>
      <Toolbar
        model={model} auth={auth} ready={ready} dirty={dirty} status={status} onCloseMessage={() => setStatus({ kind: "idle" })} busy={busy}
        mistakes={mistakes(issues)} onMistakes={showMistakes}
        lastSaved={cloud.row?.base ?? null} cloudBusy={cloud.cloudBusy} svc={svc} backup={backup}
        onCabinets={isAdmin && openCabinets ? () => openCabinets("list") : null}
        dxfScale={dxfScale} paper={paper} zoom={onCabinet ? (model.cabinet && cabinetZoom) || null : zoom} alignEnabled={alignEnabled} align={!onCabinet ? "panel" : model.cabinet ? "doors" : null}
        canUndo={canUndo} canRedo={canRedo}
        onRename={renameProject} onNew={() => (openCabinets ? openCabinets("new") : startProject("", null))} onOpenProjects={cloud.openProjectsModal}
        onSave={cloud.doSaveCloud} onSignOut={doSignOut} onDuplicate={cloud.doDuplicateCurrent}
        onDownload={doDownload} onOpenFile={doOpenFile}
        onBundle={() => make("Bundle", () => downloadBundle(model, library), waking)}
        shareableId={cloud.row?.id ?? null} onShare={() => setShowShare(true)}
        onUndo={undo} onRedo={redo}
        onZoom={(factor) => (onCabinet ? cabinetStage.current?.zoomBy(factor) : setZoom((z) => clampZoom(z * factor)))}
        onFit={() => (onCabinet ? cabinetStage.current?.fitAll() : setFitNonce((n) => n + 1))}
        onAlign={setAlignEnabled} onCheckSvc={checkSvc}
        onDxfScale={setDxfScale} onPaper={setPaper}
        onDrawing={startExport}
        onBom={() => setShowBom(true)}
      />

      <LibrarySidebar
        library={library} sharedState={catalog.state} onRetryShared={catalog.retry}
        upload={upload} svc={svc}
        onUpload={(files, problems) => setUpload((u) => queue(u, files, problems, onCabinet ? FOR_A_DOOR : undefined))}
        onCloseProblems={() => setUpload((u) => ({ ...u, problems: [] }))}
        onAddPart={addPart} onEditPart={setEditKey} onDeletePart={deleteLibraryPart}
        onAddDuct={doAddDuct} onAddRail={doAddRail} onAddCustomPart={addCustomPart} onAddSet={doAddSet}
        other={!onCabinet ? null : !model.cabinet ? {
          title: "Cabinet parts", upload: null,
          parts: <p className="muted small">Choose a cabinet first. Then its doors can get an HMI, lamps, buttons and a name plate.</p>,
        } : {
          title: "Cabinet parts", upload: "⬆ Upload a part for a door (or drop its DXF here)",
          parts: <DoorLibrary library={library} cabinet={model.cabinet} own={doors.own} onOwn={doors.setOwn} onAdd={(what) => { doors.add(what); setPane("drawing"); }} room={doors.room} onAddCover={(kind) => { doors.addToSide(kind); setPane("drawing"); }} />,
        }}
      />

      <main className="stage">
        {/* without a cloud there is no list of cabinets, but a layout out of a file can have one */}
        <StageTabs tab={stage.tab} onTab={cloudEnabled || model.cabinet || onCabinet ? openTab : null} cabinet={model.cabinet?.drawing} show={show} onShow={onShow}
          lengths={lengths} onLengths={setLengths} />
        <div className="sheet">
          <FabricStage
            model={onPanel} library={library} zoom={zoom} alignEnabled={alignEnabled}
            fitNonce={fitNonce} overlapIds={overlapIds} tightIds={tightIds}
            selectedIds={selectedIds}
            onSelectEntity={selectEntity}
            onClearSelection={() => setSelections([])}
            onMarquee={(sels) => setSelections((prev) => {
              const seen = new Set(prev.map((s) => s.id));
              return [...prev, ...sels.filter((s) => !seen.has(s.id))]; // union (additive sweeps)
            })}
            onMove={(kind: EntityKind, id, x, y) => set((m) => railsGoAlong(m, moveEntity(m, kind, id, x, y), library, withMate(m, [id])))}
            onZoomChange={setZoom}
            onResizeDuct={resizeDuct}
            onResizeRail={(id, from, to) => set((m) => dragRailEnds(m, library, id, { from, to }, alignEnabled))}
            onDropPart={dropPart}
            onEditRow={(index, x, y) => setRowEdit({ index, x, y })}
            lengths={lengths} onEditLength={(id, x, y) => setLengthEdit({ id, x, y })}
          />
          {stage.seen && (
            <CabinetStage ref={cabinetStage} active={onCabinet} model={model} library={library} areas={areas} inside={depthShown ? found : null} show={show}
              onZoom={setCabinetZoom} onChoose={chooseCabinet}
              onMove={(what, y) => set((m) => (m.cabinet ? { ...m, cabinet: choose(m.cabinet, moved(what, y)) } : m))}
              door={{ selected: doors.selected, onSelect: selectOnCabinet, onMove: doors.move, onDrop: (what, on, to, near) => doors.add(what, { on, to, near }), onDropCover: doors.addToSide, align: alignEnabled }} />
          )}
        </div>
      </main>

      {onCabinet ? (
        <CabinetPanel model={model} library={library} issues={issues} set={set} editPart={editPart} selected={doors.selected} onSelect={doors.select} onCopy={doors.copy} onCount={doors.count} room={doors.room}
          userId={userId} depth={depth} depthShown={depthShown} onDepthShown={setDepthShown} onEditPart={setEditKey}
          onProblem={(message) => setStatus({ kind: "error", message, edit: true })} onCabinet={chooseCabinet}
          onPanel={() => { openTab("panel"); setPane("drawing"); }} onShow={showPlace} />
      ) : (
        <PropertiesPanel
          model={model} library={library} issues={issues} set={set} editPart={editPart} setWithPart={setWithPart}
          selections={selections} setSelections={setSelections}
          rowMode={rowMode} setRowMode={setRowMode} onRowHeight={doRowHeight} onPlateSize={resizeThePlate}
          deleteSelected={deleteSelected} sharedKeys={sharedKeys} isAdmin={isAdmin} savePart={savePartFields}
          onInsertFor={setInsertFor} onCabinetPart={(id) => { openTab("cabinet"); doors.find(id); }} onCabinet={chooseCabinet} onOptions={() => openTab("cabinet")}
        />
      )}

      <nav className="panes" aria-label="Show">
        {([["parts", "Parts"], ["drawing", "Drawing"], ["details", "Details"]] as const).map(([p, label]) => (
          <button key={p} type="button" aria-pressed={pane === p} onClick={() => setPane(p)}>
            {label}{p === "details" && (onCabinet ? doors.selected : selections).length > 0 && <span title="Something is selected"> •</span>}
          </button>
        ))}
      </nav>

      {partNow?.result && (
        <UploadModal key={upload.of - upload.rest.length} result={partNow.result} defaultName={partNow.file.name.replace(/\.dxf$/i, "")}
          position={upload.of > 1 ? `${upload.of - upload.rest.length} of ${upload.of}` : ""} waiting={upload.rest.length} like={upload.like}
          canShare={ready} onConfirm={confirmUpload} onCancel={() => setUpload((u) => stop(u))} onSkip={() => setUpload(next)} />
      )}

      {showBom && (
        <BomModal model={model} library={library} paper={paper} set={set} onClose={() => setShowBom(false)} />
      )}

      {editKey && library[editKey] && (
        <EditPartModal item={library[editKey]} shared={sharedKeys.has(editKey)} isAdmin={isAdmin}
          onSave={(p) => saveLibraryPart(editKey, p)} onCancel={() => setEditKey(null)} />
      )}

      {plateAsk && (
        <PlateModal from={model.plate} to={plateAsk.to} onCancel={() => setPlateAsk(null)}
          onAnswer={(ductsFollow) => putPlate((m) => (ductsFollow && resizePlateWithDucts(m, plateAsk.to)) || resizePlate(m, plateAsk.to), plateAsk.cabinet)} />
      )}
      {insertFor && (
        <InsertModal library={library} anchorName={insertFor.name}
          onInsert={doInsertBeside} onCancel={() => setInsertFor(null)} />
      )}

      {showShare && cloud.row && (
        <ShareModal projectId={cloud.row.id} model={model} library={library} unsaved={dirty}
          onClose={() => setShowShare(false)} />
      )}

      {rowEdit && rowEditHeight != null && (
        <NumberInput className="rowedit" autoFocus step={5} value={rowEditHeight} aria-label={`Row ${rowEdit.index + 1} height (mm)`}
          style={{ left: rowEdit.x, top: rowEdit.y }} onFocus={(e) => e.target.select()}
          onCommit={(v, again) => doRowHeight(rowEdit.index, v, again)} onDone={() => setRowEdit(null)} />
      )}

      {lengthEdit && (ductEdit ?? railEdit) && (
        <NumberInput className="rowedit" autoFocus step={5} value={(ductEdit ?? railEdit)!.length_mm} aria-label={`Length of this ${railEdit ? "rail" : "duct"} (mm)`}
          style={{ left: lengthEdit.x, top: lengthEdit.y }} onFocus={(e) => e.target.select()}
          onCommit={(v, again) => doLength(lengthEdit.id, v, again)} onDone={() => setLengthEdit(null)} />
      )}

      {cloud.projectsOpen && (
        <OpenDialog
          projectList={cloud.projectList} folders={cloud.folders}
          listsFailed={cloud.listsFailed} onRetryLists={cloud.loadLists}
          collapsedFolders={cloud.collapsedFolders} cloudBusy={cloud.cloudBusy} problem={problem}
          onClose={() => cloud.setProjectsOpen(false)}
          onOpen={cloud.doOpenCloud} onNewFolder={cloud.doNewFolder}
          onRenameFolder={cloud.doRenameFolder} onDeleteFolder={cloud.doDeleteFolder}
          onMove={cloud.doMoveProject} onToggleFolder={cloud.toggleFolder}
          onHistory={cloud.openHistory} onDuplicate={cloud.doDuplicateFromList}
          onDelete={cloud.doDeleteCloud}
        />
      )}

      {/* opened from the Open window, so it comes after it: the later window is on top */}
      {cloud.historyFor && (
        <RevisionsModal projectName={cloud.historyFor.name} revisions={cloud.historyFor.revs}
          events={cloud.historyFor.events} busy={cloud.cloudBusy} problem={problem}
          onRestore={cloud.doRestoreRevision} onClose={() => cloud.setHistoryFor(null)} />
      )}

      {cabinetWindow?.what === "list" && <CabinetsModal userId={cabinetWindow.who} isAdmin={isAdmin} svc={svc} onClose={() => setCabinetWindow(null)} />}
      {cabinetWindow?.what === "new" && <NewProjectModal userId={cabinetWindow.who} isAdmin={isAdmin} svc={svc} onStart={startProject} onClose={() => setCabinetWindow(null)} />}
      {cabinetWindow?.what === "choose" && (
        <ChooseCabinetModal model={model} userId={cabinetWindow.who} isAdmin={isAdmin} svc={svc} onUse={(c, size) => resizeThePlate(size, c)} onClose={() => setCabinetWindow(null)} />
      )}

      {exporting.open && inCabinet(model) && (
        <ExportModal model={model} library={library} file={exporting.file} paper={paper} dxfScale={dxfScale} cabinet={exporting.cabinet}
          doing={status.kind === "busy" ? status.label : ""} problem={problem}
          onChange={({ paper: size, dxfScale: scale, ...choice }) => { if (size) setPaper(size); if (scale) setDxfScale(scale); chooseExport(choice); }}
          onExport={async () => { if (await makeDrawing(exporting.file, exporting.cabinet)) chooseExport({ open: false }); }}
          onClose={() => chooseExport({ open: false })} />
      )}

      {ready && auth.profile && !auth.profile.display_name && !nameLater && (
        <WelcomeModal onSave={auth.setDisplayName} onLater={() => setNameLater(true)} />
      )}
    </div>
  );
}
