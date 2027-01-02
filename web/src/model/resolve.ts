/**
 * What a layout needs from the library: which parts, and their physical size. All three source
 * types (dxf / symbol / rect) carry width_mm + height_mm, so size is uniform.
 * Equipment size is read FROM the library — never editable by drag. (CLAUDE.md §2)
 */
import type { Duct, Group, LayoutModel, LibItem, Library, Rail } from "./types";
import type { Size } from "./geometry";

export function libItemSize(item: LibItem): Size {
  return { w: item.width_mm, h: item.height_mm };
}

/** Can it be drawn? If not, a red box that says why takes its place (marks.ts). */
export const drawable = (item: LibItem | undefined): boolean => !!item && item.width_mm > 0 && item.height_mm > 0;
export const ductDrawable = (d: Duct): boolean => d.length_mm > 0 && d.width_mm > 0;
export const railDrawable = (r: Rail): boolean => r.length_mm > 0;
export const countDrawable = (g: Group): boolean => Number.isInteger(g.count) && g.count > 0;

const keys = (list: (string | null | undefined)[]): Set<string> => new Set(list.filter((k): k is string => !!k));

/** Every part on the plate: placed parts, then sets with their caps. */
export const plateKeys = (model: LayoutModel): Set<string> => keys([
  ...model.elements.map((e) => e.lib_key),
  ...model.groups.flatMap((g) => [g.lib_key, g.cap_start_key, g.cap_end_key]),
]);

/** Every part the layout uses: on the plate, and on the doors of its cabinet. */
export const usedKeys = (model: LayoutModel): Set<string> => keys([...plateKeys(model), ...(model.cabinet?.parts ?? []).map((p) => p.lib_key)]);

/** The ones that are not in `library`. */
export const missingKeys = (model: LayoutModel, library: Library): string[] =>
  [...usedKeys(model)].filter((k) => !library[k]);
