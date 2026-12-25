import { describe, it, expect } from "vitest";
import { validate, mistakes, unreadable } from "./validate";
import { buildDemo } from "../demo";
import { newModel } from "./factory";
import { SEED_LIBRARY } from "./library";
import type { LayoutModel } from "./types";

function baseModel(): LayoutModel {
  return newModel("Test", "tall_floor");
}

describe("validate", () => {
  it("a fresh model from the factory is error-free", () => {
    const issues = validate(baseModel(), SEED_LIBRARY);
    expect(mistakes(issues)).toBe(0);
  });

  it("flags an unresolved lib_key as an error", () => {
    const m = baseModel();
    m.elements.push({
      id: "e1", lib_key: "does_not_exist", tag: "X", x_mm: 70, y_mm: 100, rot_deg: 0,
      gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
    });
    const issues = validate(m, SEED_LIBRARY);
    expect(issues.some((i) => i.code === "MISSING_PART")).toBe(true);
    expect(mistakes(issues)).toBe(1);
  });

  it("warns (not errors) on geometrically-tight duct clearance — warn-but-allow", () => {
    // left side duct occupies x 0..60; place a relay 1mm from its edge (gap 1 < 3 required)
    const m = baseModel();
    m.elements.push({
      id: "e1", lib_key: "relay_24vdc_2c", tag: "RL1",
      x_mm: 61, y_mm: 300, rot_deg: 0,
      gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
    });
    const issues = validate(m, SEED_LIBRARY);
    expect(issues.some((i) => i.code === "CLEARANCE_TIGHT" && i.level === "warning")).toBe(true);
    expect(mistakes(issues)).toBe(0);
  });

  it("warns (not errors) when an element extends off the plate — warn-but-allow", () => {
    const m = baseModel();
    m.elements.push({
      id: "e1", lib_key: "relay_24vdc_2c", tag: "RL1",
      x_mm: m.plate.width_mm - 2, y_mm: 100, rot_deg: 0,
      gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
    });
    const issues = validate(m, SEED_LIBRARY);
    expect(issues.some((i) => i.code === "OFF_PLATE" && i.level === "warning")).toBe(true);
    expect(mistakes(issues)).toBe(0);
  });

  it("warns about sets and ducts beyond the plate", () => {
    const m = baseModel();
    m.groups.push({
      id: "g1", kind: "set", lib_key: "term_degson_2c_2_5", count: 12, internal_gap_mm: 0.1, tag_start: "B101", tag_step: 1,
      x_mm: 900, y_mm: 300, rot_deg: 0, exploded: false, label_id: null,
    });
    const off = () => validate(m, SEED_LIBRARY).filter((i) => i.code === "OFF_PLATE").map((i) => [i.level, i.ref, i.message]);
    expect(off()).toEqual([["warning", "g1", 'Set "B101-B112" extends beyond the plate']]);
    m.groups = [];
    expect(off()).toEqual([]);
    m.plate.width_mm = 600; // the ducts stay where they are
    expect(off()).toEqual([["warning", "WW_R", "Wire duct at X 740, Y 0 extends beyond the plate"]]);
  });

  it("warns about a tag that is used twice, and says where", () => {
    const m = baseModel();
    const set = (id: string, y_mm: number, tag_start: string) => ({
      id, kind: "set" as const, lib_key: "term_degson_2c_2_5", count: 12, internal_gap_mm: 0.1, tag_start, tag_step: 1,
      x_mm: 70, y_mm, rot_deg: 0, exploded: false, label_id: null,
    });
    m.groups.push(set("g1", 300, "B101"), set("g2", 500, "B101"));
    const twice = () => validate(m, SEED_LIBRARY).filter((i) => i.code === "TAG_TWICE").map((i) => [i.level, i.ref, i.message]);
    expect(twice()).toEqual([["warning", "g2", '"B101-B112" is used twice: set at X 70, Y 300, set at X 70, Y 500']]);
    m.groups[1] = set("g2", 500, "B113");
    expect(twice()).toEqual([]);
  });

  it("flags duplicate ids and bad label anchors", () => {
    const m = baseModel();
    m.elements.push({
      id: "dup", lib_key: "relay_24vdc_2c", tag: "RL1", x_mm: 70, y_mm: 100, rot_deg: 0,
      gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
    });
    m.labels.push({ id: "dup", text: "x", anchor: "element:nope", dx_mm: 0, dy_mm: 0, rot_deg: 0 });
    const issues = validate(m, SEED_LIBRARY);
    expect(issues.some((i) => i.code === "DUPLICATE_ID")).toBe(true);
    expect(issues.some((i) => i.code === "BAD_ANCHOR")).toBe(true);
  });
});

describe("what can't be opened", () => {
  const damaged = (change: (m: Record<string, unknown> & LayoutModel) => void) => {
    const m = buildDemo() as Record<string, unknown> & LayoutModel;
    change(m);
    return unreadable(JSON.parse(JSON.stringify(m)));
  };

  it("everything the app makes can be opened", () => {
    expect(unreadable(baseModel())).toBeNull();
    expect(unreadable(buildDemo())).toBeNull();
  });

  it("a layout with mistakes is not damaged: it must open to be repaired", () => {
    expect(damaged((m) => { m.ducts[0].length_mm = 0; m.plate.width_mm = 0; m.elements[0].lib_key = "gone"; m.labels = []; })).toBeNull();
  });

  it("something else than a layout", () => {
    for (const x of [null, undefined, 5, "text", [], {}, { project: {}, plate: null }]) expect(unreadable(x)).toMatch(/isn't a layout/);
  });

  it("a list or a number is missing: it says which", () => {
    expect(damaged((m) => { delete (m as Partial<LayoutModel>).ducts; })).toMatch(/damaged \(ducts\)/);
    expect(damaged((m) => { m.elements[1].x_mm = NaN; })).toMatch(/damaged \(elements x_mm\)/); // NaN is null in a file
    expect(damaged((m) => { delete (m.plate as Partial<LayoutModel["plate"]>).height_mm; })).toMatch(/damaged \(plate size\)/);
    expect(damaged((m) => { (m.groups as unknown[]).push(null); })).toMatch(/damaged \(groups\)/);
    expect(damaged((m) => { (m.labels as unknown[]).push({ id: "l", dx_mm: 0, dy_mm: 0 }); })).toMatch(/damaged \(labels\)/);
  });

  it("another zero point", () => {
    expect(damaged((m) => { (m.plate as { origin: string }).origin = "bottom_left"; })).toMatch(/top left/);
  });
});

describe("title block", () => {
  it("a field whose letters get too small to read is flagged", () => {
    const m = newModel("X", "tall_floor");
    expect(validate(m, {}).filter((i) => i.code === "TITLE_SMALL")).toEqual([]);
    m.project.chk = "SOMCHAI PONGSAKORN";
    expect(validate(m, {}).find((i) => i.code === "TITLE_SMALL")?.message)
      .toBe("Chk is too long for the title block: on A3 its letters are only 0.3 mm high");
  });
});
