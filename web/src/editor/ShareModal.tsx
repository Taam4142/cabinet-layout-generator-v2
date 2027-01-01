/**
 * Share-link dialog for the OPEN cloud project: create the link (generates the
 * token), copy it, or revoke it (clears the token — the link dies instantly).
 * The link shows the latest SAVED version, read-only (share/ShareViewer.tsx).
 * A link that exists is never replaced: somebody outside may use it.
 *
 * With a cabinet, somebody chooses what the link shows: only the panel, or the
 * panel in its cabinet. That can be changed later, and the link stays the same.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { changeShareView, getShareLink, shareProject, unshareProject, type Answer, type ShareLink } from "../store/projectStore";
import { newShareToken, shareUrl } from "../lib/shareToken";
import NoAnswer from "../lib/NoAnswer";
import { inCabinet, type InCabinet } from "../model/cabinetPanel";
import type { LayoutModel, Library } from "../model/types";
import Modal from "./Modal";
import SheetChoice from "./SheetChoice";
import { useSheets } from "./useSheets";

interface Props {
  projectId: string;
  model: LayoutModel;
  library: Library;
  /** May this person show the cabinet? Only admins, until everything about cabinets is there. */
  canChoose: boolean;
  /** There are changes that the link doesn't show yet. */
  unsaved: boolean;
  onClose: () => void;
}

export default function ShareModal({ projectId, model, library, canChoose, unsaved, onClose }: Props) {
  const [link, setLink] = useState<Answer<ShareLink | null> | "loading">("loading");
  const [cabinet, setCabinet] = useState(true); // what is chosen in the cards
  const [changing, setChanging] = useState(false); // what an existing link shows
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const own = canChoose && inCabinet(model) ? model : null;

  const load = useCallback(() => getShareLink(projectId).then((answer) =>
    setLink((now) => answer ?? (now === "loading" ? null : now))), [projectId]);
  useEffect(() => { void load(); }, [load]);

  async function create() {
    setBusy(true);
    const now = await shareProject(projectId, { token: newShareToken(), view: own && cabinet ? "cabinet" : "panel" });
    setBusy(false);
    setProblem(now ? null : "Couldn't create the link. Try again.");
    if (now) { setLink(now); setChanging(false); }
  }
  async function change(old: ShareLink) {
    const now: ShareLink = { ...old, view: cabinet ? "cabinet" : "panel" };
    setBusy(true);
    const ok = now.view === old.view || await changeShareView(projectId, now);
    setBusy(false);
    setProblem(ok ? null : "Not changed: the server didn't answer, or somebody revoked the link meanwhile. Try again.");
    if (ok) { setLink({ value: now }); setChanging(false); } else void load();
  }
  async function revoke() {
    if (!window.confirm("Revoke this link? Anyone holding it loses access immediately.")) return;
    setBusy(true);
    const ok = await unshareProject(projectId);
    setBusy(false);
    setProblem(ok ? null : "Couldn't revoke the link, so it may still work. Try again.");
    if (ok) { setLink({ value: null }); setCopied(false); setCabinet(true); }
  }
  const field = useRef<HTMLInputElement>(null);
  async function copy(t: string) {
    try {
      await navigator.clipboard.writeText(shareUrl(t));
      setCopied(true);
      setProblem(null);
    } catch { // the browser may not allow it
      field.current?.select();
      setProblem("The browser didn't copy it. The link is marked: press Ctrl+C.");
    }
  }

  const now = link !== "loading" ? link?.value : null, choosing = link !== "loading" && link && (!now || changing) ? own : null;
  const stop = () => { setChanging(false); setProblem(null); };
  return (
    <Modal title={`Share “${model.project.name || "Untitled"}”`} className={choosing ? "export-modal" : ""} onClose={changing ? stop : onClose} closeOutside={!changing} problem={problem}
      actions={link === "loading" ? null : now && changing ? <>
        <button type="button" className="ghost" onClick={stop}>Cancel</button>
        <button type="button" disabled={busy} onClick={() => void change(now)}>{busy ? "Saving…" : "Use this"}</button>
      </> : now ? <>
        <a href={shareUrl(now.token)} target="_blank" rel="noopener noreferrer">Open it</a>
        <button type="button" className="danger" disabled={busy} onClick={revoke}>Revoke link</button>
        <button type="button" onClick={onClose}>Close</button>
      </> : link ? <>
        <button type="button" className="ghost" onClick={onClose}>Cancel</button>
        <button type="button" disabled={busy} onClick={create}>Create link</button>
      </> : <button type="button" onClick={onClose}>Close</button>}>
      {link === "loading" ? (
        <p className="muted small">Checking…</p>
      ) : !link ? (
        <NoAnswer onRetry={load}>Couldn't check if this layout has a link already.</NoAnswer>
      ) : now && changing ? (
        <p className="muted small">The link stays the same. Whoever has it sees the new choice at once.</p>
      ) : now ? (
        <>
          <p className="muted small">
            Anyone with this link can <b>view and print</b> the latest saved version — no sign-in,
            no editing, no DXF. Revoke it any time.
          </p>
          {(own || now.view === "cabinet") && (
            <div className="share-shows">
              <span>They see: <b>{now.view === "panel" ? "Panel only" : inCabinet(model) ? "Panel in cabinet" : "Panel only, because this layout has no cabinet now"}</b></span>
              {own && <button type="button" onClick={() => { setCabinet(now.view === "cabinet"); setChanging(true); }}>Change…</button>}
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <input ref={field} readOnly aria-label="Read-only link" value={shareUrl(now.token)} style={{ flex: 1 }} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copy(now.token)}>{copied ? "✓ Copied" : "Copy"}</button>
          </div>
        </>
      ) : (
        <p className="muted small">
          Create a read-only link for people outside the team (client, boss, panel shop): they see
          the latest saved version and can download the PDF/PNG sheets — nothing else.
        </p>
      )}
      {choosing && <Choice model={choosing} library={library} cabinet={cabinet} onChange={setCabinet} />}
      {unsaved && link !== "loading" && link && <p className="share-unsaved">You have changes that are not saved. The link shows them after you press Save.</p>}
    </Modal>
  );
}

function Choice({ model, library, cabinet, onChange }: { model: InCabinet; library: Library; cabinet: boolean; onChange: (cabinet: boolean) => void }) {
  const sheets = useSheets(model, library, "A3");
  return (
    <>
      <h4 className="share-what">What do they see?</h4>
      <SheetChoice sheets={sheets} cabinet={cabinet} onChange={onChange} panelSays="The panel and its parts. The cabinet is not sent." />
      {cabinet && sheets.bomSays && <p className="modal-note bad">{sheets.bomSays}</p>}
      {cabinet && sheets.both?.missing.map((text) => <p key={text} className="modal-note bad">{text}</p>)}
    </>
  );
}
