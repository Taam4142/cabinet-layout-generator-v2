/**
 * Client for the ezdxf service (the ONLY thing that talks to it).
 *
 * The browser never parses/builds DXF itself (SKILL.md §2). Export POSTs the
 * JSON model + library to the service and downloads the assembled .dxf. The
 * service is on a free host that sleeps on idle, so the first call after idle is
 * slow — callers surface a "waking service…" state.
 */
import type { CabinetDrawing } from "../model/cabinetFinder";
import { isSide } from "../model/cabinetSides";
import type { LayoutModel, Library } from "../model/types";
import { accessToken } from "../lib/supabaseClient";
import { buildBom, itemNo } from "../model/bom";
import { withCabinet } from "../model/cabinetPanel";
import { sizeUnconfirmed } from "../model/confirm";
import { marks } from "../model/marks";
import { railLines, tagsBeside } from "../model/rails";
import { fileStem } from "../model/filename";
import { Plain, SIGN_IN_AGAIN } from "../lib/why";
import type { CabinetDxf } from "../render/cabinetDxf";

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
  /** what the file says it is drawn in: "mm", "inches", …, "not given" */
  units: string;
  units_confirmed: boolean;
  svg: string;
  confirm_message: string;
}

const NO_SERVICE = /127\.0\.0\.1|localhost/.test(BASE)
  ? `The DXF service on this computer isn't running (${BASE}).`
  : "The DXF service didn't answer. It sleeps when nobody uses it, so try again in a minute. PDF, PNG and SVG work without it.";

/** The service answered, and said no to just this file or drawing. (Else the next one would fail, too.) */
export class Refused extends Plain {}
const TO_THE_PERSON = [401, 403]; // it said no, but not to the file: not signed in, not on the access list

/** What the service's "no" means for the person who asked. Its own texts are written for people when the request was
 *  the reason (4xx); a host in front of it may answer with a whole web page, and nobody wants to read that. */
export function refusal(status: number, body: string): string {
  let detail = "";
  try {
    const d = (JSON.parse(body) as { detail?: unknown }).detail;
    if (typeof d === "string") detail = d;
  } catch { /* not from the service itself */ }
  if (status === 401) {
    return /expired|missing/i.test(detail) ? SIGN_IN_AGAIN : `The DXF service doesn't accept your sign-in. Show the admin this: ${detail || status}`;
  }
  if (detail && status < 500) return detail;
  return `The DXF service has a problem. Try again in a minute. If that doesn't help, show the admin this: ${detail || `status ${status}`}`;
}

/** Ask the service. Everything but a good answer is thrown, in words for people. */
async function ask(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new Plain(NO_SERVICE);
  }
  if (!res.ok) {
    const words = refusal(res.status, await res.text().catch(() => ""));
    throw res.status < 500 && !TO_THE_PERSON.includes(res.status) ? new Refused(words) : new Plain(words);
  }
  return res;
}

/** The service knows a part only by the id of its file: put in the name that people see. */
export function withPartName(message: string, library: Library): string {
  const part = Object.values(library).find((i) => i.source === "dxf" && !!i.block_ref && message.includes(`(block ${i.block_ref})`));
  return part?.source === "dxf" ? message.replace(`a part (block ${part.block_ref})`, `"${part.name}"`) : message;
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

/** What the service gets for a .dxf. `cabinet`: the panel in its cabinet, always in real size. */
export function dxfRequest(model: LayoutModel, library: Library, scale: DxfScale, cabinet?: CabinetDxf) {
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
  const bom = buildBom(cabinet ? model : withCabinet(model, null), library).rows.map((r) => ({
    item_no: itemNo(r),
    description: r.description,
    manufacturer: r.manufacturer,
    model: r.model,
    qty: r.qty,
    confirm: r.confirm,
  }));
  // what can't be drawn: the service only draws these red boxes, it doesn't work them out again. The same goes for what people see of the DIN rails,
  // and for which tags stand at the left of their parts
  const rails = railLines(model, library).map((r) => r.path).join(" "), beside = [...tagsBeside(model, library)];
  return { model, library: leanLibrary, scale: SCALE_FACTOR[scale], bom, marks: marks(model, library), ...(rails && { rails }), ...(beside.length && { beside }), ...(cabinet && { cabinet }) };
}

/** Assemble + download a .dxf for the given model. Throws on failure. */
export async function exportDxf(model: LayoutModel, library: Library, scale: DxfScale, cabinet?: CabinetDxf): Promise<void> {
  const request = dxfRequest(model, library, scale, cabinet);
  const res = await ask(`/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(request),
  }).catch((e: Plain) => { throw new Plain(withPartName(e.message, library)); });
  const blob = await res.blob();
  // an older service draws only what it knows, and says nothing about the rest. The names are those in service/dxf_in_cabinet.py
  const file = cabinet || request.rails ? await blob.text() : "", has = (side: boolean) => !!cabinet?.views.some((v) => v.door && isSide(v.view) === side);
  const missing = ([[!!cabinet, "CABINET_FRONT", "the cabinet"], [has(false), "DOOR_PARTS", "the parts on the doors"], [has(true), "SIDE_PARTS", "the fans and filters"], [!!request.rails, "DIN_RAIL", "the DIN rails"]] as const)
    .find(([there, name]) => there && !file.includes(name))?.[2];
  if (missing) throw new Plain(`The DXF service can't draw ${missing} yet: its new version is still starting. Try again in a few minutes.`);
  triggerDownload(blob, `${fileStem(model.project.name)}.dxf`);
}

/** Download the DXF of an uploaded part (for the portable bundle). */
export async function fetchBlock(part: { name: string; block_ref: string }): Promise<Blob> {
  const res = await ask(`/block/${encodeURIComponent(part.block_ref)}`, { headers: await authHeader() })
    .catch((e: Plain) => { throw new Plain(`"${part.name}": ${e.message}`); });
  return res.blob();
}

/** Upload an equipment DXF → measured size + SVG + retained block. `toMm` = how many mm one unit of the drawing is;
 *  the service keeps the part in real mm then. */
export async function uploadDxf(file: File, toMm = 1): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file);
  if (toMm !== 1) form.append("to_mm", String(toMm));
  const res = await ask(`/upload`, { method: "POST", body: form, headers: await authHeader() });
  const result = (await res.json()) as UploadResult;
  if (toMm !== 1 && !result.units_confirmed) throw new Plain("The DXF service can't convert yet: its new version is still starting. Try again in a few minutes.");
  return result;
}

/** The drawing of a cabinet as it is: its lines, texts and dimensions. What is what in it, the web finds (cabinetFinder.ts). */
export async function readCabinet(file: File): Promise<CabinetDrawing> {
  const form = new FormData();
  form.append("file", file);
  const res = await ask(`/cabinet`, { method: "POST", body: form, headers: await authHeader() });
  return (await res.json()) as CabinetDrawing;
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
