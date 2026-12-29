/**
 * The pictures of the cabinets (Supabase `cabinets`). A layout keeps the numbers of its cabinet, the pictures are stored
 * once for all layouts, because they can be over 1 MB. They never change under one id, so what is here stays right.
 */
import { supabase } from "../lib/supabaseClient";
import { why } from "../lib/why";
import { readPictures } from "../model/cabinet";
import type { Cabinet, CabinetPictures } from "../model/types";

const here = new Map<string, CabinetPictures>();
const stored = new Set<string>(); // the database has these for sure

/** Pictures that came with a file. */
export function rememberPictures(id: string, pictures: CabinetPictures): void {
  if (!here.has(id)) here.set(id, pictures);
}

/** null = no answer, or nobody has them. */
export async function picturesOf(id: string): Promise<CabinetPictures | null> {
  const known = here.get(id);
  if (known || !supabase) return known ?? null;
  const { data } = await supabase.from("cabinets").select("pictures").eq("id", id).maybeSingle();
  const pictures = readPictures((data as { pictures: unknown } | null)?.pictures);
  if (!pictures) return null;
  stored.add(id);
  here.set(id, pictures);
  return pictures;
}

/** Before a layout is saved: a cabinet that came with a file may be new to this database. Then its pictures are stored
 *  too, but it isn't shown in the list. Answers why that didn't work, or null. */
export async function storeCabinet(cabinet: Cabinet, userId: string): Promise<string | null> {
  const { id, brand, series, model, type, width_mm, height_mm, depth_mm, geometry } = cabinet;
  if (!supabase || stored.has(id)) return null;
  const { data, error } = await supabase.from("cabinets").select("id").eq("id", id).maybeSingle();
  if (error) return why(error);
  if (!data) {
    const pictures = here.get(id); // not after a reload of the page: the safety copy in the browser has no room for them
    if (!pictures) return "This browser doesn't have them any more: open the file again, then save.";
    const row = { id, brand, series, model, type, width_mm, height_mm, depth_mm, geometry, pictures };
    const added = await supabase.from("cabinets").insert({ ...row, hidden_at: new Date().toISOString(), created_by: userId });
    if (added.error && added.error.code !== "23505") return why(added.error); // 23505: somebody else was faster
  }
  stored.add(id);
  return null;
}
