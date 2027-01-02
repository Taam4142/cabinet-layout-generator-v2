/**
 * Validation — the data model is the contract. (CLAUDE.md §2)
 *
 * We FLAG problems; we never silently coerce. `error` = a mistake: something can't be
 * drawn or counted (marks.ts shows it in red); `warning` = allowed but worth surfacing
 * (e.g. clearance too tight, off-plate — the "warn-but-allow" boundary rule). The UI
 * shows both, mistakes first. A layout with mistakes still opens and saves, so that it
 * can be repaired. Messages name a thing by its tag or place, never by an internal id.
 */
import type { LayoutModel, Library } from "./types";
import { placedBox, boxWithinPlate } from "./geometry";
import { countDrawable, drawable, ductDrawable, libItemSize, railDrawable, usedKeys } from "./resolve";
import { findOverlaps, placedBoxes, tightClearances } from "./overlap";
import { detectRows, rowOverflowMm } from "./rows";
import { unconfirmedKeys } from "./confirm";
import { allPlaces, ductName, elementName, labelName, listed, placesOf, railName, setName, type Place } from "./places";
import { railIssues } from "./rails";
import { railBox, railsIn } from "./railShape";
import { collapseTags, repeatedTags } from "./tags";
import { tooLong } from "./sheet";
import { bomTexts, cabinetDamage, cabinetProblems } from "./cabinet";
import { optionMistakes } from "./cabinetOptions";
import type { Inside } from "./cabinetDepth";
import { ownPanel, tooBig } from "./cabinetPanel";
import { scaleOnA3 } from "./cabinetSheet";
import type { SideAreas } from "./cabinetSides";
import { coverIssues } from "./covers";
import { depthIssues, depthOf } from "./depth";
import { doorIssues, doorPartName } from "./doorParts";
import { SPEC_LINES, specIssues } from "./specLines";
import { isObject } from "./json";

export type IssueLevel = "error" | "warning";

export interface Issue {
  level: IssueLevel;
  /** Stable code for tests/UX, e.g. "MISSING_PART". */
  code: string;
  message: string;
  /** Offending entity id, when applicable. */
  ref?: string;
}

/** Without these numbers nothing can be drawn. */
const NUMBERS = {
  ducts: ["x_mm", "y_mm", "length_mm", "width_mm"],
  elements: ["x_mm", "y_mm"],
  groups: ["x_mm", "y_mm", "count", "internal_gap_mm"],
  labels: ["dx_mm", "dy_mm"],
} as const;

/**
 * Why this can't be opened at all, or null. Refused is only what isn't a layout or can't be drawn: a
 * foreign or damaged file. Everything the app itself can save passes, whatever `validate` says about it.
 */
export function unreadable(m: unknown): string | null {
  if (!isObject(m) || !isObject(m.project) || !isObject(m.plate)) return "This isn't a layout of this app.";
  if (m.plate.origin !== "top_left") return "This layout doesn't count from the top left corner of the plate, so nothing would be in its place.";
  const bad = (where: string) => `This layout is damaged (${where}).`;
  if (!Number.isFinite(m.plate.width_mm) || !Number.isFinite(m.plate.height_mm)) return bad("plate size");
  for (const [list, fields] of Object.entries(NUMBERS)) {
    const items = m[list];
    if (!Array.isArray(items)) return bad(list);
    for (const item of items) {
      const field = isObject(item) ? fields.find((f) => !Number.isFinite(item[f])) : "";
      if (field !== undefined) return bad(`${list} ${field}`.trim());
      if (list === "labels" && (typeof item.anchor !== "string" || typeof item.text !== "string")) return bad(list);
    }
  }
  if (m.bom_texts !== undefined && !bomTexts(m.bom_texts)) return bad("texts in the parts list");
  if (m.rails !== undefined && !(Array.isArray(m.rails) && m.rails.every((r) => isObject(r) && typeof r.id === "string" && ["x_mm", "y_mm", "length_mm", "rot_deg"].every((f) => Number.isFinite(r[f]))))) return bad("rails");
  const missing = m.cabinet == null ? null : cabinetDamage(m.cabinet);
  return missing && bad(missing);
}

/** How many mistakes are in a list from `validate`. */
export const mistakes = (issues: Issue[]): number => issues.filter((i) => i.level === "error").length;

/** `areas`: the free field on the sides of the cabinet (cabinetSides.ts). `inside`: where its doors and its plate are, seen from the side
 *  (cabinetDepth.ts). Only its pictures have both, and they can still be on their way. */
export function validate(model: LayoutModel, library: Library, areas: SideAreas | null = null, inside: Inside | null = null): Issue[] {
  const issues: Issue[] = [];
  const add = (level: IssueLevel, code: string, message: string, ref?: string) =>
    issues.push({ level, code, message: message[0].toUpperCase() + message.slice(1), ref });
  const mm = (w: number, h: number) => `${w} × ${h} mm`;

  // --- structural: plate origin + size ---
  if (model.plate.origin !== "top_left") {
    add("error", "BAD_ORIGIN", `plate.origin must be "top_left"`, "plate");
  }
  const plateSize = { w: model.plate.width_mm, h: model.plate.height_mm };
  if (plateSize.w <= 0 || plateSize.h <= 0) {
    add("error", "BAD_PLATE_SIZE", `the plate is ${mm(plateSize.w, plateSize.h)}`, "plate");
  }

  // --- cabinet: sizes, and a panel that it isn't made for (warn-but-allow) ---
  if (model.cabinet) {
    const { cabinet, plate } = model, { drawing } = cabinet, problems = cabinetProblems(drawing), own = ownPanel(drawing);
    for (const problem of problems) add("error", "BAD_CABINET", problem, "plate");
    if (!problems.length && tooBig(model.plate, drawing)) {
      add("warning", "PANEL_TOO_BIG", `the panel, ${mm(plateSize.w, plateSize.h)}, is bigger than the panel of this cabinet, ${mm(own.width_mm, own.height_mm)}`, "plate");
    }
    for (const mistake of optionMistakes(cabinet)) add("error", "BAD_OPTION", mistake, "plate");
    if (cabinet.parts?.length) {
      for (const { level, code, message, ref } of doorIssues(cabinet, library, scaleOnA3({ cabinet, plate }))) add(level, code, message, ref);
    }
    for (const { code, message, refs } of coverIssues(cabinet, areas)) add("warning", code, message, refs[0]);
    for (const message of specIssues(cabinet)) add("warning", "SPEC_LINES", message, SPEC_LINES);
    if (inside) for (const { level, code, message, ref } of depthIssues(depthOf(model, library, inside, areas))) add(level, code, message, ref);
  }

  // --- parts: in the library, with a size (once per part, however often it is used) ---
  for (const key of usedKeys(model)) {
    const item = library[key];
    if (drawable(item)) continue;
    const places = placesOf(model, key);
    if (item) add("error", "BAD_SIZE", `a part is ${mm(item.width_mm, item.height_mm)}. Used by ${listed(places)}`, places[0].id);
    else add("error", "MISSING_PART", `part missing from the library. Used by ${listed(places)}`, places[0].id);
  }

  // --- structural: unique ids ---
  const byId = new Map<string, string>();
  for (const { id, name } of allPlaces(model)) {
    const other = byId.get(id);
    if (other) add("error", "DUPLICATE_ID", `${other} and ${name} have the same internal id. Delete them and add them again`, id);
    byId.set(id, name);
  }

  // --- ducts, sets: a real size, a real count ---
  for (const d of model.ducts) {
    if (!ductDrawable(d)) add("error", "BAD_DUCT_SIZE", `${ductName(d)} is ${mm(d.length_mm, d.width_mm)}`, d.id);
  }
  for (const r of model.rails ?? []) if (!railDrawable(r)) add("error", "BAD_RAIL_SIZE", `${railName(r)} is ${r.length_mm} mm long`, r.id);
  const elementIds = new Set(model.elements.map((e) => e.id));
  const groupIds = new Set(model.groups.map((g) => g.id));
  for (const g of model.groups) {
    if (!countDrawable(g)) add("error", "BAD_COUNT", `${setName(g)} has ${g.count} parts`, g.id);
  }

  // --- labels: anchor must resolve ---
  for (const l of model.labels) {
    const [kind, refId] = l.anchor.split(":");
    const ok = kind === "element" ? elementIds.has(refId) : kind === "group" ? groupIds.has(refId) : false;
    if (!ok) add("error", "BAD_ANCHOR", `${labelName(l)} belongs to a part that is not here, so it can't be drawn`, l.id);
  }

  // --- elements: group ref, on the plate ---
  for (const el of model.elements) {
    const item = library[el.lib_key];
    if (el.group_id && !groupIds.has(el.group_id)) {
      add("error", "BAD_GROUP_REF", `${elementName(el, item)} belongs to a set that is not here. Delete it and add it again`, el.id);
    }
    if (drawable(item) && !boxWithinPlate(placedBox({ x: el.x_mm, y: el.y_mm }, libItemSize(item), el.rot_deg), plateSize)) {
      add("warning", "OFF_PLATE", `${elementName(el, item)} extends beyond the plate`, el.id);
    }
  }

  // --- ducts, sets: on the plate ---
  for (const b of placedBoxes(model, library)) {
    if (b.kind !== "element" && !boxWithinPlate(b.box, plateSize)) add("warning", "OFF_PLATE", `${b.label} extends beyond the plate`, b.id);
  }

  for (const r of railsIn(model)) if (!boxWithinPlate(railBox(r), plateSize)) add("warning", "OFF_PLATE", `${railName(r)} extends beyond the plate`, r.id);

  // --- DIN rails: long enough, and not under a duct ---
  for (const { code, message, ref } of railIssues(model, library)) add("warning", code, message, ref);

  // --- sizes nobody confirmed: drawn dashed, and named here (once per part) ---
  for (const key of unconfirmedKeys(model, library)) {
    const item = library[key];
    const el = model.elements.find((e) => e.lib_key === key);
    add("warning", "SIZE_UNCONFIRMED",
      `"${el?.tag || item.name || "Custom part"}": the size ${item.width_mm} × ${item.height_mm} mm is not confirmed`, el?.id ?? key);
  }

  // --- overlaps: nothing on the plate should overlap (warn-but-allow) ---
  for (const p of findOverlaps(model, library).pairs) {
    add("warning", "OVERLAP", `${p.a.label} overlaps ${p.b.label}`, p.a.id);
  }

  // --- clearance: too close to a duct to wire (warn-but-allow) ---
  for (const b of tightClearances(model, library)) {
    add("warning", "CLEARANCE_TIGHT", `${b.label} is closer than ${b.clearance} mm to a duct`, b.id);
  }

  // --- tags: one with a number stands for one part ---
  const untagged = (id: string): Place[] => [
    ...model.elements.filter((e) => e.id === id).map((e): Place => ({ id, kind: "element", name: elementName({ ...e, tag: "" }, library[e.lib_key]) })),
    ...model.groups.filter((g) => g.id === id).map((g): Place => ({ id, kind: "group", name: setName({ ...g, tag_start: null }) })),
    ...(model.cabinet?.parts ?? []).filter((p) => p.id === id).map((p): Place => ({ id, kind: "door", name: doorPartName({ ...p, tag: "" }, library) })),
  ];
  for (const { tags, ids } of repeatedTags(model, library)) {
    const places = [...new Set(ids)].flatMap(untagged);
    add("warning", "TAG_TWICE",
      `"${collapseTags(tags).slice(0, 3).join(", ")}" is used ${ids.length === 2 ? "twice" : `${ids.length} times`}: ${listed(places)}`, ids[ids.length - 1]);
  }

  // --- row overflow: more devices than fit between the side ducts (warn-but-allow) ---
  for (const r of detectRows(model)) {
    const ov = rowOverflowMm(model, library, r.index);
    if (ov > 0) add("warning", "ROW_OVERFLOW", `Row ${r.index + 1} is over-full by ${ov}mm — devices don't fit between the side ducts`);
  }

  // --- title block: everything is printed, but too long means too small to read ---
  for (const { name, mm } of tooLong(model.project)) {
    add("warning", "TITLE_SMALL", `${name} is too long for the title block: on A3 its letters are only ${mm.toFixed(1)} mm high`, "plate");
  }

  return issues.sort((a, b) => Number(b.level === "error") - Number(a.level === "error")); // mistakes first
}
