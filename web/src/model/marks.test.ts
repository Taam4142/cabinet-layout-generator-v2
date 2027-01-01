import { describe, it, expect } from "vitest";
import { MARK_MM, marks } from "./marks";
import { mistakes, unreadable, validate } from "./validate";
import { allPlaces, listed, placesOf } from "./places";
import { plateKeys, usedKeys } from "./resolve";
import { exampleCabinet } from "./cabinet.example";
import { groupLayout } from "./sets";
import { computeSnap } from "./align";
import { buildBom, bomToCsv, itemNo } from "./bom";
import { bundleParts } from "./bundle";
import { explodeGroup, replacePart } from "./edit";
import { insertBeside } from "./insert";
import { marqueeSelect, selectRow } from "./marquee";
import { findOverlaps, tightClearances } from "./overlap";
import { centerRowDevices, detectRows, packRow, rowOverflowMm, setRowHeight } from "./rows";
import { composeBomPagesSvg, composePageSvg } from "../render/page";
import { renderToSvg } from "../render/toSvg";
import type { Element, Group, LayoutModel, Library } from "./types";

const LIB: Library = {
  relay: { lib_key: "relay", source: "rect", name: "Relay", band: 3, width_mm: 15, height_mm: 80 },
  term: { lib_key: "term", source: "rect", name: "DS2.5", band: 4, width_mm: 5, height_mm: 50 },
  thin: { lib_key: "thin", source: "rect", name: "OWN-1", width_mm: 0, height_mm: 40, custom: true },
  flat: { lib_key: "flat", source: "dxf", name: "LINE", width_mm: 30, height_mm: 0, block_ref: "b", svg_ref: "<svg viewBox='0 0 30 0'/>" },
};
const el = (id: string, lib_key: string, tag: string, x: number): Element => ({
  id, lib_key, tag, x_mm: x, y_mm: 200, rot_deg: 0, gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
});

/** Side ducts, two row ducts, two relays (RL1, RL2) and a set of 12 terminals (B101-B112) between them. */
function good(): LayoutModel {
  const duct = (id: string, x: number, y: number, length: number, rot: number) =>
    ({ id, x_mm: x, y_mm: y, length_mm: length, width_mm: 40, label_h_mm: 60, rot_deg: rot });
  const set: Group = {
    id: "set", kind: "set", lib_key: "term", count: 12, internal_gap_mm: 0.1, tag_start: "B101", tag_step: 1,
    x_mm: 200, y_mm: 215, rot_deg: 0, exploded: false, label_id: null,
  };
  return {
    project: { id: "p", name: "T", panel_tag: "", rev: "A" },
    plate: { width_mm: 800, height_mm: 1000, origin: "top_left" },
    defaults: { gap_between_equipment_mm: 0.1, clearance_equipment_to_duct_mm: 3 },
    ducts: [duct("left", 0, 0, 1000, 90), duct("right", 760, 0, 1000, 90), duct("top", 40, 100, 720, 0), duct("low", 40, 400, 720, 0)],
    elements: [el("a", "relay", "RL1", 100), el("b", "relay", "RL2", 130)],
    groups: [set],
    labels: [],
    display: { show_row_clearance_dims: true, snap_enabled: true },
  };
}

/** What people (or a file) can do wrong: code, words on the red box, message, the change. */
const MISTAKES: Record<string, [string, string[], string, (m: LayoutModel) => void]> = {
  "a part that is missing from the library": ["MISSING_PART", ["RL1", "PART", "MISSING"],
    `Part missing from the library. Used by "RL1"`, (m) => { m.elements[0].lib_key = "gone"; }],
  "an own part with width 0": ["BAD_SIZE", ["RL1", "PART", "SIZE 0 X 40"],
    `A part is 0 × 40 mm. Used by "RL1"`, (m) => { m.elements[0].lib_key = "thin"; }],
  "an uploaded drawing without a height": ["BAD_SIZE", ["PART", "SIZE 30 X 0"],
    `A part is 30 × 0 mm. Used by part at X 100, Y 200`, (m) => { m.elements[0].lib_key = "flat"; m.elements[0].tag = ""; }],
  "a set of a missing part": ["MISSING_PART", ["B101-B112", "12 PARTS", "MISSING"],
    `Part missing from the library. Used by set "B101-B112"`, (m) => { m.groups[0].lib_key = "gone"; }],
  "a set of a part with width 0": ["BAD_SIZE", ["PART", "SIZE 0 X 40"],
    `A part is 0 × 40 mm. Used by set at X 200, Y 215`, (m) => { Object.assign(m.groups[0], { lib_key: "thin", count: 1, tag_start: null }); }],
  "a set of 0 parts": ["BAD_COUNT", ["B101", "SET OF", "0 PARTS"], `Set "B101" has 0 parts`, (m) => { m.groups[0].count = 0; }],
  "a set of 2.5 parts": ["BAD_COUNT", ["B101", "SET OF", "2.5 PARTS"], `Set "B101" has 2.5 parts`, (m) => { m.groups[0].count = 2.5; }],
  "a start cap that is missing": ["MISSING_PART", ["START CAP", "MISSING"],
    `Part missing from the library. Used by set "B101-B112"`, (m) => { m.groups[0].cap_start_key = "gone"; }],
  "an end cap without a height": ["BAD_SIZE", ["END CAP", "SIZE 30 X 0"],
    `A part is 30 × 0 mm. Used by set "B101-B112"`, (m) => { m.groups[0].cap_end_key = "flat"; }],
  "a wire duct with length 0": ["BAD_DUCT_SIZE", ["WIRE DUCT", "SIZE 0 X 40"],
    "Wire duct at X 40, Y 100 is 0 × 40 mm", (m) => { m.ducts[2].length_mm = 0; }],
  "a wire duct with a width below 0": ["BAD_DUCT_SIZE", ["WIRE DUCT", "SIZE 720 X -5"],
    "Wire duct at X 40, Y 400 is 720 × -5 mm", (m) => { m.ducts[3].width_mm = -5; }],
};

const broken = (x: unknown): boolean => {
  if (typeof x === "number") return !Number.isFinite(x);
  if (typeof x === "string") return /NaN|Infinity|undefined/.test(x);
  if (x instanceof Set) return [...x].some(broken);
  return typeof x === "object" && x !== null && Object.values(x).some(broken);
};

/** Everything a layout goes through on the way to the screen, the paper and the files. */
const outputs = (m: LayoutModel) => ({
  svg: renderToSvg(m, LIB),
  a4: composePageSvg(m, LIB, "A4"),
  a3: composePageSvg(m, LIB, "A3"),
  bom: composeBomPagesSvg(m, LIB, "A3"),
  csv: bomToCsv(buildBom(m, LIB)),
  bundle: bundleParts(m, LIB),
  overlaps: findOverlaps(m, LIB),
  tight: tightClearances(m, LIB),
  swept: marqueeSelect(m, LIB, 0, 0, 800, 1000),
  row: selectRow(m, LIB, { id: "a", kind: "element" }),
  snap: computeSnap(m, LIB, "a", 150, 200, detectRows(m)),
  beside: insertBeside(m, LIB, { kind: "element", id: "b" }, "left", "relay", 2),
  exploded: explodeGroup(m, "set", LIB),
  rows: detectRows(m).map((r) => [
    rowOverflowMm(m, LIB, r.index), packRow(m, LIB, r.index), centerRowDevices(m, LIB, r.index),
    setRowHeight(m, r.index, r.height + 10, "push"),
  ]),
});

describe("what can't be drawn", () => {
  it("a good layout has no red box", () => {
    expect(mistakes(validate(good(), LIB))).toBe(0);
    expect(marks(good(), LIB)).toEqual([]);
    expect(renderToSvg(good(), LIB)).not.toContain("MISTAKE");
  });

  for (const [name, [code, words, message, change]] of Object.entries(MISTAKES)) {
    it(`${name}: a red box, a line in the list, and everything else still works`, () => {
      const m = good();
      change(m);
      expect(unreadable(JSON.parse(JSON.stringify(m)))).toBeNull(); // it opens

      expect(validate(m, LIB).filter((i) => i.level === "error").map((i) => [i.code, i.message])).toEqual([[code, message]]);
      const [mark, ...others] = marks(m, LIB);
      expect(others).toEqual([]);
      expect(mark.texts.map((t) => t.text)).toEqual(words);
      expect(mark.id).toBe(validate(m, LIB)[0].ref); // a click on the line selects the thing with the red box
      for (const t of mark.texts) expect(t.em * 0.62 * t.text.length).toBeLessThan(MARK_MM);

      const out = outputs(m);
      for (const [what, x] of Object.entries(out)) expect(broken(x), what).toBe(false);
      for (const word of words) expect(out.svg).toContain(`>${word}</text>`);
    });
  }

  it("the red box stands where the thing is; for a cap at its end of the set", () => {
    const m = good();
    m.elements[0].lib_key = "gone";
    Object.assign(m.groups[0], { cap_start_key: "gone", cap_end_key: "thin" });
    const run = groupLayout(m.groups[0], LIB)!;
    const [part, start, end] = marks(m, LIB);
    expect(part).toMatchObject({ id: "a", kind: "element", whole: true, box: { x: 100, y: 200, w: MARK_MM, h: MARK_MM } });
    expect(start).toMatchObject({ id: "set", whole: false, box: { x: run.bbox.x - MARK_MM, y: run.railY - MARK_MM / 2 } });
    expect(end).toMatchObject({ id: "set", whole: false, box: { x: run.bbox.x + run.bbox.w } });
    expect(run.pieces).toHaveLength(12); // the set itself is drawn
  });

  it("a plate of 0 mm still gives a page", () => {
    const m = good();
    m.plate = { ...m.plate, width_mm: 0, height_mm: 0 };
    expect(validate(m, LIB)[0]).toMatchObject({ code: "BAD_PLATE_SIZE", message: "The plate is 0 × 0 mm" });
    const { svg, a4, a3 } = outputs(m);
    for (const x of [svg, a4, a3]) expect(broken(x)).toBe(false);
  });

  it("its size isn't known, so it overlaps nothing, but a sweep picks it up", () => {
    const m = good();
    m.elements[0] = { ...m.elements[0], lib_key: "gone", x_mm: 132 }; // on top of RL2
    expect(findOverlaps(m, LIB).pairs).toEqual([]);
    expect(marqueeSelect(m, LIB, 120, 190, 300, 290).map((s) => s.id)).toContain("a");
  });
});

describe("a part that is missing from the library", () => {
  /** RL1, RL2 and the start cap of the set are gone. */
  const m = good();
  for (const e of m.elements) e.lib_key = "gone";
  m.groups[0].cap_start_key = "gone";

  it("is one line in the list, with the places that use it", () => {
    expect(validate(m, LIB).map((i) => i.message)).toEqual([`Part missing from the library. Used by "RL1", "RL2", set "B101-B112"`]);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, kind: "element" as const, name: `"RL${i + 1}"` }));
    expect(listed(many)).toBe(`"RL1", "RL2", "RL3" and 9 more`);
    expect(listed(many.slice(0, 3))).toBe(`"RL1", "RL2", "RL3"`);
  });

  it("is in the parts list, at the top, with its tags and quantity", () => {
    const [first, ...rest] = buildBom(m, LIB).rows;
    expect(first).toMatchObject({ description: "PART MISSING FROM THE LIBRARY", qty: 3, missing: true });
    expect(itemNo(first)).toContain("RL1");
    expect(rest.some((r) => r.missing)).toBe(false);
  });

  it("on a door of the cabinet it counts, too", () => {
    const parts = [{ id: "p1", kind: "own" as const, on: "front" as const, x_mm: 100, y_mm: 100, width_mm: 10, height_mm: 10, tag: "Q1", text: "", lib_key: "gone" }, { id: "p2", kind: "lamp" as const, on: "front" as const, x_mm: 200, y_mm: 100, width_mm: 29, height_mm: 29, tag: "H1", text: "" }];
    const on: LayoutModel = { ...m, cabinet: { drawing: exampleCabinet(), parts } };
    expect(placesOf(on, "gone").map((p) => [p.id, p.kind, p.name]).pop()).toEqual(["p1", "door", '"Q1"']);
    expect(placesOf(on, "relay").some((p) => p.kind === "door")).toBe(false);
    expect(allPlaces(on).filter((p) => p.kind === "door").map((p) => p.name)).toEqual(['"Q1"', '"H1"']);
    expect([usedKeys(on).has("gone"), usedKeys({ ...on, elements: [], groups: [] }).has("gone"), plateKeys({ ...on, elements: [], groups: [] }).size]).toEqual([true, true, 0]);
    expect(replacePart(on, "gone", "relay").cabinet!.parts!.map((p) => p.lib_key)).toEqual(["relay", undefined]);
    expect(replacePart({ ...m, cabinet: { drawing: exampleCabinet() } }, "gone", "relay").cabinet).toEqual({ drawing: exampleCabinet() });
    expect("cabinet" in replacePart(m, "gone", "relay")).toBe(false);
  });

  it("another part takes all its places at once", () => {
    const fixed = replacePart(m, "gone", "relay");
    expect(placesOf(fixed, "relay").map((p) => p.id)).toEqual(["a", "b", "set"]);
    expect(fixed.groups[0]).toMatchObject({ lib_key: "term", cap_start_key: "relay" });
    expect(mistakes(validate(fixed, LIB))).toBe(0);
  });
});
