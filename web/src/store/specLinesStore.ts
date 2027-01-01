/** The spec lines that the team saved for a series of cabinets (Supabase `cabinet_lines`): one set for each, for everybody. Saving again
 *  replaces it, and no layout changes by that. */
import { supabase } from "../lib/supabaseClient";
import type { Cabinet } from "../model/types";
import { changed } from "./changed";

type Series = Pick<Cabinet, "brand" | "series">;

/** [] = nobody saved any. null = no answer, which is not the same. */
export async function savedLines({ brand, series }: Series): Promise<string[] | null> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("cabinet_lines").select("lines").eq("brand", brand).eq("series", series).maybeSingle();
  if (error) return null;
  const lines = (data as { lines: unknown } | null)?.lines;
  return Array.isArray(lines) ? lines.map(String) : [];
}

/** false = not allowed, or no answer. */
export async function saveLines({ brand, series }: Series, lines: string[], userId: string): Promise<boolean> {
  return !!supabase && changed(supabase.from("cabinet_lines")
    .upsert({ brand, series, lines, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "brand,series" }).select("id"));
}
