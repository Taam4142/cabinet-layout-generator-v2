import { describe, it, expect } from "vitest";
import { findOverlaps, tightClearances } from "./overlap";
import { newModel } from "./factory";
import { addElement, addSet, moveEntity, updateElement } from "./edit";
import { SEED_LIBRARY } from "./library";

describe("findOverlaps", () => {
  it("a fresh model (side ducts only) has no overlaps", () => {
    expect(findOverlaps(newModel("T", "tall_floor"), SEED_LIBRARY).pairs).toHaveLength(0);
  });

  it("flags two elements stacked on the same spot", () => {
    let { model } = addElement(newModel("T"), "mcp_2p", SEED_LIBRARY, 100, 200);
    const a = model.elements[0];
    const added = addElement(model, "mcb_3p", SEED_LIBRARY, 100, 200);
    model = added.model;
    const res = findOverlaps(model, SEED_LIBRARY);
    expect(res.pairs).toHaveLength(1);
    expect(res.ids.has(a.id)).toBe(true);
    expect(res.ids.has(added.id)).toBe(true);
  });

  it("does NOT flag elements that merely touch edge-to-edge", () => {
    // mcp_2p is 36mm wide; place the second exactly at the first's right edge
    const seed = addElement(newModel("T"), "mcp_2p", SEED_LIBRARY, 100, 200);
    const model = moveEntity(seed.model, "element", seed.id, 100, 200);
    const added = addElement(model, "mcp_2p", SEED_LIBRARY, 136, 200);
    expect(findOverlaps(added.model, SEED_LIBRARY).pairs).toHaveLength(0);
  });

  it("flags an element dragged onto a side duct", () => {
    // left side duct occupies x 0..60; place an element overlapping it
    const { model } = addElement(newModel("T", "tall_floor"), "relay_24vdc_2c", SEED_LIBRARY, 50, 300);
    const res = findOverlaps(model, SEED_LIBRARY);
    expect(res.pairs.length).toBeGreaterThanOrEqual(1);
  });

  it("does NOT flag a label plate coincident with its stopper (by design)", () => {
    const a = addElement(newModel("T"), "term_stopper", SEED_LIBRARY, 200, 300);
    const b = addElement(a.model, "term_stopper_label", SEED_LIBRARY, 200, 300); // same spot
    expect(findOverlaps(b.model, SEED_LIBRARY).pairs).toHaveLength(0);
  });
});

describe("tightClearances", () => {
  const tight = (m: ReturnType<typeof newModel>) => tightClearances(m, SEED_LIBRARY).map((b) => [b.id, b.clearance]);
  const relay = (x: number) => addElement(newModel("T", "tall_floor"), "relay_24vdc_2c", SEED_LIBRARY, x, 300); // the side duct ends at 60
  const strip = (x: number) => addSet(newModel("T", "tall_floor"), "term_degson_2c_2_5", 5, { x_mm: x, y_mm: 300 });

  it("less room than the part needs, down to touching the duct", () => {
    for (const x of [60, 60.1, 62.9]) { const { model, id } = relay(x); expect(tight(model), `x ${x}`).toEqual([[id, 3]]); }
    for (const x of [63, 80]) expect(tight(relay(x).model), `x ${x}`).toEqual([]);
  });
  it("a set too, with the distance of the layout", () => {
    for (const x of [60, 62.9]) { const { model, id } = strip(x); expect(tight(model), `x ${x}`).toEqual([[id, 3]]); }
    expect(tight(strip(63).model)).toEqual([]);
  });
  it("on the duct is an overlap, not a tight place", () => {
    const { model } = relay(59);
    expect(tight(model)).toEqual([]);
    expect(findOverlaps(model, SEED_LIBRARY).pairs).toHaveLength(1);
  });
  it("0 mm typed for a part: it may touch", () => {
    const { model, id } = relay(60);
    expect(tight(updateElement(model, id, { clearance_to_duct_mm: 0 }))).toEqual([]);
  });
  it("exactly the distance is enough, whatever the rounding says", () => {
    const { model } = relay(6.6);
    model.ducts = [{ ...model.ducts[0], width_mm: 3.6 }];
    expect(6.6 - 3.6).toBeLessThan(3);
    expect(tight(model)).toEqual([]);
  });
});
