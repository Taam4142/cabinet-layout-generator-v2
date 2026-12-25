import { describe, expect, it } from "vitest";
import { newModel } from "./factory";
import { hintFor } from "./hint";
import type { Element, Group, LayoutModel, Library } from "./types";

const LIB: Library = {
  plc: { lib_key: "plc", source: "rect", name: "PLC FC6A-D16", band: 2, width_mm: 70, height_mm: 100 },
  term: { lib_key: "term", source: "rect", name: "DS2.5", band: 4, width_mm: 5, height_mm: 50 },
  cap: { lib_key: "cap", source: "rect", name: "End cover", band: 4, width_mm: 2, height_mm: 60 },
};
const el = (id: string, lib_key: string, tag: string, rot_deg = 0): Element => ({
  id, lib_key, tag, x_mm: 100, y_mm: 200, rot_deg, gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false,
});
const set: Group = {
  id: "g", kind: "set", lib_key: "term", count: 12, internal_gap_mm: 0, tag_start: "X101", tag_step: 1,
  x_mm: 300, y_mm: 200, rot_deg: 0, exploded: false, label_id: null, cap_start_key: "cap",
};
const M: LayoutModel = { ...newModel("T"), elements: [el("e1", "plc", "PLC01"), el("e2", "plc", "", 90), el("e3", "gone", "QF02")], groups: [set] };

describe("hintFor", () => {
  it("gives the tag and the part, and the box it stands above", () => {
    expect(hintFor(M, LIB, "element", "e1", 0)).toEqual({ tag: "PLC01", name: "PLC FC6A-D16", box: { x: 100, y: 200, w: 70, h: 100 } });
    expect(hintFor(M, LIB, "element", "e2", 0)).toEqual({ tag: "", name: "PLC FC6A-D16", box: { x: 100, y: 200, w: 100, h: 70 } });
  });

  it("in a set it is the piece under the mouse", () => {
    const at = (x: number) => { const h = hintFor(M, LIB, "group", "g", x)!; return [h.tag, h.name, h.box.x]; };
    expect(at(301)).toEqual(["", "End cover", 300]);
    expect(at(303)).toEqual(["X101", "DS2.5", 302]);
    expect(at(359)).toEqual(["X112", "DS2.5", 357]);
    expect(at(999)).toEqual(["X112", "DS2.5", 357]); // the frame of the set is a little wider than its last piece
    expect(hintFor({ ...M, groups: [{ ...set, tag_start: null }] }, LIB, "group", "g", 303)!.tag).toBe("");
  });

  it("says what a red box says, and nothing about ducts, labels and what is gone", () => {
    expect(hintFor(M, LIB, "element", "e3", 0)).toMatchObject({ tag: "", name: "QF02 PART MISSING", box: { x: 100, y: 200 } });
    expect(hintFor(M, LIB, "duct", M.ducts[0]?.id ?? "WW_L", 0)).toBeNull();
    expect(hintFor(M, LIB, "label", "l1", 0)).toBeNull();
    expect(hintFor(M, LIB, "element", "nobody", 0)).toBeNull();
    expect(hintFor(M, LIB, "group", "nobody", 0)).toBeNull();
  });
});
