/**
 * The top bar, in two rows that never get higher: above, what is open and how it is going; below, the tools. What has
 * no room is in a menu (Menu.tsx), so a message or a long name never moves the drawing. View only: all state stays in
 * App / useCloudProjects and arrives as props.
 */
import type { LayoutModel } from "../model/types";
import type { useAuth } from "../auth/AuthContext";
import { cloudEnabled } from "../lib/supabaseClient";
import { timeAgo } from "../lib/timeAgo";
import type { ExportFile } from "./ExportModal";
import Menu from "./Menu";
import TextInput from "./TextInput";
import type { DxfScale } from "../service/dxfClient";
import type { Paper } from "../render/page";
import type { Status } from "../store/useCloudProjects";
import type { RowVersion } from "../store/projectStore";
import { BACKUP_ACTIONS_URL, type BackupHealth } from "../lib/backupHealth";

interface Props {
  model: LayoutModel;
  auth: ReturnType<typeof useAuth>;
  ready: boolean;
  dirty: boolean;
  status: Status;
  onCloseMessage: () => void;
  busy: boolean;
  /** how many mistakes the layout has; the button leads to the list */
  mistakes: number;
  onMistakes: () => void;
  lastSaved: RowVersion | null;
  /** a cloud request is running: New, Open and Save wait, so its answer finds the same layout */
  cloudBusy: boolean;
  svc: "checking" | "online" | "offline";
  /** admin-only backup-age chip; null = don't show (members, no cloud) */
  backup: BackupHealth | null;
  /** the list of cabinets, for admins only; null = don't show */
  onCabinets: (() => void) | null;
  dxfScale: DxfScale;
  paper: Paper;
  /** px per mm; null = there is no drawing */
  zoom: number | null;
  alignEnabled: boolean;
  /** what can be aligned in the drawing that is open, null = nothing */
  align: keyof typeof ALIGN | null;
  canUndo: boolean;
  canRedo: boolean;
  onRename: (name: string) => void;
  onNew: () => void;
  onOpenProjects: () => void;
  onSave: () => void;
  onSignOut: () => void;
  onDuplicate: () => void;
  onDownload: () => void;
  onOpenFile: () => void;
  onBundle: () => void;
  /** null = no cloud project open (Share disabled until first Save) */
  shareableId: string | null;
  onShare: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoom: (factor: number) => void;
  onFit: () => void;
  onAlign: (on: boolean) => void;
  onCheckSvc: () => void;
  onDxfScale: (s: DxfScale) => void;
  onPaper: (p: Paper) => void;
  onDrawing: (file: ExportFile) => void;
  onBom: () => void;
}

const ALIGN = {
  panel: "Snap a dragged part adjacent to its neighbour with the 0.1mm gap, aligned to the rail centerline",
  doors: "Snap a dragged part to the line of others, to their distance, into its hole, or to the middle of the door",
};

export default function Toolbar({
  model, auth, ready, dirty, status, onCloseMessage, busy, mistakes, onMistakes, lastSaved, cloudBusy, svc, backup, onCabinets, dxfScale, paper,
  zoom, alignEnabled, align, canUndo, canRedo,
  onRename, onNew, onOpenProjects, onSave, onSignOut, onDuplicate, onDownload, onOpenFile, onBundle, shareableId, onShare,
  onUndo, onRedo, onZoom, onFit, onAlign, onCheckSvc, onDxfScale, onPaper,
  onDrawing, onBom,
}: Props) {
  return (
    <header className="topbar">
      <div className={onCabinets ? "bar admin" : "bar"}>
        <strong className="appname"><img src="/favicon.svg" width={24} height={24} alt="" />Cabinet Layout Generator</strong>
        <span className="projname-field" title="Click to rename this project">
          <span className="projname-ico" aria-hidden="true">✎</span>
          <TextInput className="projname" value={model.project.name} placeholder="Untitled project"
            onCommit={onRename} aria-label="Project name" />
        </span>
        <span className="about muted">
          {model.plate.width_mm}×{model.plate.height_mm} mm
          {lastSaved && (
            <span title={`Last saved ${new Date(lastSaved.updatedAt).toLocaleString()}`}>
              {" "}· saved by {lastSaved.updatedByName || "—"} {timeAgo(lastSaved.updatedAt)}
            </span>
          )}
        </span>

        <span className="state">
          {mistakes > 0 && (
            <button type="button" className="mistakes" onClick={onMistakes}
              title="What can't be drawn has a red box on the drawing. Click for the list.">
              ⚠ {mistakes} mistake{mistakes > 1 ? "s" : ""}
            </button>
          )}
          {status.kind === "busy" && <span className="status" title={status.label}>… {status.label}</span>}
          {status.kind === "done" && <span className="status ok">✓ {status.label}</span>}
          {dirty && (
            <span className="status dirty" title={cloudEnabled
              ? "Your team doesn't have these changes yet. Save stores them; ⬇ only makes a file on this computer."
              : "These changes are not in a file yet. ⬇ saves them."}>● unsaved</span>
          )}
          <button type="button" className={`svc svc-${svc}`} onClick={onCheckSvc}
            title={
              svc === "online" ? "Works: you can upload and export DXF. Click to check again."
                : svc === "offline" ? "It doesn't answer: no upload and no Export DXF now. PDF, PNG and SVG work. Click to check again."
                  : "Asking the service…"
            }>
            <span className="dot" /> DXF service: {svc}
          </button>
        </span>

        <Menu label="More" below={onCabinets ? 1020 : 900}>
          {backup && (
            <a className={`bk bk-${backup.level}`} href={BACKUP_ACTIONS_URL} target="_blank" rel="noopener noreferrer"
              title={`${backup.detail}\n\n(Admins only.)`}>
              <span className="dot" /> {backup.label}
            </a>
          )}
          {onCabinets && <button type="button" className="ghost" title="The cabinets of the team: look, add, edit, delete (admins only)" onClick={onCabinets}>Cabinets…</button>}
          <button type="button" className="ghost" title="How to use this tool (opens in a new tab)"
            onClick={() => window.open("/guide.html", "_blank", "noopener")}>? Guide</button>
          {cloudEnabled && ready && auth.profile ? (
            <>
              <span className="acct" title={[auth.profile.display_name, auth.email].filter(Boolean).join("\n")}>{auth.profile.display_name || auth.email}</span>
              <button type="button" className="ghost" onClick={onSignOut}>Sign out</button>
            </>
          ) : !cloudEnabled ? (
            <span className="acct" title="Cloud sign-in not configured — running locally">Local mode</span>
          ) : (
            <span className="acct" role="status" title="Saved layouts and shared parts come back by themselves when the server answers. Until then: ⬇ saves the layout as a file, ⬆ opens one.">No server</span>
          )}
        </Menu>
      </div>

      <div className="toolbar">
        <span className="group">
          <button type="button" title="New layout" disabled={cloudBusy} onClick={onNew}>New</button>
          {ready && <button type="button" title="Open a saved layout" disabled={cloudBusy} onClick={onOpenProjects}>Open…</button>}
          {ready && <button type="button" title="Save to the cloud (Ctrl+S)" disabled={cloudBusy} onClick={onSave}>Save</button>}
          {ready && (
            <button type="button" className="ghost" disabled={!shareableId || cloudBusy}
              title={shareableId
                ? "Share a read-only link (view + PDF/PNG of the latest saved version)"
                : "Save the project to the cloud first, then share a read-only link"}
              onClick={onShare}>Share</button>
          )}
        </span>
        <Menu label="File" below={1400}>
          {ready && <button type="button" className="ghost" title="Save the current layout as a new project (a copy) and switch to it" disabled={cloudBusy} onClick={onDuplicate}>Duplicate</button>}
          <button type="button" className="ghost" title="Download layout as JSON" aria-label="Download as a file" onClick={onDownload}>⬇<span className="in-list">Download as a file</span></button>
          <button type="button" className="ghost" title="Open a layout JSON file" aria-label="Open a file" disabled={cloudBusy} onClick={onOpenFile}>⬆<span className="in-list">Open a file</span></button>
          <button type="button" className="ghost" disabled={busy}
            title="Portable bundle: one ZIP with the layout JSON + every placed equipment DXF (nothing trapped in the cloud). Needs the DXF service for uploaded parts."
            onClick={onBundle}>Bundle<span className="in-list">(ZIP with all part drawings)</span></button>
        </Menu>
        <span className="group">
          <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">↷</button>
        </span>
        <span className="group">
          <button type="button" className="icon" title="Zoom out" aria-label="Zoom out" disabled={!zoom} onClick={() => onZoom(1 / 1.25)}>−</button>
          <span className="zoompct" title="Current zoom">{zoom ? `${Math.round(zoom * 100)}%` : "–"}</span>
          <button type="button" className="icon" title="Zoom in" aria-label="Zoom in" disabled={!zoom} onClick={() => onZoom(1.25)}>+</button>
          <button type="button" className="ghost" title="Fit to view" disabled={!zoom} onClick={onFit}>Fit</button>
          <label className="field align" title={ALIGN[align ?? "panel"]}>
            <input type="checkbox" checked={alignEnabled} disabled={!align} onChange={(e) => onAlign(e.target.checked)} />
            Align
          </label>
        </span>
        <span className="right" />
        <Menu label="Export" below={1240}>
          <label className="field">DXF
            <select value={dxfScale} onChange={(e) => onDxfScale(e.target.value as DxfScale)}>
              <option value="1:1">1:1</option><option value="1:100">1:100</option>
            </select>
          </label>
          <button type="button" disabled={busy} onClick={() => onDrawing("DXF")}>Export DXF</button>
          <label className="field">Paper
            <select value={paper} onChange={(e) => onPaper(e.target.value as Paper)}>
              <option value="A4">A4</option><option value="A3">A3</option>
            </select>
          </label>
          {(["PDF", "PNG", "SVG"] as const).map((file) => (
            <button key={file} type="button" className="ghost" disabled={busy} onClick={() => onDrawing(file)}>{file}</button>
          ))}
        </Menu>
        <span className="group">
          <button type="button" className="ghost" title="Bill of Materials — counts the placed parts; for Excel, as CSV or PDF" onClick={onBom}>BOM</button>
        </span>
      </div>

      {/* over the drawing, so that nothing moves and nothing is cut off */}
      {status.kind === "error" && (
        <p className="notice" role="alert">
          <span>✗ {status.message}</span>
          <button type="button" title="Close" aria-label="Close this message" onClick={onCloseMessage}>✕</button>
        </p>
      )}
    </header>
  );
}
