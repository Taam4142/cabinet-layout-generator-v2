/**
 * Say which thing is meant so that a person finds it on the drawing: by its tag, else by its place.
 * Internal ids and library keys mean nothing to the reader.
 */
import type { Duct, Element, Group, Label, LayoutModel, LibItem } from "./types";
import type { EntityKind } from "./edit";
import { setTags } from "./tags";

const at = (o: { x_mm: number; y_mm: number }) => `at X ${o.x_mm}, Y ${o.y_mm}`;

export const elementName = (e: Element, item?: LibItem): string => (e.tag ? `"${e.tag}"` : `${item?.name || "part"} ${at(e)}`);
export const setName = (g: Group): string => (g.tag_start ? `set "${setTags(g)}"` : `set ${at(g)}`);
export const ductName = (d: Duct): string => `wire duct ${at(d)}`;
export const labelName = (l: Label): string => `label "${l.text}"`;

export interface Place { id: string; kind: EntityKind; name: string }

/** Everything on the plate, with its name. */
export const allPlaces = (model: LayoutModel): Place[] => [
  ...model.elements.map((e): Place => ({ id: e.id, kind: "element", name: elementName(e) })),
  ...model.groups.map((g): Place => ({ id: g.id, kind: "group", name: setName(g) })),
  ...model.ducts.map((d): Place => ({ id: d.id, kind: "duct", name: ductName(d) })),
  ...model.labels.map((l): Place => ({ id: l.id, kind: "label", name: labelName(l) })),
];

/** Where a part is used: loose, in a set, or as a set's cap. */
export const placesOf = (model: LayoutModel, libKey: string): Place[] => allPlaces({
  ...model, ducts: [], labels: [],
  elements: model.elements.filter((e) => e.lib_key === libKey),
  groups: model.groups.filter((g) => [g.lib_key, g.cap_start_key, g.cap_end_key].includes(libKey)),
});

/** `"RL1", "RL2", "RL3" and 9 more` */
export const listed = (places: Place[], max = 3): string =>
  places.slice(0, max).map((p) => p.name).join(", ") + (places.length > max ? ` and ${places.length - max} more` : "");
