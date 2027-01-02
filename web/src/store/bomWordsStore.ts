/** What the team typed in the parts lists of its saved layouts, for example who makes the red lamps or the wire ducts (cabinetBom.ts). It isn't kept
 *  anywhere else: whatever stands in the last layouts is offered in the next one. */
import { supabase } from "../lib/supabaseClient";
import { isObject } from "../model/json";
import type { BomText } from "../model/types";

const LAYOUTS = 50;
const isText = (row: unknown): row is BomText => isObject(row) && Object.values(row).every((t) => typeof t === "string");

/** For the lines of the cabinet and for those of the panel. No line is in both, so it doesn't matter which ones come first. */
const PLACES = ["layout->cabinet->bom", "layout->bom_texts"] as const;

/** One entry for each layout, the newest first. null = no answer. */
export async function typedBefore(): Promise<Record<string, BomText>[] | null> {
  if (!supabase) return [];
  const projects = supabase.from("projects");
  const answers = await Promise.all(PLACES.map((place) => projects.select(`bom:${place}`).not(place, "is", null).order("updated_at", { ascending: false }).limit(LAYOUTS)));
  if (answers.some((a) => a.error)) return null;
  return answers.flatMap((a) => a.data as unknown as { bom: unknown }[])
    .flatMap(({ bom }) => (isObject(bom) ? [Object.fromEntries(Object.entries(bom).filter((e): e is [string, BomText] => isText(e[1])))] : []));
}
