import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { nutsBehind, ownPanel, tooBig, withCabinet } from "./cabinetPanel";
import { newModel } from "./factory";
import { resizePlate } from "./plate";
import type { Cabinet } from "./types";
import { mistakes, unreadable, validate } from "./validate";

const cabinet = exampleCabinet(); // its own panel: 550 × 800
const places = (c: Cabinet, width_mm: number, height_mm: number) =>
  nutsBehind(resizePlate(newModel("T", "tall_floor", c), { width_mm, height_mm })).map((n) => [n.x_mm, n.y_mm, n.d_mm]);

describe("a new layout", () => {
  it("starts with a panel of 700 × 1500 between two side ducts, in no cabinet", () => {
    const m = newModel("T");
    expect(m.plate).toEqual({ width_mm: 700, height_mm: 1500, origin: "top_left" });
    expect(m.ducts.map((d) => [d.x_mm, d.y_mm, d.length_mm, d.width_mm])).toEqual([[0, 0, 1500, 60], [640, 0, 1500, 60]]);
    expect("cabinet" in m).toBe(false);
  });

  it("in a cabinet it starts with the panel of that cabinet", () => {
    const m = newModel("T", "tall_floor", cabinet);
    expect(m.plate).toEqual({ width_mm: 550, height_mm: 800, origin: "top_left" });
    expect(m.ducts.map((d) => [d.x_mm, d.y_mm, d.length_mm, d.width_mm])).toEqual([[0, 0, 800, 60], [490, 0, 800, 60]]);
    expect(m.cabinet).toEqual({ drawing: cabinet });
    expect(unreadable(JSON.parse(JSON.stringify(m)))).toBeNull();
    expect(validate(m, {})).toEqual([]);
  });

  it("whole mm, also when the drawing isn't that exact", () => {
    const pdf = exampleCabinet();
    Object.assign(pdf.geometry.panel, { width_mm: 700.1, height_mm: 1499.67 });
    expect(ownPanel(pdf)).toEqual({ width_mm: 700, height_mm: 1500 });
    expect(validate(newModel("T", "tall_floor", pdf), {})).toEqual([]);
  });
});

describe("the nuts behind the panel", () => {
  it("the cabinet's own panel: where the cabinet has them", () => {
    expect(places(cabinet, 550, 800)).toEqual([[20, 13, 14], [530, 13, 14], [20, 787, 14], [530, 787, 14]]);
  });

  it("another panel is in the middle, and the nuts stay in their place in the cabinet", () => {
    expect(places(cabinet, 650, 900)).toEqual([[70, 63, 14], [580, 63, 14], [70, 837, 14], [580, 837, 14]]);
    expect(places(cabinet, 500, 700)).toEqual([[-5, -37, 14], [505, -37, 14], [-5, 737, 14], [505, 737, 14]]); // it doesn't reach them
  });

  it("no cabinet, or one without nuts: none", () => {
    expect(nutsBehind(newModel("T"))).toEqual([]);
    expect(places({ ...cabinet, geometry: { ...cabinet.geometry, nuts: [] } }, 550, 800)).toEqual([]);
  });

  it("a nut that can't be drawn is a mistake in the list, the others are there", () => {
    const bad = exampleCabinet();
    bad.geometry.nuts[1].d_mm = -14;
    expect(places(bad, 550, 800)).toHaveLength(3);
    expect(validate(newModel("T", "tall_floor", bad), {}).map((i) => i.message)).toEqual(["A nut of the cabinet EX-06 is -14 mm"]);
  });
});

describe("a panel that is too big for the cabinet", () => {
  const issues = (width_mm: number, height_mm: number, c = cabinet) => validate(resizePlate({ ...newModel("T", "tall_floor", c), ducts: [] }, { width_mm, height_mm }), {});

  it("is a warning with both sizes, and leads to the size of the plate", () => {
    expect(issues(700, 1500)).toEqual([{
      level: "warning", code: "PANEL_TOO_BIG", ref: "plate", message: "The panel, 700 × 1500 mm, is bigger than the panel of this cabinet, 550 × 800 mm",
    }]);
    expect(mistakes(issues(700, 1500))).toBe(0);
  });

  it("one side is enough; the same size, a smaller one and less than half a mm are not too big", () => {
    for (const [w, h] of [[551, 800], [550, 801], [600, 100]]) expect(tooBig({ width_mm: w, height_mm: h }, cabinet), `${w} × ${h}`).toBe(true);
    for (const [w, h] of [[550, 800], [550.4, 800], [100, 800]]) expect(issues(w, h), `${w} × ${h}`).toEqual([]);
  });

  it("a cabinet whose own size is wrong says only that", () => {
    const bad = exampleCabinet();
    bad.geometry.panel.width_mm = 0;
    expect(issues(700, 1500, bad).map((i) => i.code)).toEqual(["BAD_CABINET"]);
  });
});

describe("choose, change and remove", () => {
  it("only the cabinet changes", () => {
    const m = newModel("T"), other = { ...cabinet, id: "0a0a0a0a-0000-4000-8000-000000000002", model: "EX-07" };
    const chosen = withCabinet(m, cabinet), changed = withCabinet(chosen, other);
    expect(chosen).toEqual({ ...m, cabinet: { drawing: cabinet } });
    expect(changed).toEqual({ ...m, cabinet: { drawing: other } });
    expect(withCabinet(changed, null)).toEqual(m);
    expect("cabinet" in withCabinet(changed, null)).toBe(false); // a layout without one is as before there were cabinets
    expect(chosen.ducts).toBe(m.ducts);
  });

  it("parts on the doors and fans go along: as far from the middle, and at their share of the height", () => {
    const lamp = { id: "h1", kind: "lamp", on: "front", x_mm: 100, y_mm: 200, width_mm: 29, height_mm: 29, tag: "H1", text: "" } as const, body = { width_mm: 800, height_mm: 1802, depth_mm: 300 };
    const m = withCabinet(newModel("T"), cabinet), before = { ...m, cabinet: { ...m.cabinet!, lamp: true as const, parts: [lamp], fans: [{ side: "right" as const, inch: 6 as const, y_mm: 225 }] } };
    const large = { ...cabinet, geometry: { ...cabinet.geometry, body } }, after = withCabinet(before, large);
    expect(after.cabinet).toEqual({ drawing: large, lamp: true, parts: [{ ...lamp, x_mm: 200 }], fans: [{ side: "right", inch: 6, y_mm: 450 }] });
    expect("cabinet" in withCabinet(after, null)).toBe(false);
  });

  it("spec lines stay, with the size and the steel of the next one", () => {
    const steel = (c: Cabinet, steel_mm: number, width_mm: number): Cabinet => ({ ...c, width_mm, geometry: { ...c.geometry, steel_mm } });
    const m = withCabinet(newModel("T"), steel(cabinet, 1.2, 600)), typed = { ...m, cabinet: { ...m.cabinet!, lines: ["RAL 7032", "", "ขนาด 600 × 900 × 250 mm.", "เหล็กหนา 1.2 mm."] } };
    expect(withCabinet(typed, steel(cabinet, 1.4, 800)).cabinet!.lines).toEqual(["RAL 7032", "", "ขนาด 800 × 900 × 250 mm.", "เหล็กหนา 1.4 mm."]);
    expect(withCabinet(typed, cabinet).cabinet!.lines).toEqual(["RAL 7032", "", "ขนาด 600 × 900 × 250 mm.", "เหล็กหนา X mm."]);
  });

  it("where the plate is, typed by somebody, belongs to the cabinet before", () => {
    const m = withCabinet(newModel("T"), cabinet), typed = { ...m, cabinet: { ...m.cabinet!, lamp: true as const, plate_at_mm: 230, door2_at_mm: 50 } };
    expect(withCabinet(typed, { ...cabinet, id: "0a0a0a0a-0000-4000-8000-000000000002" }).cabinet).toEqual({ drawing: expect.anything(), lamp: true });
    expect(withCabinet(typed, cabinet).cabinet).toEqual(typed.cabinet); // the same one again
  });
});
