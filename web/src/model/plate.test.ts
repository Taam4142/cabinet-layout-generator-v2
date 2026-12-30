import { describe, it, expect } from "vitest";
import { resizePlate, resizePlateWithDucts } from "./plate";
import { newModel } from "./factory";
import { addElement } from "./edit";
import { detectRows } from "./rows";
import { SEED_LIBRARY } from "./library";
import type { Duct, LayoutModel } from "./types";

const h = (id: string, y: number, over: Partial<Duct> = {}): Duct =>
  ({ id, x_mm: 60, y_mm: y, length_mm: 680, width_mm: 40, label_h_mm: 60, rot_deg: 0, ...over });
const side = (id: string, x: number) => h(id, 0, { x_mm: x, length_mm: 1500, width_mm: 60, rot_deg: 90 });
/** 800 × 1500: side ducts 0..60 and 740..800, row ducts between them, the last one along the bottom edge */
const m: LayoutModel = {
  ...resizePlate(newModel("T"), { width_mm: 800, height_mm: 1500 }),
  ducts: [side("WW_L", 0), side("WW_R", 740), h("top", 0), h("mid", 500), h("low", 1460)],
};
const d = (r: LayoutModel | null, id: string) => r!.ducts.find((x) => x.id === id)!;

describe("the ducts follow a new plate size", () => {
  it("wider: the right duct moves, the row ducts reach it again", () => {
    const r = resizePlateWithDucts(m, { width_mm: 1000 });
    expect(r!.plate.width_mm).toBe(1000);
    expect(d(r, "WW_R").x_mm).toBe(940);
    expect(["top", "mid", "low"].map((id) => d(r, id).length_mm)).toEqual([880, 880, 880]);
    expect(d(r, "WW_L")).toBe(d(m, "WW_L")); // untouched
  });

  it("higher: the bottom duct moves, the side ducts get longer, the other rows stay", () => {
    const r = resizePlateWithDucts(m, { height_mm: 1600 });
    expect(d(r, "low").y_mm).toBe(1560);
    expect([d(r, "WW_L").length_mm, d(r, "WW_R").length_mm]).toEqual([1600, 1600]);
    expect(detectRows(r!).map((x) => x.height)).toEqual([460, 1020]); // only the last row has more room
  });

  it("smaller works the same way, and no duct gets shorter than 10 mm", () => {
    expect(d(resizePlateWithDucts(m, { width_mm: 600 }), "mid").length_mm).toBe(480);
    expect(d(resizePlateWithDucts(m, { width_mm: 100 }), "mid").length_mm).toBe(10);
  });

  it("a duct from edge to edge, and one that ends short of the edge", () => {
    const o = { ...m, ducts: [h("full", 0, { x_mm: 0, length_mm: 800 }), h("short", 500, { length_mm: 300 })] };
    const r = resizePlateWithDucts(o, { width_mm: 1000 });
    expect(d(r, "full").length_mm).toBe(1000);
    expect(d(r, "short")).toBe(d(o, "short"));
  });

  it("nothing touches the edge that moves: there is nothing to ask", () => {
    const o = { ...m, ducts: [h("short", 500, { length_mm: 300 })] };
    expect(resizePlateWithDucts(o, { width_mm: 1000 })).toBeNull();
    expect(resizePlateWithDucts(m, { width_mm: 800 })).toBeNull(); // the same size
  });

  it("parts never move, and without the ducts only the plate changes", () => {
    const p = addElement(m, "relay_24vdc_2c", SEED_LIBRARY, 700, 600).model;
    expect(resizePlateWithDucts(p, { width_mm: 1000 })!.elements).toBe(p.elements);
    expect(resizePlate(p, { width_mm: 1000 })).toEqual({ ...p, plate: { ...p.plate, width_mm: 1000 } });
  });

  it("a duct that was moved by a hair still counts as touching", () => {
    const o = { ...m, ducts: m.ducts.map((x) => (x.id === "mid" ? { ...x, length_mm: 679.6 } : x)) };
    expect(d(resizePlateWithDucts(o, { width_mm: 1000 }), "mid").length_mm).toBe(879.6);
  });
});
