/**
 * Cloud project state + handlers (Phase 2): open/save/duplicate/delete, folders,
 * revision history, and the stale-save guard. Extracted verbatim from App.tsx
 * (ROADMAP #8) — pure code movement, no behaviour change. The hook owns which
 * cloud row is open and everything behind the Open dialog; the editor model and
 * library state stay in App and are passed in.
 */
import { useEffect, useRef, useState } from "react";
import type { LayoutDoc, LayoutModel, Library } from "../model/types";
import { unreadable } from "../model/validate";
import { inOrder } from "../lib/inOrder";
import type { SharedPartsStore } from "./sharedParts";
import {
  listProjects, loadProject, saveProject, deleteProject,
  listRevisions, loadRevision, getProjectVersion, listProjectEvents,
  listFolders, createFolder, renameFolder, deleteFolder, moveProject,
  type LoadedProject, type OpenRow, type RowVersion, type ProjectSummary, type RevisionSummary, type ProjectEvent, type Folder,
} from "./projectStore";
import { finishTyping } from "../editor/finishTyping";
import type { Selection } from "../editor/FabricStage";
import type { useAuth } from "../auth/AuthContext";

export type Status =
  | { kind: "idle" }
  | { kind: "busy"; label: string }
  | { kind: "done"; label: string }
  /** `edit`: about a change of the drawing, so the next change makes it old */
  | { kind: "error"; message: string; edit?: boolean };

/** A layout on its way into the editor; `row` = its cloud row (null: a file, a new layout). */
export interface Incoming { model: LayoutModel; library: Library; row: OpenRow | null }

/** A save that worked. What it couldn't store besides counts more than the ✓. */
const saved = (r: { warning?: string }, label: string): Status => (r.warning ? { kind: "error", message: r.warning } : { kind: "done", label });

/** `events: null` = the activity didn't load. */
export interface HistoryTarget { id: string; folderId: string | null; name: string; revs: RevisionSummary[]; events: ProjectEvent[] | null }

interface Args {
  auth: ReturnType<typeof useAuth>;
  ready: boolean;
  /** The open layout. */
  doc: LayoutDoc;
  shared: SharedPartsStore;
  sharedKeys: Set<string>;
  dirty: boolean;
  /** Put another layout in the editor (Undo starts again). */
  reset: (d: LayoutDoc) => void;
  /** Change every Undo step: a fact about the open layout, not an edit. */
  rewrite: (f: (d: LayoutDoc) => LayoutDoc) => void;
  setSelections: (s: Selection[]) => void;
  setStatus: (s: Status) => void;
  /** This is what is saved: "unsaved" is measured against it. */
  setCleanDoc: (d: LayoutDoc) => void;
}

export function useCloudProjects({
  auth, ready, doc, shared, sharedKeys, dirty,
  reset, rewrite, setSelections, setStatus, setCleanDoc,
}: Args) {
  /** Which saved layout is open; null = not saved yet. One value on purpose: id, folder and version
   *  can't get out of step. */
  const [row, setRow] = useState<OpenRow | null>(null);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectList, setProjectList] = useState<ProjectSummary[] | null>(null); // null = not here yet
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [listsFailed, setListsFailed] = useState(false); // the last try: what is shown may be old or not complete
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [cloudBusy, setCloudBusy] = useState(false);
  const [historyFor, setHistoryFor] = useState<HistoryTarget | null>(null);

  const opened = useRef(0); // +1 whenever another layout comes into the editor
  const now = useRef(doc); // the layout as it is now, for code that waited for an answer
  useEffect(() => { now.current = doc; });

  /** One cloud request at a time: the screen says which, and New, Open and Save wait for it. */
  async function busyWhile<T>(label: string, work: () => Promise<T>): Promise<T> {
    setCloudBusy(true);
    setStatus({ kind: "busy", label });
    try { return await work(); } finally { setCloudBusy(false); setStatus({ kind: "idle" }); }
  }

  /** Put another layout in the editor. */
  function openDoc(d: LayoutDoc, from: OpenRow | null) {
    opened.current++;
    reset(d);
    setSelections([]);
    setRow(from);
  }

  /** Every layout that opens comes through here: from the cloud, its history, a file or a draft. `get`
   *  answers with the layout, or with the reason why there is none. Mistakes in it are no reason: they
   *  are shown in red, and only an open layout can be repaired. `keepDirty`: it is unsaved work
   *  (a draft, an older version) and stays so (leave-warning, draft) until a real save. */
  async function open(get: () => Promise<Incoming | string>, opts: { keepDirty?: boolean } = {}): Promise<boolean> {
    const before = doc;
    const got = await busyWhile("Opening", async () => {
      const l = await get();
      if (typeof l === "string") return l;
      const problem = unreadable(l.model);
      if (problem) return problem;
      return (await shared.knows(l.model, l.library)) ? l : "The shared parts didn't load, so this layout can't be shown yet. Try again.";
    });
    if (typeof got === "string") { setStatus({ kind: "error", message: got }); return false; }
    finishTyping(); // the text in a field belongs to the layout that is still open
    if (now.current !== before && !window.confirm(
      "You changed the open layout while the other one was loading. Open the other one anyway? Those changes will be lost.")) return false;
    const d = { model: got.model, parts: got.library };
    openDoc(d, got.row);
    if (!opts.keepDirty) setCleanDoc(d);
    return true;
  }

  /** A new layout, not a saved one. `keepDirty`: somebody has chosen something for it already, that is unsaved work. */
  function openNew(d: LayoutDoc, opts: { keepDirty: boolean }) {
    openDoc(d, null);
    if (!opts.keepDirty) setCleanDoc(d);
    setStatus({ kind: "idle" }); // "Opened" and problems were about the layout before
  }

  async function openProjectsModal() {
    setStatus({ kind: "idle" }); // the window shows the last problem: an old one doesn't belong there
    setProjectsOpen(true);
    setListsFailed(false);
    await loadLists();
  }

  const [inTurn] = useState(inOrder);
  /** The lists of the Open window. Without an answer they stay as they are, and the window says so. */
  const loadLists = () => inTurn(fetchLists(), ([projs, folds]) => {
    if (projs) setProjectList(projs);
    if (folds) setFolders(folds);
    setListsFailed(!projs || !folds);
  });

  async function fetchLists() {
    const lists = await Promise.all([listProjects(), listFolders()]);
    if (lists[0]?.length === 0) await auth.retry(); // really none?
    return lists;
  }

  /** A saved layout, or why there is none. */
  async function fetchLayout(id: string): Promise<LoadedProject | string> {
    const answer = await loadProject(id);
    if (!answer) return "The layout didn't load: the server didn't answer. Try again.";
    if (!answer.value) await auth.retry(); // really deleted?
    return answer.value ?? "Somebody deleted this layout.";
  }

  async function doOpenCloud(id: string) {
    if (dirty && !window.confirm("Open another layout? Unsaved changes here will be lost.")) return;
    if (await open(() => fetchLayout(id))) {
      setProjectsOpen(false);
      setStatus({ kind: "done", label: "Opened" });
    }
  }

  const doSaveCloud = () => saveCloud(row?.base ?? null);

  /** Save to the cloud, guarding against a stale overwrite. `base` = the version we
   *  believe is on the server; on a conflict the user can overwrite (re-save with the
   *  server's version as the new base) or abort (keep editing, nothing lost). */
  async function saveCloud(base: RowVersion | null) {
    const me = auth.profile;
    if (!ready || !me) return;
    const mine = opened.current;
    const r = await busyWhile("Saving", async () => {
      const s = await saveProject(doc.model, doc.parts, sharedKeys, me.id, row?.id ?? null, base);
      return "deleted" in s && !(await auth.retry()) ? null : s; // null: it's still there, but not for this person
    });
    if (!r || opened.current !== mine) return; // another layout is open now: this answer isn't about it
    if ("error" in r) { setStatus({ kind: "error", message: `Not saved. ${r.error}` }); return; }
    if ("deleted" in r) { await saveAgain(me.id); return; }
    if ("conflict" in r) {
      const who = r.conflict.updatedByName || "someone";
      const when = new Date(r.conflict.updatedAt).toLocaleString();
      const overwrite = window.confirm(
        (base
          ? `⚠ "${who}" saved this project at ${when}, after you opened it.\n\n`
          : `⚠ "${who}" saved this project at ${when}. The app can't tell if that is newer than your work.\n\n`) +
        `OK  = save yours over it. Their version stays in the history of the layout (⟲ in the Open window).\n` +
        `Cancel = keep your work in the editor without saving — you can ⬇ download it, or Open theirs.`,
      );
      if (overwrite) await saveCloud(r.conflict); // base now matches → succeeds
      else setStatus({ kind: "error", message: base ? `Not saved: ${who} has a newer version.` : "Not saved." });
      return;
    }
    setRow({ id: r.id, folderId: row?.folderId ?? null, base: { updatedAt: r.updatedAt, updatedByName: me.display_name || auth.email } });
    if (now.current === doc || r.warning) setStatus(saved(r, "Saved"));
    setCleanDoc(doc); // what we just saved is the new clean baseline; edits made meanwhile stay unsaved
  }

  /** Store a layout as a new one, in this folder. */
  async function insert(d: LayoutDoc, userId: string, folder: string | null) {
    const s = await saveProject(d.model, d.parts, sharedKeys, userId, null, null);
    return "id" in s ? { ...s, folderId: folder && (await moveProject(s.id, folder)) ? folder : null } : s;
  }

  /** Somebody deleted the open layout. Storing it again without a word would undo that, and its link stays dead. */
  async function saveAgain(userId: string) {
    const name = `"${doc.model.project.name || "Untitled"}"`;
    if (!window.confirm(`Somebody deleted ${name} while you had it open.\n\n` +
      "OK  = save your work as a new layout. The old history and the share link are gone.\n" +
      "Cancel = keep your work in the editor without saving.")) {
      setStatus({ kind: "error", message: `Not saved: somebody deleted ${name}.` });
      return;
    }
    const mine = opened.current;
    const r = await busyWhile("Saving", () => insert(doc, userId, row?.folderId ?? null));
    if (opened.current !== mine) return;
    if (!("id" in r)) { setStatus({ kind: "error", message: `Not saved. ${"error" in r ? r.error : "Try again."}` }); return; }
    setRow({ id: r.id, folderId: r.folderId, base: { updatedAt: r.updatedAt, updatedByName: auth.profile?.display_name || auth.email } });
    setStatus(saved(r, "Saved as a new layout"));
    setCleanDoc(doc);
  }

  /** Fork the CURRENT editor state (incl. unsaved edits) into a new cloud project and
   *  switch onto the copy — the original row is left untouched. */
  async function doDuplicateCurrent() {
    const me = auth.profile;
    if (!ready || !me) return;
    const input = window.prompt("Name for the copy", `Copy of ${doc.model.project.name || "Untitled"}`);
    if (input == null) return; // cancelled
    const name = input.trim() || `Copy of ${doc.model.project.name || "Untitled"}`;
    const renamed = (d: LayoutDoc): LayoutDoc => ({ ...d, model: { ...d.model, project: { ...d.model.project, name } } });
    const copy = renamed(doc);
    const folder = row?.folderId ?? null; // the copy lands in the same folder
    const mine = opened.current;
    const r = await busyWhile("Copying", () => insert(copy, me.id, folder));
    if (!("id" in r)) { setStatus({ kind: "error", message: `Not copied. ${"error" in r ? r.error : "Try again."}` }); return; }
    if (opened.current !== mine) return;
    // the editor is now on the copy: its name in every Undo step, edits made meanwhile stay
    rewrite(renamed);
    setRow({ id: r.id, folderId: r.folderId, base: { updatedAt: r.updatedAt, updatedByName: me.display_name || auth.email } });
    setStatus(saved(r, "Duplicated"));
    setCleanDoc(copy); // the saved copy is clean
  }

  /** Copy a saved project (from the Open list) into a new row WITHOUT opening it. */
  async function doDuplicateFromList(p: ProjectSummary) {
    const me = auth.profile;
    if (!me) return;
    const input = window.prompt("Name for the copy", `Copy of ${p.name || "Untitled"}`);
    if (input == null) return;
    const name = input.trim() || `Copy of ${p.name || "Untitled"}`;
    const problem = await busyWhile("Copying", async () => {
      const src = await fetchLayout(p.id);
      if (typeof src === "string") return src;
      const copy = { ...src.model, project: { ...src.model.project, name } };
      const r = await saveProject(copy, src.library, sharedKeys, me.id, null, null);
      if (!("id" in r)) return `Not copied. ${"error" in r ? r.error : "Try again."}`;
      if (p.folder_id) await moveProject(r.id, p.folder_id); // same folder
      return null;
    });
    if (problem) { setStatus({ kind: "error", message: problem }); return; }
    setStatus({ kind: "done", label: "Copied" });
    await loadLists(); // show the copy (newest first)
  }

  /** Open a project's history: restorable saves + the activity (audit) trail. */
  async function openHistory(p: ProjectSummary) {
    const [revs, events] = await busyWhile("Loading history", () => Promise.all([listRevisions(p.id), listProjectEvents(p.id)]));
    if (revs?.length === 0) await auth.retry(); // really none?
    if (!revs) { setStatus({ kind: "error", message: `The history of "${p.name}" didn't load. Try again.` }); return; }
    setHistoryFor({ id: p.id, folderId: p.folder_id, name: p.name, revs, events });
  }

  /** Load a revision into the editor as UNSAVED work — the server is untouched
   *  until the user Saves (which then runs the normal stale-save guard). */
  async function doRestoreRevision(revId: string) {
    if (!historyFor) return;
    if (dirty && !window.confirm("Load this revision? Unsaved changes here will be lost.")) return;
    const { id, folderId } = historyFor;
    const ok = await open(async () => {
      const [rev, base] = await Promise.all([loadRevision(revId), getProjectVersion(id)]); // base: for the save guard
      return rev ? { ...rev, row: { id, folderId, base } } : "That version didn't load: the server didn't answer. Try again.";
    }, { keepDirty: true });
    if (ok) {
      setHistoryFor(null);
      setProjectsOpen(false);
    }
  }

  /** The access rules of the database say the same; asking them alone brings no reason. */
  const mayDelete = (owner: string | null) => !!auth.profile && (auth.profile.is_admin || auth.profile.id === owner);
  const refused = (what: string) => ({ kind: "error", message: `${what}: the server said no or didn't answer.` }) as const;

  async function doDeleteCloud(p: ProjectSummary) {
    const name = `"${p.name || "Untitled"}"`;
    if (!mayDelete(p.owner_id)) {
      window.alert(`Only ${p.owner_name || "the person who made it"} or an admin can delete ${name}.`);
      return;
    }
    if (!window.confirm(`Delete ${name} for everyone? Its saved history is deleted with it.`)) return;
    const ok = await busyWhile("Deleting", () => deleteProject(p.id));
    if (ok) setRow((r) => (r?.id === p.id ? null : r));
    setStatus(ok ? { kind: "done", label: "Deleted" } : refused(`${name} was not deleted`));
    await loadLists();
  }

  // ── folders ──────────────────────────────────────────────────────────────
  async function doNewFolder() {
    const me = auth.profile;
    if (!me) return;
    const input = window.prompt("New folder name", "New folder");
    if (input == null || !input.trim()) return;
    const id = await busyWhile("Creating the folder", () => createFolder(input.trim(), me.id));
    if (!id) { setStatus(refused(`The folder "${input.trim()}" was not made`)); return; }
    await loadLists();
  }
  async function doRenameFolder(f: Folder) {
    const input = window.prompt("Rename folder", f.name);
    if (input == null || !input.trim() || input.trim() === f.name) return;
    const ok = await busyWhile("Renaming", () => renameFolder(f.id, input.trim()));
    if (!ok) setStatus(refused(`"${f.name}" was not renamed`));
    await loadLists();
  }
  async function doDeleteFolder(f: Folder, count: number) {
    if (!mayDelete(f.owner)) {
      window.alert(`Only the person who made the folder "${f.name}" or an admin can delete it.`);
      return;
    }
    if (!window.confirm(count > 0
      ? `Delete folder "${f.name}"? ${count > 1 ? `Its ${count} layouts are` : "Its layout is"} kept and moved to Unfiled.`
      : `Delete folder "${f.name}"?`)) return;
    const ok = await busyWhile("Deleting", () => deleteFolder(f.id));
    if (ok) setRow((r) => (r?.folderId === f.id ? { ...r, folderId: null } : r));
    else setStatus(refused(`"${f.name}" was not deleted`));
    await loadLists();
  }
  /** Move a layout into a folder (or Unfiled with null); refresh the grouped list. */
  async function doMoveProject(id: string, folderId: string | null) {
    const ok = await busyWhile("Moving", () => moveProject(id, folderId));
    if (ok) setRow((r) => (r?.id === id ? { ...r, folderId } : r)); // keep the open project in sync
    else setStatus(refused("The layout was not moved"));
    await loadLists();
  }
  const toggleFolder = (id: string) => setCollapsedFolders((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  return {
    row, projectsOpen, setProjectsOpen, projectList, folders, listsFailed, loadLists,
    collapsedFolders, cloudBusy, busyWhile, historyFor, setHistoryFor,
    open, openNew, openProjectsModal, doOpenCloud, doSaveCloud, doDuplicateCurrent,
    doDuplicateFromList, openHistory, doRestoreRevision, doDeleteCloud,
    doNewFolder, doRenameFolder, doDeleteFolder, doMoveProject, toggleFolder,
  };
}
