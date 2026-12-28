/**
 * Read-only share-link viewer (Phase 3): rendered instead of the app when the URL
 * carries ?share=<token>. Anonymous — fetches the layout through the exact-token
 * RPC, renders it with THE renderer (toSvg, so it matches the editor and exports
 * exactly), and offers the in-browser PDF/PNG sheet downloads. No editing, no
 * DXF, no service dependency.
 *
 * Layout: a slim header bar + a full-window pan/zoom drawing surface
 * (DrawingViewport), so a large plate is readable down to its part tags and the
 * page works on phones (pinch / drag).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { loadSharedProject, type SharedProject } from "../store/projectStore";
import NoAnswer from "../lib/NoAnswer";
import { useTabTitle } from "../lib/tabTitle";
import { why } from "../lib/why";
import { cloudEnabled } from "../lib/supabaseClient";
import { contentHeight, contentWidth, renderToSvg } from "../render/toSvg";
import { svgUrl } from "../render/embedSvg";
import { marks } from "../model/marks";
import { downloadPdf, downloadPng, downloadBomPdf } from "../export/inBrowser";
import type { Paper } from "../render/page";
import { timeAgo } from "../lib/timeAgo";
import DrawingViewport from "./DrawingViewport";
import "./share.css";

type State =
  | { kind: "loading" }
  | { kind: "no_answer" }
  | { kind: "invalid" }
  | ({ kind: "ready" } & SharedProject);

export default function ShareViewer({ token }: { token: string }) {
  // no cloud configured → a share token can never resolve
  const [state, setState] = useState<State>(cloudEnabled ? { kind: "loading" } : { kind: "invalid" });
  const [paper, setPaper] = useState<Paper>("A3");
  const [busy, setBusy] = useState(""); // what is being made
  const [problem, setProblem] = useState("");

  const load = useCallback(() => loadSharedProject(token).then((answer) => setState((now) =>
    answer?.value ? { kind: "ready", ...answer.value }
      : answer ? { kind: "invalid" }
        : now.kind === "loading" ? { kind: "no_answer" } : now)), [token]);
  useEffect(() => { if (cloudEnabled) void load(); }, [load]);
  useTabTitle(state.kind === "ready" ? state.name : "");

  // Render the drawing ONCE per loaded layout — not on every zoom/pan/paper/busy
  // re-render (a big plate is a large SVG to build + encode). Shown via an <img>
  // data URI so shared content can never execute anything in this page (defence
  // in depth on top of embedSvg's sanitizer).
  const drawing = useMemo(() => {
    if (state.kind !== "ready") return null;
    const { model, library } = state;
    return {
      src: svgUrl(renderToSvg(model, library, { unitsPerMm: 1 })),
      content: { w: contentWidth(model), h: contentHeight(model, library) },
      incomplete: marks(model, library).length > 0,
    };
  }, [state]);

  if (state.kind === "loading") return <div className="shared-message"><p>Loading shared layout…</p></div>;
  if (state.kind === "no_answer") {
    return (
      <div className="shared-message">
        <h2>The drawing didn't load</h2>
        <NoAnswer onRetry={load}>The server didn't answer. Check your internet connection.</NoAnswer>
      </div>
    );
  }
  if (state.kind === "invalid" || !drawing) {
    return (
      <div className="shared-message">
        <h2>This link isn't valid</h2>
        <p>The share link is wrong, or it was revoked by the project's team.</p>
      </div>
    );
  }

  const { name, model, library, updatedAt } = state;
  const make = async (what: string, work: () => Promise<void>) => {
    setBusy(what);
    setProblem("");
    try { await work(); }
    catch (e) { setProblem(`The ${what} was not made. ${why(e)}`); }
    finally { setBusy(""); }
  };

  return (
    <div className="shared">
      <header>
        <div className="what">
          <h2>{name || "Untitled"}</h2>
          read-only shared view · {model.plate.width_mm}×{model.plate.height_mm} mm · saved {timeAgo(updatedAt)}
          {drawing.incomplete && (
            <div role="note" className="incomplete">
              ⚠ Not complete: something is missing in this drawing. See the red boxes.
            </div>
          )}
        </div>
        <span className="downloads">
          <label>Paper{" "}
            <select value={paper} onChange={(e) => setPaper(e.target.value as Paper)}>
              <option value="A4">A4</option><option value="A3">A3</option>
            </select>
          </label>
          {([["PDF", downloadPdf], ["PNG", downloadPng], ["BOM PDF", downloadBomPdf]] as const).map(([what, download]) => (
            <button key={what} type="button" disabled={!!busy} onClick={() => make(what, () => download(model, library, paper))}>
              {busy === what ? "Making…" : what}
            </button>
          ))}
        </span>
        {problem && <p role="alert" className="problem">✗ {problem}</p>}
      </header>
      <DrawingViewport src={drawing.src} content={drawing.content} alt={`Layout drawing: ${name || "Untitled"}`} />
      <footer>
        <img src="/favicon.svg" width={16} height={16} alt="" />
        Shared from Cabinet Layout Generator — this link always shows the latest saved version.
        Scroll or pinch to zoom · drag to pan · double-click to zoom in
      </footer>
    </div>
  );
}
