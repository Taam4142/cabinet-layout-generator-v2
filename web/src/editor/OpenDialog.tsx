/**
 * The "Open a layout" modal: cloud projects grouped by folder (newest activity
 * first), with move/history/duplicate/delete per row and folder management.
 * Extracted verbatim from App.tsx (ROADMAP #8) — view only; state + handlers live
 * in useCloudProjects and arrive as props.
 */
import type { ProjectSummary, Folder } from "../store/projectStore";
import { timeAgo } from "../lib/timeAgo";
import NoAnswer from "../lib/NoAnswer";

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
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal projects-modal" onClick={(e) => e.stopPropagation()}>
        <div className="projects-head">
          <h3>Open a layout</h3>
          <button type="button" className="ghost" disabled={cloudBusy} onClick={onNewFolder}>+ New folder</button>
        </div>
        {problem && <p className="modal-problem" role="alert">✗ {problem}</p>}
        {listsFailed && (
          <NoAnswer onRetry={onRetryLists}>
            {!projectList ? "The layouts didn't load."
              : !folders ? "The folders didn't load, so all layouts are in one list."
                : "This list may be old: the server didn't answer."}
          </NoAnswer>
        )}
        {!projectList ? (
          !listsFailed && <p className="muted small">Loading the layouts…</p>
        ) : projectList.length === 0 && !folders?.length ? (
          <p className="muted small">No saved layouts yet — Save one first.</p>
        ) : (() => {
          // group by folder; a group's "activity" = its newest layout (folders empty → own updated_at).
          // A layout in a folder that isn't in the list must not disappear: it counts as unfiled.
          const known = new Set(folders?.map((f) => f.id));
          const byFolder = new Map<string | null, ProjectSummary[]>();
          for (const p of projectList) {
            const key = p.folder_id && known.has(p.folder_id) ? p.folder_id : null;
            const arr = byFolder.get(key) ?? [];
            arr.push(p); byFolder.set(key, arr);
          }
          const groups = (folders ?? []).map((f) => {
            const ps = byFolder.get(f.id) ?? [];
            return { key: f.id, folder: f, projects: ps,
              activity: ps.length ? +new Date(ps[0].updated_at) : +new Date(f.updated_at) };
          });
          const loose = byFolder.get(null) ?? [];
          if (loose.length) groups.push({ key: "__unfiled__", folder: null as unknown as Folder, projects: loose, activity: +new Date(loose[0].updated_at) });
          groups.sort((a, b) => b.activity - a.activity);

          const projectRow = (p: ProjectSummary) => (
            <li key={p.id} className="plist-row">
              <button type="button" className="plist-open" disabled={cloudBusy} onClick={() => onOpen(p.id)}>
                <span className="pn">{p.name || "Untitled"}</span>
                <span className="pm" title={new Date(p.updated_at).toLocaleString()}>saved by {p.updated_by_name ?? p.owner_name ?? "—"} · {timeAgo(p.updated_at)}</span>
              </button>
              <select className="plist-move" value={p.folder_id ?? ""} disabled={cloudBusy || !folders}
                title="Move to folder" onChange={(e) => onMove(p.id, e.target.value || null)}>
                <option value="">Unfiled</option>
                {p.folder_id && !known.has(p.folder_id) && <option value={p.folder_id}>?</option>}
                {folders?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <button type="button" className="dup" disabled={cloudBusy} title="History — restore an earlier save" onClick={() => onHistory(p)}>⟲</button>
              <button type="button" className="dup" disabled={cloudBusy} title="Duplicate into a new project" onClick={() => onDuplicate(p)}>⧉</button>
              <button type="button" className="danger" disabled={cloudBusy} title="Delete" onClick={() => onDelete(p)}>✕</button>
            </li>
          );

          return (
            <ul className="plist folders">
              {groups.map((g) => {
                const collapsed = collapsedFolders.has(g.key);
                return (
                  <li key={g.key} className="folder-group">
                    <div className="folder-head">
                      <button type="button" className="folder-toggle" onClick={() => onToggleFolder(g.key)}>
                        <span className="caret">{collapsed ? "▸" : "▾"}</span>
                        {g.folder ? g.folder.name : folders ? "Unfiled" : "All layouts"}
                        <span className="folder-count">{g.projects.length}</span>
                      </button>
                      {g.folder && (
                        <>
                          <button type="button" className="dup" disabled={cloudBusy} title="Rename folder" onClick={() => onRenameFolder(g.folder)}>✎</button>
                          <button type="button" className="danger" disabled={cloudBusy} title="Delete folder (layouts move to Unfiled)" onClick={() => onDeleteFolder(g.folder, g.projects.length)}>✕</button>
                        </>
                      )}
                    </div>
                    {!collapsed && (
                      g.projects.length
                        ? <ul className="plist folder-projects">{g.projects.map(projectRow)}</ul>
                        : <p className="folder-empty">— empty — move a layout here with its ▾</p>
                    )}
                  </li>
                );
              })}
            </ul>
          );
        })()}
        <div className="modal-actions"><button type="button" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
