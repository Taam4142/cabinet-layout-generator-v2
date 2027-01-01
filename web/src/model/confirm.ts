/**
 * Sizes nobody has confirmed (CLAUDE.md §0: flag an unknown, never fill it in silently).
 *
 * "+ Custom part" starts as a 60 × 60 mm box that nobody measured. Until both numbers are typed,
 * or the "Size confirmed" box is ticked, the part is drawn dashed on screen and in every export,
 * a line under the plate says what the dashes mean, and the Validation list names the part.
 */
import { hmiOf } from "./hmi";
import type { DoorPart, LayoutModel, LibItem, Library, RectLibItem } from "./types";
import { plateKeys } from "./resolve";

const DEFAULT_MM = 60;

export function newCustomPart(lib_key: string): RectLibItem {
  return { lib_key, source: "rect", name: "", width_mm: DEFAULT_MM, height_mm: DEFAULT_MM, confirm: true, custom: true };
}

export function sizeUnconfirmed(item: LibItem | undefined): boolean {
  if (!item) return false;
  // Custom parts saved before 2026-12-23 say confirm:false whatever their size: nobody was asked.
  // One that is still exactly the default box is treated as not confirmed; ticking the box removes the field.
  const neverAsked = item.source === "rect" && item.custom === true && item.confirm === false
    && item.width_mm === DEFAULT_MM && item.height_mm === DEFAULT_MM;
  return item.confirm === true || neverAsked;
}

/** Tick / untick "Size confirmed". */
export const withSizeConfirmed = (item: RectLibItem, ok: boolean): RectLibItem => ({ ...item, confirm: ok ? undefined : true });

/** Type a custom part's size. Replacing the last default number confirms it: both were typed by a person. */
export function withCustomSize(item: RectLibItem, size: { width_mm?: number; height_mm?: number }): RectLibItem {
  const next = { ...item, ...size };
  if (!sizeUnconfirmed(item)) return next;
  const hasDefault = (i: RectLibItem) => i.width_mm === DEFAULT_MM || i.height_mm === DEFAULT_MM;
  return withSizeConfirmed(next, hasDefault(item) && !hasDefault(next));
}

/** A part on a door whose own size isn't confirmed: its outline is dashed then. */
export const doorUnconfirmed = (p: Pick<DoorPart, "kind" | "confirm" | "brand" | "model">): boolean => p.kind === "hmi" && p.confirm === true && !hmiOf(p.brand, p.model);

/** Library keys of the parts on the plate (loose, in a set, or a set's cap) whose size isn't confirmed. */
export function unconfirmedKeys(model: LayoutModel, library: Library): Set<string> {
  return new Set([...plateKeys(model)].filter((k) => sizeUnconfirmed(library[k])));
}
