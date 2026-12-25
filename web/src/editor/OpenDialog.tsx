/**
 * The "Open a layout" modal: cloud projects grouped by folder (newest activity
 * first), with a search, move/history/duplicate/delete per row and folder management.
 * State + handlers live in useCloudProjects and arrive as props.
 */
import { useState } from "react";
import type { ProjectSummary, Folder } from "../store/projectStore";
import { finds } from "../lib/finds";
import { timeAgo } from "../lib/timeAgo";
import NoAnswer from "../lib/NoAnswer";
import Modal from "./Modal";

interface Group { key: string; folder: Folder | null; projects: ProjectSummary[]; activity: number }

/** The layouts by folder, newest activity first (an empty folder: its own date). A layout in a folder that isn't in
 *  the list must not disappear: it counts as unfiled. */
function grouped(projects: ProjectSummary[], folders: Folder[]): Group[] {
  const known = new Set(folders.map((f) => f.id));
  const inside = (id: string | null) => projects.filter((p) => (p.folder_id && known.has(p.folder_id) ? p.folder_id : null) === id);
  const groups: Group[] = folders.map((f) => {
    const ps = inside(f.id);
    return { key: f.id, folder: f, projects: ps, activity: +new Date(ps[0]?.updated_at ?? f.updated_at) };
  });
  const loose = inside(null);
  if (loose.length) groups.push({ key: "__unfiled__", folder: null, projects: loose, activity: +new Date(loose[0].updated_at) });
  return groups.sort((a, b) => b.activity - a.activity);
}

interface Props {
  /** null = not here yet */
  projectList: ProjectSummary[] | null;
  folders: Folder[] | null;
  /** the last try brought no answer for one of them */
  listsFailed: boolean;
  onRetryLists: () => Promise<void>;
  collapsedFolders: Set<string>;
  cloudBusy: boolean;
  /** why the last thing in here didn't work */
  problem: string | null;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNewFolder: () => void;
  onRenameFolder: (f: Folder) => void;
  onDeleteFolder: (f: Folder, count: number) => void;
  onMove: (projectId: string, folderId: string | null) => void;
  onToggleFolder: (key: string) => void;
  onHistory: (p: ProjectSummary) => void;
  onDuplicate: (p: ProjectSummary) => void;
  onDelete: (p: ProjectSummary) => void;
}

export default function OpenDialog({
  projectList, folders, listsFailed, onRetryLists, collapsedFolders, cloudBusy, problem,
  onClose, onOpen, onNewFolder, onRenameFolder, onDeleteFolder,
  onMove, onToggleFolder, onHistory, onDuplicate, onDelete,
}: Props) {
  const [typed, setTyped] = useState("");
  const searching = typed.trim() !== "";

  const who = (p: ProjectSummary) => p.updated_by_name ?? p.owner_name;
  const groups = grouped(projectList ?? [], folders ?? [])
    .map((g) => (searching ? { ...g, projects: g.projects.filter((p) => finds(typed, p.name, g.folder?.name, who(p))) } : g))
    .filter((g) => !searching || g.projects.length);
  const found = groups.flatMap((g) => g.projects);
  const known = new Set(folders?.map((f) => f.id));

  const projectRow = (p: ProjectSummary) => {
    const name = p.name || "Untitled";
    return (
      <li key={p.id} className="plist-row">
        <button type="button" className="plist-open" disabled={cloudBusy} onClick={() => onOpen(p.id)}>
          <span className="pn">{name}</span>
          <span className="pm" title={new Date(p.updated_at).toLocaleString()}>saved by {who(p) ?? "—"} · {timeAgo(p.updated_at)}</span>
        </button>
        <select className="plist-move" value={p.folder_id ?? ""} disabled={cloudBusy || !folders}
          title="Move to folder" aria-label={`Folder of ${name}`} onChange={(e) => onMove(p.id, e.target.value || null)}>
          <option value="">Unfiled</option>
          {p.folder_id && !known.has(p.folder_id) && <option value={p.folder_id}>?</option>}
          {folders?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <button type="button" className="dup" disabled={cloudBusy} title="History — restore an earlier save" aria-label={`History of ${name}`} onClick={() => onHistory(p)}>⟲</button>
        <button type="button" className="dup" disabled={cloudBusy} title="Duplicate into a new project" aria-label={`Duplicate ${name}`} onClick={() => onDuplicate(p)}>⧉</button>
        <button type="button" className="danger" disabled={cloudBusy} title="Delete" aria-label={`Delete ${name}`} onClick={() => onDelete(p)}>✕</button>
      </li>
    );
  };

  return (
    <Modal title="Open a layout" className="projects-modal" onClose={onClose} closeOutside
      action={<button type="button" className="ghost" disabled={cloudBusy} onClick={onNewFolder}>+ New folder</button>}>
      {problem && <p className="modal-problem" role="alert">✗ {problem}</p>}
      {listsFailed && (
        <NoAnswer onRetry={onRetryLists}>
          {!projectList ? "The layouts didn't load."
            : !folders ? "The folders didn't load, so all layouts are in one list."
              : "This list may be old: the server didn't answer."}
        </NoAnswer>
      )}
      {projectList?.length !== 0 && ( // also while they load: you can type at once
        <div className="plist-search">
          <input data-focus type="search" value={typed} placeholder="Search a name, a folder or a person" aria-label="Search the layouts"
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && searching && found.length === 1 && !cloudBusy) onOpen(found[0].id); }} />
          <span role="status">{searching && projectList && `${found.length} of ${projectList.length}`}</span>
        </div>
      )}
      {!projectList ? (
        !listsFailed && <p className="muted small">Loading the layouts…</p>
      ) : projectList.length === 0 && !folders?.length ? (
        <p className="muted small">No saved layouts yet — Save one first.</p>
      ) : searching && !found.length ? (
        <p className="muted small">No layout has “{typed.trim()}” in its name, folder or person.</p>
      ) : (
        <ul className="plist folders">
          {groups.map((g) => {
            const { folder } = g;
            const open = searching || !collapsedFolders.has(g.key);
            return (
              <li key={g.key} className="folder-group">
                <div className="folder-head">
                  <button type="button" className="folder-toggle" aria-expanded={open} disabled={searching} onClick={() => onToggleFolder(g.key)}>
                    <span className="caret" aria-hidden="true">{open ? "▾" : "▸"}</span>
                    {folder ? folder.name : folders ? "Unfiled" : "All layouts"}
                    <span className="folder-count">{g.projects.length}</span>
                  </button>
                  {folder && !searching && (
                    <>
                      <button type="button" className="dup" disabled={cloudBusy} title="Rename folder" aria-label={`Rename folder ${folder.name}`} onClick={() => onRenameFolder(folder)}>✎</button>
                      <button type="button" className="danger" disabled={cloudBusy} title="Delete folder (layouts move to Unfiled)" aria-label={`Delete folder ${folder.name}`} onClick={() => onDeleteFolder(folder, g.projects.length)}>✕</button>
                    </>
                  )}
                </div>
                {open && (
                  g.projects.length
                    ? <ul className="plist folder-projects">{g.projects.map(projectRow)}</ul>
                    : <p className="folder-empty">— empty — move a layout here with its ▾</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="modal-actions"><button type="button" onClick={onClose}>Close</button></div>
    </Modal>
  );
}
