import { describe, it, expect } from "vitest";
import { gapBefore, setGapBefore } from "./gap";
import { packRow } from "./rows";
import type { Duct, Element, Group, LayoutModel, Library } from "./types";

const LIB: Library = {
  relay: { lib_key: "relay", source: "rect", name: "Relay", band: 3, width_mm: 20, height_mm: 80 },
  term: { lib_key: "term", source: "rect", name: "DS2.5", band: 4, width_mm: 5, height_mm: 50 },
  plate: { lib_key: "plate", source: "rect", name: "", label_plate: true, width_mm: 20, height_mm: 80 },
};
const el = (id: string, x: number, over: Partial<Element> = {}): Element => ({
  id, lib_key: "relay", tag: id, x_mm: x, y_mm: 100, rot_deg: 0,
  gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false, ...over,
});
const side = (id: string, x: number, over: Partial<Duct> = {}): Duct =>
  ({ id, x_mm: x, y_mm: 0, length_mm: 1000, width_mm: 60, label_h_mm: 60, rot_deg: 90, ...over });
const strip: Group = { id: "s", kind: "set", lib_key: "term", count: 4, internal_gap_mm: 0, tag_start: null, tag_step: 1,
  x_mm: 200, y_mm: 115, rot_deg: 0, exploded: false, label_id: null }; // 200..220, rail 140 like the relays
const layout = (elements: Element[], over: Partial<LayoutModel> = {}): LayoutModel => ({
  project: { id: "p", name: "T", panel_tag: "", rev: "A" },
  plate: { width_mm: 800, height_mm: 1000, origin: "top_left" },
  defaults: { gap_between_equipment_mm: 0.1, clearance_equipment_to_duct_mm: 3 },
  ducts: [side("L", 0), side("R", 740)], elements, groups: [strip], labels: [],
  display: { show_row_clearance_dims: true, snap_enabled: true }, ...over,
});
// duct 0..60, a 63..83, b 83.1..103.1, c 150..170 (moved by hand), set 200..220, d 230..250; another row below
const m = layout([el("a", 63), el("b", 83.1), el("c", 150), el("d", 230), el("other", 90, { y_mm: 500 })]);
const x = (r: LayoutModel) => Object.fromEntries([...r.elements.map((e) => [e.id, e.x_mm]), ...r.groups.map((g) => [g.id, g.x_mm])]);

describe("gap before a part", () => {
  it("is what you see: to the part, the set or the duct on its left", () => {
    expect(gapBefore(m, LIB, "b")).toBe(0.1);
    expect(gapBefore(m, LIB, "c")).toBe(46.9); // not the 0.1 it was made with
    expect(gapBefore(m, LIB, "d")).toBe(10); // behind the set
    expect(gapBefore(m, LIB, "a")).toBe(3); // behind the duct
  });

  it("without a duct it counts from the edge of the plate, and an overlap is less than 0", () => {
    expect(gapBefore(layout([el("a", 63)], { ducts: [] }), LIB, "a")).toBe(63);
    expect(gapBefore(layout([el("a", 63), el("b", 80)]), LIB, "b")).toBe(-3);
  });

  it("moves the part and everything right of it in its row, sets too, and keeps their distances", () => {
    expect(x(setGapBefore(m, LIB, "b", 20))).toEqual({ a: 63, b: 103, c: 169.9, s: 219.9, d: 249.9, other: 90 });
  });

  it("moves back exactly, without rounding dust", () => {
    expect(x(setGapBefore(setGapBefore(m, LIB, "b", 20), LIB, "b", 0.1))).toEqual(x(m));
  });

  it("the first part of a row counts from the duct", () => {
    expect(x(setGapBefore(m, LIB, "a", 13))).toEqual({ a: 73, b: 93.1, c: 160, s: 210, d: 240, other: 90 });
  });

  it("ends at the next vertical duct: behind it is another row", () => {
    const two = layout([el("a", 63), el("b", 400)], { ducts: [side("L", 0), side("M", 300), side("R", 740)], groups: [] });
    expect(x(setGapBefore(two, LIB, "a", 10))).toEqual({ a: 70, b: 400 });
    expect(gapBefore(two, LIB, "b")).toBe(40);
  });

  it("a duct beside another row is not in the way", () => {
    const low = layout([el("a", 63), el("b", 400)], { ducts: [side("L", 0), side("M", 300, { y_mm: 400, length_mm: 600 })], groups: [] });
    expect(x(setGapBefore(low, LIB, "a", 10))).toEqual({ a: 70, b: 407 });
  });

  it("a stopper and its label plate stay together, and are not each other's neighbour", () => {
    const pair = layout([el("a", 63), el("st", 90, { pair_id: "p" }), el("lb", 90, { pair_id: "p", lib_key: "plate" })], { groups: [] });
    expect(gapBefore(pair, LIB, "st")).toBe(7);
    expect(x(setGapBefore(pair, LIB, "st", 1))).toEqual({ a: 63, st: 84, lb: 84 });
  });

  it("a locked part stays where it is", () => {
    const locked = layout([el("a", 63), el("b", 83.1), el("c", 150, { locked: true })], { groups: [] });
    expect(x(setGapBefore(locked, LIB, "b", 5))).toEqual({ a: 63, b: 88, c: 150 });
    expect(setGapBefore(locked, LIB, "c", 5)).toBe(locked);
  });

  it("a part that is missing from the library has no gap", () => {
    const gone = layout([el("a", 63, { lib_key: "gone" })]);
    expect(gapBefore(gone, LIB, "a")).toBeNull();
    expect(setGapBefore(gone, LIB, "a", 5)).toBe(gone);
  });

  it("Pack keeps a typed gap, also of the first part, and closes the others", () => {
    const rows = [100 - 60, 300].map((y, i): Duct => ({ id: `h${i}`, x_mm: 60, y_mm: y, length_mm: 680, width_mm: 40, label_h_mm: 60, rot_deg: 0 }));
    const base = { ...m, ducts: [...m.ducts, ...rows], elements: m.elements.filter((e) => e.id !== "other") };
    const typed = setGapBefore(setGapBefore(base, LIB, "b", 20), LIB, "a", 10);
    expect(x(packRow(typed, LIB, 0).model)).toEqual({ a: 70, b: 110, c: 130.1, s: 150.2, d: 170.3 });
    expect(x(packRow(base, LIB, 0).model).a).toBe(63); // nothing typed: the clearance to the duct
  });
});
