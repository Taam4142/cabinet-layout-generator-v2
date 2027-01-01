/** What the team typed in the parts lists of its saved layouts, for example who makes the red lamps (cabinetBom.ts). It isn't kept
 *  anywhere else: whatever stands in the last layouts is offered in the next one. */
import { supabase } from "../lib/supabaseClient";
import { isObject } from "../model/json";
import type { BomText } from "../model/types";

const LAYOUTS = 50;
const isText = (row: unknown): row is BomText => isObject(row) && Object.values(row).every((t) => typeof t === "string");

/** One entry for each layout, the newest first. null = no answer. */
export async function typedBefore(): Promise<Record<string, BomText>[] | null> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("projects").select("bom:layout->cabinet->bom").not("layout->cabinet->bom", "is", null)
    .order("updated_at", { ascending: false }).limit(LAYOUTS);
  return error ? null : (data as { bom: unknown }[]).flatMap(({ bom }) => (isObject(bom) ? [Object.fromEntries(Object.entries(bom).filter((e): e is [string, BomText] => isText(e[1])))] : []));
}
