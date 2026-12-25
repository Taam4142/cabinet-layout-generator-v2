/**
 * What a layout needs from the library: which parts, and their physical size. All three source
 * types (dxf / symbol / rect) carry width_mm + height_mm, so size is uniform.
 * Equipment size is read FROM the library — never editable by drag. (CLAUDE.md §2)
 */
import type { LayoutModel, LibItem, Library } from "./types";
import type { Size } from "./geometry";

export function libItemSize(item: LibItem): Size {
  return { w: item.width_mm, h: item.height_mm };
}

/** Every part the layout uses: placed parts, then sets with their caps. */
export function usedKeys(model: LayoutModel): Set<string> {
  return new Set([
    ...model.elements.map((e) => e.lib_key),
    ...model.groups.flatMap((g) => [g.lib_key, g.cap_start_key, g.cap_end_key]),
  ].filter((k): k is string => !!k));
}

/** The ones that are not in `library`. */
export const missingKeys = (model: LayoutModel, library: Library): string[] =>
  [...usedKeys(model)].filter((k) => !library[k]);
