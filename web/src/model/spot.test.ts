import { describe, it, expect } from "vitest";
import { toFreeSpot } from "./spot";
import { addElement, addSet } from "./edit";
import { newModel } from "./factory";
import { findOverlaps, tightClearances } from "./overlap";
import { validate } from "./validate";
import type { Duct, LayoutModel, Library } from "./types";

const LIB: Library = {
  mcb: { lib_key: "mcb", source: "rect", name: "MCB", band: 1, width_mm: 36, height_mm: 85, rail_offset_mm: 42.5 },
  relay: { lib_key: "relay", source: "rect", name: "Relay", band: 3, width_mm: 15.5, height_mm: 80 },
  tall: { lib_key: "tall", source: "rect", name: "PSU", band: 1, width_mm: 40, height_mm: 180 },
  term: { lib_key: "term", source: "rect", name: "DS2.5", band: 4, width_mm: 5.2, height_mm: 52 },
};
const duct = (id: string, y: number): Duct => ({ id, x_mm: 60, y_mm: y, length_mm: 580, width_mm: 40, label_h_mm: 60, rot_deg: 0 });
/** rows: 40..200 (centre 120), 240..400 (320), 440..600 (520) */
const withRows = (): LayoutModel => {
  const m = newModel("T");
  return { ...m, ducts: [...m.ducts, duct("h1", 0), duct("h2", 200), duct("h3", 400), duct("h4", 600)] };
};
/** Add like the app does; the new part is selected afterwards. */
const add = (m: LayoutModel, key: string, near: string | null = null) => {
  const r = addElement(m, key, LIB);
  return { model: toFreeSpot(r.model, LIB, r.id, near)!, id: r.id };
};
const last = (m: LayoutModel) => { const e = m.elements[m.elements.length - 1]; return [e.x_mm, e.y_mm]; };

describe("a new part finds a free place", () => {
  it("the first one: behind the duct, on the middle line of the first row", () => {
    expect(last(add(withRows(), "mcb").model)).toEqual([63, 77.5]);
  });

  it("the next ones stand beside it on the same rail line", () => {
    let r = add(withRows(), "mcb");
    r = add(r.model, "mcb", r.id);
    expect(last(r.model)).toEqual([99.1, 77.5]);
    r = add(r.model, "relay", r.id);
    expect(last(r.model)).toEqual([135.2, 80]); // another height, the same rail line
  });

  it("goes to the row that has such parts, whatever is selected", () => {
    let m = withRows();
    m = addElement(m, "relay", LIB, 63, 280).model;
    const sel = addElement(m, "mcb", LIB, 63, 77.5);
    expect(last(add(sel.model, "relay", sel.id).model)).toEqual([78.6, 280]);
  });

  it("uses the rail line of the row, also when that isn't the middle", () => {
    const m = addElement(withRows(), "mcb", LIB, 63, 60).model; // rail line at 102.5
    expect(last(add(m, "mcb").model)).toEqual([99.1, 60]);
  });

  it("goes behind a set, and behind the selected part first", () => {
    let m = addSet(withRows(), "term", 10, { x_mm: 63, y_mm: 494 }).model; // 63..115.9
    expect(last(add(m, "term").model)).toEqual([116, 494]);
    m = addElement(m, "term", LIB, 300, 494).model;
    const id = m.elements[0].id;
    expect(last(add(m, "term", id).model)).toEqual([305.3, 494]);
  });

  it("goes behind the last one of its kind, not into a hole on the left", () => {
    let m = addElement(withRows(), "term", LIB, 70, 494).model; // 7 mm free between the duct and it
    m = addElement(m, "relay", LIB, 300, 480).model;
    expect(last(add(m, "term").model)).toEqual([75.3, 494]);
    expect(last(add(m, "mcb").model)).toEqual([63, 77.5]); // no such part anywhere: the first row
  });

  it("a set finds one too, with its caps: a high cap decides", () => {
    const m = add(withRows(), "mcb").model; // 63..99, rail line 120
    const s = addSet(m, "term", 5, { cap_start_key: "relay", cap_end_key: "mcb" });
    const g = toFreeSpot(s.model, LIB, s.id)!.groups[0];
    expect([g.x_mm, g.y_mm]).toEqual([99.1, 94]); // on the same rail line: 120 - 52 / 2
    expect(findOverlaps(toFreeSpot(s.model, LIB, s.id)!, LIB).pairs).toEqual([]);
    const high = addSet(m, "term", 5, { cap_start_key: "tall" }); // 180 high: in no row
    expect(findOverlaps(toFreeSpot(high.model, LIB, high.id) ?? high.model, LIB).pairs).toEqual([]);
  });

  it("takes the next row when it doesn't fit: too wide or too high", () => {
    let r = add(withRows(), "mcb");
    for (let i = 0; i < 25; i += 1) r = add(r.model, "mcb", r.id);
    expect(r.model.elements.filter((e) => e.y_mm === 77.5)).toHaveLength(15); // 577 mm of room, 36.1 each
    expect(r.model.elements.filter((e) => e.y_mm === 277.5)).toHaveLength(11);
    const m = withRows();
    const high = { ...m, ducts: m.ducts.map((d) => (d.id === "h4" ? { ...d, y_mm: 640 } : d)) }; // only row 3 is 200 high
    expect(last(add(high, "tall").model)).toEqual([63, 450]);
  });

  it("a plate without rows: beside the last one, then the next line", () => {
    let r = add(newModel("T"), "mcb");
    expect(last(r.model)).toEqual([63, 10]);
    for (let i = 0; i < 20; i += 1) r = add(r.model, "mcb", r.id);
    expect(findOverlaps(r.model, LIB).pairs).toEqual([]);
    expect(new Set(r.model.elements.map((e) => e.y_mm)).size).toBeGreaterThan(1);
  });

  it("never lands on something or too close to a duct, whatever comes in whatever order", () => {
    let r = add(withRows(), "mcb");
    const keys = ["relay", "term", "tall", "mcb", "term", "relay", "relay", "mcb"];
    for (let i = 0; i < 120; i += 1) r = add(r.model, keys[i % keys.length], i % 3 ? r.id : null);
    expect(findOverlaps(r.model, LIB).pairs).toEqual([]);
    expect(tightClearances(r.model, LIB)).toEqual([]);
    expect(validate(r.model, LIB).filter((i) => i.code === "OFF_PLATE")).toEqual([]);
  });

  it("says when the plate is full", () => {
    const m = { ...newModel("T"), plate: { width_mm: 150, height_mm: 90, origin: "top_left" as const }, ducts: [] };
    const r = addElement(m, "tall", LIB);
    expect(toFreeSpot(r.model, LIB, r.id)).toBeNull();
  });

  it("a part that can't be drawn stays where it is: it is a mistake of its own", () => {
    const r = addElement(withRows(), "gone", LIB);
    expect(toFreeSpot(r.model, LIB, r.id)).toBe(r.model);
  });
});
