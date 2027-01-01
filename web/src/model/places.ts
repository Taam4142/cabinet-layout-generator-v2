/**
 * Say which thing is meant so that a person finds it on the drawing: by its tag, else by its place.
 * Internal ids and library keys mean nothing to the reader.
 */
import type { Duct, Element, Group, Label, LayoutModel, LibItem } from "./types";
import { coversOf } from "./covers";
import { doorPartName } from "./doorParts";
import { columnsOf, SPEC_LINES } from "./specLines";
import type { EntityKind } from "./edit";
import { setTags } from "./tags";

const at = (o: { x_mm: number; y_mm: number }) => `at X ${o.x_mm}, Y ${o.y_mm}`;

export const elementName = (e: Element, item?: LibItem): string => (e.tag ? `"${e.tag}"` : `${item?.name || "part"} ${at(e)}`);
export const setName = (g: Group): string => (g.tag_start ? `set "${setTags(g)}"` : `set ${at(g)}`);
export const ductName = (d: Duct): string => `wire duct ${at(d)}`;
export const labelName = (l: Label): string => `label "${l.text}"`;

/** What stands on a wire duct, and how large (em): 0.6 of its width, and smaller on a short piece. The same in service/dxf_build.py. */
export function ductText(d: Duct): { text: string; em: number } {
  const text = `WIRE DUCT ${d.width_mm}X${d.label_h_mm} MM`;
  return { text, em: Math.min(0.6 * d.width_mm, (0.96 * d.length_mm) / (0.62 * text.length)) };
}

/** "door": on a door of the cabinet, or in it beside the panel. "side": a fan or a filter on one of its sides. "lines": its spec lines. */
export interface Place { id: string; kind: EntityKind | "door" | "side" | "lines"; name: string }

/** Everything on the plate, on the doors and on the sides, with its name. */
export const allPlaces = (model: LayoutModel): Place[] => [
  ...model.elements.map((e): Place => ({ id: e.id, kind: "element", name: elementName(e) })),
  ...model.groups.map((g): Place => ({ id: g.id, kind: "group", name: setName(g) })),
  ...model.ducts.map((d): Place => ({ id: d.id, kind: "duct", name: ductName(d) })),
  ...model.labels.map((l): Place => ({ id: l.id, kind: "label", name: labelName(l) })),
  ...(model.cabinet?.parts ?? []).map((p): Place => ({ id: p.id, kind: "door", name: doorPartName(p) })),
  ...coversOf(model.cabinet ?? {}).map((o): Place => ({ id: o.id, kind: "side", name: o.name })),
  ...(columnsOf(model.cabinet ?? {}).length ? [{ id: SPEC_LINES, kind: "lines" as const, name: "the spec lines" }] : []),
];

/** Where a part is used: loose, in a set, as a set's cap, or on a door. */
export const placesOf = (model: LayoutModel, libKey: string): Place[] => allPlaces({
  ...model, ducts: [], labels: [],
  elements: model.elements.filter((e) => e.lib_key === libKey),
  groups: model.groups.filter((g) => [g.lib_key, g.cap_start_key, g.cap_end_key].includes(libKey)),
  ...(model.cabinet && { cabinet: { drawing: model.cabinet.drawing, parts: (model.cabinet.parts ?? []).filter((p) => p.lib_key === libKey) } }),
});

/** `"RL1", "RL2", "RL3" and 9 more` */
export const listed = (places: Place[], max = 3): string =>
  places.slice(0, max).map((p) => p.name).join(", ") + (places.length > max ? ` and ${places.length - max} more` : "");
