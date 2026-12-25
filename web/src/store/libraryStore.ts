/**
 * Shared equipment library (Supabase `library_items`). Uploaded-DXF parts a user
 * chooses to share live here so any project / teammate can use them. No-ops when
 * cloud isn't configured. Rows map 1:1 to a `DxfLibItem`.
 */
import { supabase } from "../lib/supabaseClient";
import { byName } from "../model/library";
import type { DxfLibItem, Library } from "../model/types";

export interface LibraryRow {
  lib_key: string;
  name: string;
  width_mm: number;
  height_mm: number;
  block_ref: string;
  svg_ref: string | null;
  rail_offset_mm: number | null;
  band: number | null;
  manufacturer: string | null;
  model: string | null;
  description: string | null;
}

/** One catalog DB row → a library item (also used for the share-link RPC payload). */
export function rowToItem(r: LibraryRow): DxfLibItem {
  const item: DxfLibItem = {
    lib_key: r.lib_key, source: "dxf", name: r.name,
    width_mm: r.width_mm, height_mm: r.height_mm,
    block_ref: r.block_ref, svg_ref: r.svg_ref ?? "",
  };
  if (r.rail_offset_mm != null) item.rail_offset_mm = r.rail_offset_mm;
  if (r.band != null) item.band = r.band;
  if (r.manufacturer) item.manufacturer = r.manufacturer;
  if (r.model) item.model = r.model;
  if (r.description) item.description = r.description;
  return item;
}

/** All shared parts, keyed by lib_key. null = no answer, which is not the same as "there are none". */
export async function listLibraryItems(): Promise<Library | null> {
  if (!supabase) return {};
  const { data, error } = await supabase
    .from("library_items")
    .select("lib_key,name,width_mm,height_mm,block_ref,svg_ref,rail_offset_mm,band,manufacturer,model,description");
  if (error || !data) return null;
  const out: Library = {};
  for (const r of data as LibraryRow[]) out[r.lib_key] = rowToItem(r);
  return out;
}

/** Add an uploaded part to the shared catalog. Returns false on failure (e.g. RLS). */
export async function addLibraryItem(item: DxfLibItem, userId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("library_items").insert({
    lib_key: item.lib_key, name: item.name, source: "dxf",
    width_mm: item.width_mm, height_mm: item.height_mm,
    block_ref: item.block_ref, svg_ref: item.svg_ref ?? null,
    rail_offset_mm: item.rail_offset_mm ?? null, band: item.band ?? null,
    manufacturer: item.manufacturer ?? null, model: item.model ?? null, description: item.description ?? null,
    created_by: userId,
  });
  return !error;
}

/** Rename / recategorise / edit BOM fields of a shared part (admin-only, RLS). */
export async function updateLibraryItem(
  libKey: string,
  patch: { name?: string; band?: number; manufacturer?: string; model?: string; description?: string; rail_offset_mm?: number },
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("library_items").update(patch).eq("lib_key", libKey);
  return !error;
}

/** The saved layouts that use a shared part: loose, in a set, or as a set's cap. null = no answer, which
 *  is not the same as "nobody uses it". Layouts are searched where they are: they can be large. */
export async function layoutsUsing(libKey: string): Promise<{ id: string; name: string }[] | null> {
  if (!supabase) return [];
  const projects = supabase.from("projects");
  const answers = await Promise.all([
    { elements: [{ lib_key: libKey }] },
    { groups: [{ lib_key: libKey }] },
    { groups: [{ cap_start_key: libKey }] },
    { groups: [{ cap_end_key: libKey }] },
  ].map((use) => projects.select("id,name").contains("layout", use)));
  if (answers.some((a) => a.error)) return null;
  const found = answers.flatMap((a) => a.data as { id: string; name: string }[]);
  return [...new Map(found.map((p) => [p.id, p])).values()].sort(byName);
}

/** Remove a shared part. false = it is still there. Only an admin may (RLS), and a refused delete is no
 *  error for the server: it just deletes nothing, so the deleted rows are what counts. */
export async function deleteLibraryItem(libKey: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.from("library_items").delete().eq("lib_key", libKey).select("lib_key");
  return !error && data.length > 0;
}
