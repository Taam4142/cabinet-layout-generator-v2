/**
 * Cloud persistence for layouts (Supabase `projects` table). Each layout is stored
 * as one `jsonb` blob (anti-lock-in). All functions no-op/return empty when cloud
 * isn't configured — callers fall back to the local-file path (localFile.ts).
 */
import { supabase } from "../lib/supabaseClient";
import { allRows } from "./allRows";
import { changed } from "./changed";
import { why } from "../lib/why";
import { rowToItem, type LibraryRow } from "./libraryStore";
import { storeCabinet } from "./cabinetStore";
import { cabinetDamage, readPictures } from "../model/cabinet";
import { withCabinet } from "../model/cabinetPanel";
import { SEED_LIBRARY } from "../model/library";
import { usedKeys } from "../model/resolve";
import type { CabinetPictures, LayoutDoc, LayoutModel, Library } from "../model/types";

/** What a read brings when "there is none" is possible too. null = no answer from the server, and then
 *  nobody may say "there is none". (Lists do the same: null is no answer, [] is an empty list.) */
export type Answer<T> = { value: T } | null;

/**
 * The library items a project must carry itself: everything that's neither in the
 * static seed nor in the shared catalog (i.e. custom parts + project-local uploads).
 * Shared parts come from `library_items` on load, so they're not duplicated here.
 */
export function projectLocal(library: Library, sharedKeys: ReadonlySet<string>): Library {
  return Object.fromEntries(
    Object.entries(library).filter(([k]) => !(k in SEED_LIBRARY) && !sharedKeys.has(k)),
  );
}

/** What a save would store, as text. "Unsaved" = this differs from the text at the last save / open / new. */
export const snapshotOf = (d: LayoutDoc, sharedKeys: ReadonlySet<string>): string =>
  JSON.stringify({ m: d.model, l: projectLocal(d.parts, sharedKeys) });

/**
 * Project-local library for saving, minus **orphaned per-instance items** — the
 * `label_plate`/`custom` parts minted at placement that nothing references any
 * more (they accumulate forever otherwise; RISK_REVIEW R6). Uploaded DXF parts are
 * always kept, even unplaced, so an upload-then-save-before-placing never loses them.
 */
export function cleanProjectLocal(model: LayoutModel, library: Library, sharedKeys: ReadonlySet<string>): Library {
  const used = usedKeys(model);
  return Object.fromEntries(
    Object.entries(projectLocal(library, sharedKeys)).filter(([k, it]) => {
      const perInstance = it.source === "rect" && (it.label_plate === true || it.custom === true);
      return !perInstance || used.has(k);
    }),
  );
}

export interface ProjectSummary {
  id: string;
  name: string;
  panel_tag: string;
  rev: string;
  updated_at: string;
  owner_id: string | null; // who made it: only they or an admin may delete it
  owner_name: string | null;
  updated_by_name: string | null; // who saved it last (multi-user safety)
  folder_id: string | null;       // grouping folder (null = Unfiled)
}

export interface Folder {
  id: string;
  name: string;
  owner: string; // who made it: only they or an admin may delete it
  created_at: string;
  updated_at: string;
}

/** A saved version of a layout: who stored it and when. The time stamp is its identity (stale-save guard). */
export interface RowVersion {
  updatedAt: string;
  updatedByName: string | null;
}

/** The saved layout (cloud row) that is open in the editor. */
export interface OpenRow {
  id: string;
  folderId: string | null;
  /** The saved version this work started from; null = unknown, then Save asks before it overwrites. */
  base: RowVersion | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A PostgREST embed can come back as an object or a 1-element array; flatten it. */
type Person = { id?: string; display_name: string | null };
type Embed = Person | Person[] | null;
const person = (e: Embed): Person | null | undefined => (Array.isArray(e) ? e[0] : e);
const embedName = (e: Embed): string | null => person(e)?.display_name ?? null;

interface RawSummary {
  id: string;
  name: string;
  panel_tag: string;
  rev: string;
  updated_at: string;
  folder_id: string | null;
  owner: Embed;
  updater: Embed;
}

/** The team's saved layouts (shared), newest first. null = no answer. */
export async function listProjects(): Promise<ProjectSummary[] | null> {
  if (!supabase) return [];
  const table = supabase.from("projects");
  const rows = await allRows<RawSummary>((from, to) => table
    .select("id,name,panel_tag,rev,updated_at,folder_id,owner:profiles!projects_owner_fkey(id,display_name),updater:profiles!projects_updated_by_fkey(display_name)", { count: "exact" })
    .order("updated_at", { ascending: false }).order("id").range(from, to));
  return rows && rows.map((r) => ({
    id: r.id, name: r.name, panel_tag: r.panel_tag, rev: r.rev, updated_at: r.updated_at,
    folder_id: r.folder_id ?? null, owner_id: person(r.owner)?.id ?? null, owner_name: embedName(r.owner), updated_by_name: embedName(r.updater),
  }));
}

/** Is there a layout with this name? Only a hint for people, so no answer is a no. */
export async function nameInUse(name: string): Promise<boolean> {
  if (!supabase || !name.trim()) return false;
  const { data } = await supabase.from("projects").select("id").eq("name", name.trim()).limit(1);
  return !!data?.length;
}

/** The team's folders (shared). null = no answer. */
export async function listFolders(): Promise<Folder[] | null> {
  if (!supabase) return [];
  const table = supabase.from("folders");
  return allRows<Folder>((from, to) => table
    .select("id,name,owner,created_at,updated_at", { count: "exact" }).order("id").range(from, to));
}

/** Create a folder; returns its id (or null on failure). */
export async function createFolder(name: string, userId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("folders").insert({ name, owner: userId }).select("id").single();
  return error ? null : (data as { id: string }).id;
}

export async function renameFolder(id: string, name: string): Promise<boolean> {
  if (!supabase) return false;
  return changed(supabase.from("folders").update({ name, updated_at: new Date().toISOString() }).eq("id", id).select("id"));
}

/** Delete a folder — its layouts are un-filed (folder_id → null via ON DELETE SET NULL). Owner or admin only. */
export async function deleteFolder(id: string): Promise<boolean> {
  if (!supabase) return false;
  return changed(supabase.from("folders").delete().eq("id", id).select("id"));
}

/** Move a layout into a folder (or out to Unfiled with null). */
export async function moveProject(projectId: string, folderId: string | null): Promise<boolean> {
  if (!supabase) return false;
  return changed(supabase.from("projects").update({ folder_id: folderId }).eq("id", projectId).select("id"));
}

export interface LoadedProject {
  model: LayoutModel;
  /** the project's non-seed library items, to merge over SEED_LIBRARY on open */
  library: Library;
  row: OpenRow;
}

/** Load a layout + its carried library; stamps project.id with the row id. Value null = there is none (deleted). */
export async function loadProject(id: string): Promise<Answer<LoadedProject | null>> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("projects")
    .select("layout,library,updated_at,folder_id,updater:profiles!projects_updated_by_fkey(display_name)")
    .eq("id", id).maybeSingle();
  if (error) return null;
  if (!data) return { value: null };
  const row = data as { layout: LayoutModel; library: Library | null; updated_at: string; folder_id: string | null; updater: Embed };
  if (row.layout?.project) row.layout.project.id = id;
  return { value: {
    model: row.layout, library: row.library ?? {},
    row: { id, folderId: row.folder_id ?? null, base: { updatedAt: row.updated_at, updatedByName: embedName(row.updater) } },
  } };
}

export type SaveResult =
  | { id: string; updatedAt: string; /** stored, but something around it is not; in words for people */ warning?: string }
  /** nothing was stored; why, in words for people */
  | { error: string }
  /** someone else saved after we loaded — caller must warn (reload / overwrite). */
  | { conflict: RowVersion }
  /** there is no such layout any more; nothing was stored. */
  | { deleted: true };

/**
 * Save a layout. `existingId` = the cloud row id of the open project (null = fresh).
 * `base` = the version we loaded. The update is a compare-and-set (`.eq(updated_at, base)`),
 * so a save that would silently clobber another version returns `{ conflict }` instead; an
 * unknown `base` (null) always does. Pass the conflict back as `base` to overwrite
 * ("Save anyway"). When somebody deleted the row it answers `{ deleted }`. Returns the new version.
 * The pictures of a cabinet never stop it: the work counts more.
 */
export async function saveProject(
  model: LayoutModel, library: Library, sharedKeys: ReadonlySet<string>,
  userId: string, existingId: string | null, base: RowVersion | null,
): Promise<SaveResult> {
  if (!supabase) return { error: "offline" };
  const p = model.project;
  const now = new Date().toISOString();
  const row = {
    name: p.name || "Untitled",
    panel_tag: p.panel_tag ?? "",
    rev: p.rev || "A",
    layout: model,
    library: cleanProjectLocal(model, library, sharedKeys),
    updated_by: userId,
    updated_at: now,
  };
  const lost = model.cabinet ? await storeCabinet(model.cabinet.drawing, userId) : null;
  const saved = (id: string) => ({ id, updatedAt: now, ...(lost && {
    warning: `Saved, but without the pictures of the cabinet. Keep the layout file it came from. ${lost}` }) });
  if (existingId && UUID_RE.test(existingId)) {
    if (base) {
      const { data, error } = await supabase.from("projects").update(row)
        .eq("id", existingId).eq("updated_at", base.updatedAt) // compare-and-set guard
        .select("id").maybeSingle();
      if (error) return { error: why(error) };
      if (data) {
        await writeRevision(existingId, row, userId); // history, best-effort
        await logEvent(existingId, row.name, "saved"); // audit, best-effort
        return saved((data as { id: string }).id);
      }
    }
    // nothing stored: the row changed under us, our version is unknown, or the row was deleted.
    // An answer that failed is none of these; taking it for "deleted" would make a second copy.
    const cur = await readVersion(existingId);
    if ("error" in cur) return cur;
    return cur.version ? { conflict: cur.version } : { deleted: true };
  }
  const { data, error } = await supabase.from("projects").insert({ ...row, owner: userId }).select("id").single();
  if (error) return { error: why(error) };
  const newId = (data as { id: string }).id;
  await writeRevision(newId, row, userId); // history, best-effort
  await logEvent(newId, row.name, "created"); // audit, best-effort
  return saved(newId);
}

/** Delete a layout with its history. Owner or admin only (RLS); false = it is still there. */
export async function deleteProject(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from("projects").delete().eq("id", id).select("name").maybeSingle();
  if (error || !data) return false;
  // only now it is true; the layout is gone, so the event has its name but no project id
  await logEvent(null, (data as { name: string }).name, "deleted");
  return true;
}

// ── audit log: who did what, when (append-only project_events) ──────────────

export type EventAction = "created" | "saved" | "duplicated" | "deleted" | "shared" | "unshared";

export interface ProjectEvent {
  id: string;
  action: EventAction;
  detail: string | null;
  at: string;
  actor_name: string | null;
}

/** Append one activity event — best-effort (never fails the operation it records).
 *  The actor is resolved from the session so callers don't thread the user id. */
async function logEvent(projectId: string | null, projectName: string, action: EventAction, detail?: string): Promise<void> {
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    const actor = data.session?.user.id;
    if (!actor) return;
    await supabase.from("project_events").insert({
      project_id: projectId, project_name: projectName || "Untitled", actor, action, detail: detail ?? null,
    });
  } catch {
    /* audit is best-effort */
  }
}

/** A project's activity trail, newest first. null = no answer. */
export async function listProjectEvents(projectId: string, limit = 50): Promise<ProjectEvent[] | null> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("project_events")
    .select("id,action,detail,at,actor:profiles!project_events_actor_fkey(display_name)")
    .eq("project_id", projectId)
    .order("at", { ascending: false })
    .limit(limit);
  if (error || !data) return null;
  return (data as unknown as Array<{ id: string; action: EventAction; detail: string | null; at: string; actor: Embed }>)
    .map((r) => ({ id: r.id, action: r.action, detail: r.detail, at: r.at, actor_name: embedName(r.actor) }));
}

// ── revisions (RISK_REVIEW R1): every save also appends here; DB trims to ~20 ──

export interface RevisionSummary {
  id: string;
  name: string;
  saved_at: string;
  saved_by_name: string | null;
}

/** Best-effort: a failed revision write must never fail the save itself. */
async function writeRevision(projectId: string, row: { name: string; layout: LayoutModel; library: Library }, userId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from("project_revisions").insert({
    project_id: projectId, name: row.name, layout: row.layout, library: row.library, saved_by: userId,
  });
}

/** A project's saved revisions, newest first. null = no answer. */
export async function listRevisions(projectId: string): Promise<RevisionSummary[] | null> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("project_revisions")
    .select("id,name,saved_at,saver:profiles!project_revisions_saved_by_fkey(display_name)")
    .eq("project_id", projectId)
    .order("saved_at", { ascending: false });
  if (error || !data) return null;
  return (data as unknown as Array<{ id: string; name: string; saved_at: string; saver: Embed }>).map((r) => ({
    id: r.id, name: r.name, saved_at: r.saved_at, saved_by_name: embedName(r.saver),
  }));
}

/** The content of one revision (to load into the editor as unsaved work). */
export async function loadRevision(revId: string): Promise<{ model: LayoutModel; library: Library } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("project_revisions").select("layout,library").eq("id", revId).maybeSingle();
  if (error || !data) return null;
  const row = data as { layout: LayoutModel; library: Library | null };
  return { model: row.layout, library: row.library ?? {} };
}

/** The row's version on the server now; `version: null` = there is no such row (deleted). */
async function readVersion(id: string): Promise<{ version: RowVersion | null } | { error: string }> {
  if (!supabase) return { error: "offline" };
  const { data, error } = await supabase.from("projects")
    .select("updated_at,updater:profiles!projects_updated_by_fkey(display_name)")
    .eq("id", id).maybeSingle();
  if (error) return { error: why(error) };
  const r = data as { updated_at: string; updater: Embed } | null;
  return { version: r && { updatedAt: r.updated_at, updatedByName: embedName(r.updater) } };
}

/** The base for the stale-save guard after a restore; null = unknown, Save will ask. */
export async function getProjectVersion(id: string): Promise<RowVersion | null> {
  const r = await readVersion(id);
  return "version" in r ? r.version : null;
}

// ── Phase 3: read-only share links ──────────────────────────────────────────

/** What people see who have the link: only the panel, or the panel in its cabinet. The server decides what it gives them. */
export type ShareView = "panel" | "cabinet";
export interface ShareLink { token: string; view: ShareView }
/** For the activity list. */
const SHOWS: Record<ShareView, string> = { panel: "panel only", cabinet: "panel in cabinet" };

/** The project's share link; value null = not shared. Members only (RLS). */
export async function getShareLink(projectId: string): Promise<Answer<ShareLink | null>> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("projects").select("share_token,share_view").eq("id", projectId).single();
  if (error) return null;
  const { share_token: token, share_view } = data as { share_token: string | null; share_view: string };
  return { value: token ? { token, view: share_view === "cabinet" ? "cabinet" : "panel" } : null };
}

/** Share a project: `fresh` becomes its link, unless it has one already. That one stays as it is: somebody
 *  outside may use it. Answers with the link that counts now. */
export async function shareProject(projectId: string, fresh: ShareLink): Promise<Answer<ShareLink>> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("projects").update({ share_token: fresh.token, share_view: fresh.view })
    .eq("id", projectId).is("share_token", null).select("name").maybeSingle();
  if (error) return null;
  if (data) {
    await logEvent(projectId, (data as { name: string }).name, "shared", SHOWS[fresh.view]);
    return { value: fresh };
  }
  const now = await getShareLink(projectId);
  return now?.value ? { value: now.value } : null;
}

/** This link shows something else from now on. false = it doesn't: no answer, or it is another link meanwhile. */
export async function changeShareView(projectId: string, { token, view }: ShareLink): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from("projects").update({ share_view: view })
    .eq("id", projectId).eq("share_token", token).select("name").maybeSingle();
  if (error || !data) return false;
  await logEvent(projectId, (data as { name: string }).name, "shared", `now ${SHOWS[view]}`);
  return true;
}

/** Take the link back: whoever has it can't open it any more. */
export async function unshareProject(projectId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from("projects").update({ share_token: null, share_view: "panel" })
    .eq("id", projectId).select("name").maybeSingle();
  if (error || !data) return false;
  await logEvent(projectId, (data as { name: string }).name, "unshared");
  return true;
}

export interface SharedProject {
  name: string;
  /** With its cabinet only if the link shows that, and everything that it takes to draw it is there. */
  model: LayoutModel;
  library: Library;
  updatedAt: string;
  /** The drawing of that cabinet. */
  pictures: CabinetPictures | null;
  /** The link should show the cabinet, but it can't be drawn: then the page says so. */
  lost: boolean;
}

/** Anonymous exact-token fetch via the shared_project RPC (the ONLY open door).
 *  Value null = an unknown or revoked token. `catalog` = the shared library_items
 *  the layout references (viewers can't read the members-only catalog directly). */
export async function loadSharedProject(token: string): Promise<Answer<SharedProject | null>> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("shared_project", { token });
  const row = (Array.isArray(data) ? data[0] : data) as
    | { name: string; layout: LayoutModel; library: Library | null; catalog: Record<string, LibraryRow> | null; updated_at: string; cabinet_pictures?: unknown }
    | undefined;
  if (error) return null;
  if (!row?.layout) return { value: null };
  const catalog: Library = Object.fromEntries(
    Object.entries(row.catalog ?? {}).map(([k, r]) => [k, rowToItem(r)]),
  );
  const { cabinet } = row.layout, pictures = cabinet && !cabinetDamage(cabinet) ? readPictures(row.cabinet_pictures) : null;
  return { value: {
    name: row.name, model: pictures ? row.layout : withCabinet(row.layout, null),
    library: { ...catalog, ...(row.library ?? {}) },
    updatedAt: row.updated_at, pictures, lost: !!cabinet && !pictures,
  } };
}
