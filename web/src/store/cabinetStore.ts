/**
 * The cabinets (Supabase `cabinets`): the list to choose from, and their pictures. A layout keeps the numbers of its
 * cabinet, the pictures are stored once for all layouts, because they can be over 1 MB. A row never changes under one id,
 * so what is here stays right: an edited cabinet is a new row, and a deleted one is only hidden from the list.
 */
import { supabase } from "../lib/supabaseClient";
import { why } from "../lib/why";
import { cabinetDamage, readPictures } from "../model/cabinet";
import { namesake } from "../model/cabinetEntry";
import type { Cabinet, CabinetPictures } from "../model/types";
import { allRows } from "./allRows";
import { changed } from "./changed";

const here = new Map<string, CabinetPictures>();
const asked = new Map<string, Promise<CabinetPictures | null>>(); // on their way: two parts of the window may want the same ones
const noAnswer = new Set<string>(), watchers = new Set<() => void>();
const stored = new Set<string>(); // the database has these for sure

/** What is known of the pictures now: undefined = they are on their way, null = there was no answer. */
export const knownPictures = (id: string): CabinetPictures | null | undefined => here.get(id) ?? (noAnswer.has(id) ? null : undefined);

/** `changed` is called when that changes. Several parts of the window show one cabinet, and an answer counts for all of them. */
export function watchPictures(changed: () => void): () => void {
  watchers.add(changed);
  return () => { watchers.delete(changed); };
}

function note(id: string, pictures: CabinetPictures | null): CabinetPictures | null {
  if (pictures) here.set(id, pictures);
  noAnswer[pictures ? "delete" : "add"](id);
  watchers.forEach((changed) => changed());
  return pictures;
}

/** Pictures that came with a file. */
export function rememberPictures(id: string, pictures: CabinetPictures): void {
  if (!here.has(id)) note(id, pictures);
}

/** null = no answer, or nobody has them. */
export async function picturesOf(id: string): Promise<CabinetPictures | null> {
  const known = here.get(id);
  if (known) return known;
  const answer = asked.get(id) ?? fetchPictures(id).then((p) => note(id, p)).finally(() => asked.delete(id));
  asked.set(id, answer);
  return answer;
}
async function fetchPictures(id: string): Promise<CabinetPictures | null> {
  if (!supabase) return null;
  const { data } = await supabase.from("cabinets").select("pictures").eq("id", id).maybeSingle();
  const pictures = readPictures((data as { pictures: unknown } | null)?.pictures);
  if (pictures) stored.add(id);
  return pictures;
}

/** Only what the table has: a cabinet out of a file can have more. */
const rowOf = ({ id, brand, series, model, type, width_mm, height_mm, depth_mm, geometry }: Cabinet, pictures: CabinetPictures) =>
  ({ id, brand, series, model, type, width_mm, height_mm, depth_mm, geometry, pictures });

/** The cabinets to choose from, the newest first, without their pictures. null = no answer. */
export async function listCabinets(): Promise<Cabinet[] | null> {
  if (!supabase) return [];
  const table = supabase.from("cabinets");
  const rows = await allRows<Cabinet>((from, to) => table
    .select("id,brand,series,model,type,width_mm,height_mm,depth_mm,geometry", { count: "exact" })
    .is("hidden_at", null).order("created_at", { ascending: false }).order("id").range(from, to));
  return rows && rows.filter((drawing) => !cabinetDamage({ drawing }));
}

/**
 * A new cabinet for the list, or one in place of another (`replaces`): that one is hidden then, and layouts that use it
 * keep it. Answers why it didn't work, or null. The list is asked first, because two people may work on it. The answer can
 * get lost on its way back: so it looks if the cabinet is there, now and also at a second try with the same id.
 */
export async function addCabinet(cabinet: Cabinet, pictures: CabinetPictures, userId: string, replaces: Cabinet | null): Promise<string | null> {
  if (!supabase) return "There is no server.";
  const table = supabase.from("cabinets");
  let error: unknown;
  const list = await allRows<Cabinet>((from, to) => table.select("id,brand,model", { count: "exact" })
    .is("hidden_at", null).order("id").range(from, to).then((answer) => { error = answer.error; return answer; }));
  if (!list) return why(error);
  if (!list.some((c) => c.id === cabinet.id)) {
    if (replaces && !list.some((c) => c.id === replaces.id)) return `Somebody else has changed or deleted "${replaces.model}" meanwhile. Look at the list again.`;
    if (namesake(list.filter((c) => c.id !== replaces?.id), cabinet)) return `"${cabinet.model}" is in the list already.`;
    const added = await supabase.from("cabinets").insert({ ...rowOf(cabinet, pictures), replaces: replaces?.id ?? null, created_by: userId });
    if (added.error && !(await supabase.from("cabinets").select("id").eq("id", cabinet.id).maybeSingle()).data) return why(added.error);
  }
  stored.add(cabinet.id);
  rememberPictures(cabinet.id, pictures);
  return null;
}

/** Take a cabinet off the list. Layouts that use it keep it. false = not allowed, or no answer. */
export async function hideCabinet(id: string): Promise<boolean> {
  return !!supabase && changed(supabase.from("cabinets").update({ hidden_at: new Date().toISOString() }).eq("id", id).select("id"));
}

/** Before a layout is saved: a cabinet that came with a file may be new to this database. Then its pictures are stored
 *  too, but it isn't shown in the list. Answers why that didn't work, or null. */
export async function storeCabinet(cabinet: Cabinet, userId: string): Promise<string | null> {
  const { id } = cabinet;
  if (!supabase || stored.has(id)) return null;
  const { data, error } = await supabase.from("cabinets").select("id").eq("id", id).maybeSingle();
  if (error) return why(error);
  if (!data) {
    const pictures = here.get(id); // not after a reload of the page: the safety copy in the browser has no room for them
    if (!pictures) return "This browser doesn't have them any more: open the file again, then save.";
    const added = await supabase.from("cabinets").insert({ ...rowOf(cabinet, pictures), hidden_at: new Date().toISOString(), created_by: userId });
    if (added.error && added.error.code !== "23505") return why(added.error); // 23505: somebody else was faster
  }
  stored.add(id);
  return null;
}
