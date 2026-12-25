/**
 * Client for the ezdxf service (the ONLY thing that talks to it).
 *
 * The browser never parses/builds DXF itself (SKILL.md §2). Export POSTs the
 * JSON model + library to the service and downloads the assembled .dxf. The
 * service is on a free host that sleeps on idle, so the first call after idle is
 * slow — callers surface a "waking service…" state.
 */
import type { LayoutModel, Library } from "../model/types";
import { accessToken } from "../lib/supabaseClient";
import { buildBom, itemNo } from "../model/bom";
import { sizeUnconfirmed } from "../model/confirm";
import { marks } from "../model/marks";
import { fileStem } from "../model/filename";

/** Bearer header when signed in; empty when offline/local (service is open then). */
async function authHeader(): Promise<Record<string, string>> {
  const token = await accessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Default to 127.0.0.1 (not "localhost") so the browser doesn't resolve to IPv6
// ::1 while uvicorn listens on IPv4 — a common local-dev "Failed to fetch".
const BASE: string =
  (import.meta.env.VITE_DXF_SERVICE_URL as string | undefined) ?? "http://127.0.0.1:8000";

/** 1:1 or 1:100 — the DXF scale chooser (brief §6). */
export type DxfScale = "1:1" | "1:100";
const SCALE_FACTOR: Record<DxfScale, number> = { "1:1": 1.0, "1:100": 0.01 };

export interface UploadResult {
  ok: boolean;
  block_ref: string;
  width_mm: number;
  height_mm: number;
  /** Rail datum from the DXF origin (distance from top); null → default to centre. */
  rail_offset_mm: number | null;
  rail_from_origin: boolean;
  units: string;
  units_confirmed: boolean;
  svg: string;
  confirm_message: string;
}

/** A clear message when the service can't be reached at all (vs an HTTP error). */
const UNREACHABLE = `Can't reach the ezdxf service at ${BASE}. Is it running? ` +
  `DXF upload/export need it (start it on port 8000); PDF/PNG/SVG work without it.`;

/** fetch that turns a network/CORS failure into an actionable error. */
async function serviceFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${BASE}${path}`, init);
  } catch {
    throw new Error(UNREACHABLE);
  }
}

/** Pull FastAPI's `{ "detail": "…" }` message out, so the user sees the clean text
 *  (e.g. "re-upload that part") instead of raw JSON. Falls back to the body. */
async function errorDetail(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text) as { detail?: unknown };
    if (typeof j.detail === "string") return j.detail;
  } catch {
    /* not JSON — use the raw text */
  }
  return text;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Assemble + download a .dxf for the given model. Throws on failure. */
export async function exportDxf(
  model: LayoutModel,
  library: Library,
  scale: DxfScale,
): Promise<void> {
  // The service only needs size + source + block_ref; drop the (large) inline SVG.
  const leanLibrary = Object.fromEntries(
    Object.entries(library).map(([k, v]) => {
      const { svg_ref: _omit, ...rest } = v as { svg_ref?: string };
      return [k, { ...rest, confirm: sizeUnconfirmed(v) }]; // one rule decides what is drawn dashed
    }),
  );
  // The BOM aggregation is the tested TS core (single source of truth); the service
  // only lays these rows out on its BOM layout tab (never re-counts). itemNo() gives
  // the same collapsed ITEM NO. string the on-screen table + CSV use.
  const bom = buildBom(model, library).rows.map((r) => ({
    item_no: itemNo(r),
    description: r.description,
    manufacturer: r.manufacturer,
    model: r.model,
    qty: r.qty,
    confirm: r.confirm,
  }));
  const res = await serviceFetch(`/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    // what can't be drawn: the service only draws these red boxes, it doesn't work them out again
    body: JSON.stringify({ model, library: leanLibrary, scale: SCALE_FACTOR[scale], bom, marks: marks(model, library) }),
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status}). ${await errorDetail(res)}`.trim());
  }
  const blob = await res.blob();
  triggerDownload(blob, `${fileStem(model.project.name)}.dxf`);
}

/** Download a retained equipment DXF by block ref (for the portable bundle). */
export async function fetchBlock(blockRef: string): Promise<Blob> {
  const res = await serviceFetch(`/block/${encodeURIComponent(blockRef)}`, {
    method: "GET",
    headers: await authHeader(),
  });
  if (!res.ok) {
    throw new Error(`Couldn't fetch part "${blockRef}" (${res.status}). ${await errorDetail(res)}`.trim());
  }
  return res.blob();
}

/** Upload an equipment DXF → measured size + SVG + retained block. */
export async function uploadDxf(file: File): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file);
  const res = await serviceFetch(`/upload`, { method: "POST", body: form, headers: await authHeader() });
  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}). ${await errorDetail(res)}`.trim());
  }
  return (await res.json()) as UploadResult;
}

/** Quick liveness check (used to show "waking service…" proactively). */
export async function ping(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}
