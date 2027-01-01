import { describe, expect, it } from "vitest";
import { buildDemo } from "../demo";
import { composeBomPagesSvg, composePageSvg } from "../render/page";
import { renderToSvg } from "../render/toSvg";
import { dxfRequest } from "../service/dxfClient";
import { bomToCsv, buildBom } from "./bom";
import { cabinetProblems, readPictures, sideBySide } from "./cabinet";
import { withCabinet } from "./cabinetPanel";
import { exampleCabinet, examplePictures } from "./cabinet.example";
import { SEED_LIBRARY } from "./library";
import { marks } from "./marks";
import { usedKeys } from "./resolve";
import type { Cabinet, LayoutModel } from "./types";
import { mistakes, unreadable, validate } from "./validate";

const inCabinet = (change: (c: Cabinet) => void = () => {}): LayoutModel => {
  const drawing = exampleCabinet();
  change(drawing);
  return { ...buildDemo(), cabinet: { drawing } };
};

describe("a layout with a cabinet", () => {
  it("opens, and has the same problems as without, but for the size of the panel", () => {
    const big = buildDemo().plate;
    const fitting = inCabinet((c) => { Object.assign(c.geometry.panel, { width_mm: big.width_mm, height_mm: big.height_mm }); });
    expect(unreadable(JSON.parse(JSON.stringify(inCabinet())))).toBeNull();
    expect(validate(fitting, SEED_LIBRARY)).toEqual(validate(buildDemo(), SEED_LIBRARY));
    expect(validate(inCabinet(), SEED_LIBRARY).filter((i) => i.code !== "PANEL_TOO_BIG")).toEqual(validate(buildDemo(), SEED_LIBRARY));
  });

  it("panel only: every sheet, picture and list is the same as without a cabinet", () => {
    const made = (m: LayoutModel) => [
      renderToSvg(m, SEED_LIBRARY, { unitsPerMm: 1 }), composePageSvg(m, SEED_LIBRARY, "A3"), composePageSvg(m, SEED_LIBRARY, "A4"),
      marks(m, SEED_LIBRARY), [...usedKeys(m)], dxfRequest(m, SEED_LIBRARY, "1:1").bom,
      composeBomPagesSvg(withCabinet(m, null), SEED_LIBRARY, "A3"), bomToCsv(buildBom(withCabinet(m, null), SEED_LIBRARY)),
    ];
    expect(made(inCabinet())).toEqual(made(buildDemo()));
    const lamp = { id: "h1", kind: "lamp" as const, on: "front" as const, x_mm: 100, y_mm: 100, width_mm: 29, height_mm: 29, tag: "H1", text: "" }, m = inCabinet();
    expect(made({ ...m, cabinet: { ...m.cabinet!, parts: [lamp], lines: ["สี RAL 7032"], limit_switch: true, bom: { cabinet: { model: "X" } } } })).toEqual(made(buildDemo()));
  });

  it("what is wrong on its doors is in the list, with everything else", () => {
    const m = inCabinet((c) => { Object.assign(c.geometry.panel, buildDemo().plate); }), at = { width_mm: 29, height_mm: 29, text: "", tag: "" };
    const parts = [
      { ...at, id: "h1", kind: "lamp" as const, on: "front" as const, x_mm: 5, y_mm: 100 },
      { ...at, id: "q1", kind: "own" as const, on: "door2" as const, x_mm: 300, y_mm: 300, lib_key: "gone" },
      { ...at, id: "q1", kind: "own" as const, on: "front" as const, x_mm: 300, y_mm: 700, lib_key: "gone", tag: "Q2" },
      { ...at, id: "np", kind: "plate" as const, on: "front" as const, x_mm: 300, y_mm: 500, width_mm: 200, height_mm: 30, text: "A\nB\nC" },
      { ...at, id: "n2", kind: "plate" as const, on: "front" as const, x_mm: 300, y_mm: 600, width_mm: 200, height_mm: 40, text: "A\nB\nC" },
    ];
    const issues = validate({ ...m, cabinet: { ...m.cabinet!, parts } }, SEED_LIBRARY).filter((i) => !validate(m, SEED_LIBRARY).some((o) => o.message === i.message));
    expect(issues.map((i) => [i.code, i.ref])).toEqual([["MISSING_PART", "q1"], ["DUPLICATE_ID", "q1"], ["OFF_DOOR", "h1"], ["TEXT_SMALL", "np"]]);
    expect(issues[0].message).toBe('Part missing from the library. Used by part at X 300, Y 300, "Q2"');
    expect(issues[3].message, "at the scale of this cabinet on A3, 1:8").toBe("The letters on name plate at X 300, Y 500 are only 0.6 mm high on A3. Fewer lines or a larger plate help");
  });

  it("a size that can't be drawn is a mistake, and the layout still opens", () => {
    const m = inCabinet((c) => { c.depth_mm = 0; c.geometry.panel.width_mm = -5; c.geometry.views.right!.height_mm = 0; });
    expect(unreadable(m)).toBeNull();
    expect(mistakes(validate(m, SEED_LIBRARY))).toBe(3);
    expect(cabinetProblems(m.cabinet!.drawing)).toEqual([
      "the cabinet EX-06 is 600 × 900 × 0 mm", "the panel of the cabinet EX-06 is -5 × 800 mm", "a view of the cabinet EX-06 is 275 × 0 mm",
    ]);
    expect(validate(m, SEED_LIBRARY)[0]).toMatchObject({ level: "error", code: "BAD_CABINET", message: "The cabinet EX-06 is 600 × 900 × 0 mm" });
  });
});

describe("a damaged cabinet: the layout says what is missing", () => {
  const without = (path: string, value?: unknown) => {
    const m = JSON.parse(JSON.stringify(inCabinet())) as LayoutModel;
    const keys = path.split("."), last = keys.pop()!;
    const at = keys.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, m.cabinet as unknown as Record<string, unknown>);
    if (value === undefined) delete at[last]; else at[last] = value;
    return unreadable(m);
  };

  it.each([
    ["drawing", undefined, "cabinet"], ["drawing.model", undefined, "cabinet"], ["drawing.geometry", undefined, "cabinet"],
    ["drawing.id", "13", "cabinet"], ["drawing.type", "boat", "cabinet"],
    ["drawing.height_mm", undefined, "cabinet size"], ["drawing.geometry.body", undefined, "cabinet size"],
    ["drawing.geometry.views", undefined, "cabinet views"], ["drawing.geometry.views.front.x_mm", null, "cabinet views"],
    ["drawing.geometry.panel.y_mm", "50", "cabinet panel"], ["drawing.geometry.nuts", undefined, "cabinet nuts"],
    ["drawing.geometry.nuts.2", null, "cabinet nuts"],
    ["drawing.geometry.drawn", [{ qty: 1 }], "cabinet parts"], ["parts", {}, "parts on the doors"], ["parts", [null], "parts on the doors"],
    ["drawing.geometry.plate_at_mm", "237", "place of the plate in the cabinet"], ["plate_at_mm", null, "place of the plate in the cabinet"], ["drawing.geometry.steel_mm", "1.4", "steel of the cabinet"],
    ["bom", [], "texts in the parts list"], ["bom", { "lamp Red": "X" }, "texts in the parts list"], ["bom", { "lamp Red": { model: 5 } }, "texts in the parts list"],
    ["lines", "RAL 7032", "spec lines"], ["lines", ["RAL 7032", null], "spec lines"], ["lines", [["RAL 7032"]], "spec lines"], ["door2_at_mm", {}, "place of the plate in the cabinet"],
  ])("%s = %j", (path, value, what) => {
    expect(without(path, value)).toBe(`This layout is damaged (${what}).`);
  });

  it("a part on a door needs a place, a size and its texts; what the app doesn't know is no damage", () => {
    const good = { id: "h1", kind: "lamp", on: "front", x_mm: 1, y_mm: 2, width_mm: 3, height_mm: 4, tag: "", text: "" };
    expect(without("parts", [good, { ...good, id: "h2", kind: "horn", on: "roof", brand: "A", model: "B", unit: "V", colour: "Pink", lib_key: "c", depth_mm: 40 }])).toBeNull();
    for (const field of Object.keys(good)) expect(without("parts", [good, { ...good, [field]: undefined }]), field).toBe("This layout is damaged (parts on the doors).");
    for (const field of ["x_mm", "height_mm"]) expect(without("parts", [{ ...good, [field]: '1" onload="x' }]), field).not.toBeNull();
    expect(without("parts", [{ ...good, depth_mm: "40" }])).not.toBeNull();
    for (const field of ["brand", "model", "unit", "colour", "lib_key"]) expect(without("parts", [{ ...good, [field]: 7 }]), field).not.toBeNull();
  });

  it("a fan or a filter needs a side, a size and a height; one that the app doesn't know is no damage", () => {
    const good = { side: "left", inch: 4, y_mm: 300 };
    for (const list of ["fans", "filters"]) {
      expect(without(list, [good, { side: "roof", inch: 8, y_mm: -5, depth_mm: 51 }])).toBeNull();
      for (const bad of [{}, "4", [null], [{ ...good, side: undefined }], [{ ...good, side: 1 }], [good, { ...good, inch: "4" }], [{ ...good, y_mm: null }], [{ ...good, depth_mm: null }]]) expect(without(list, bad), JSON.stringify(bad)).toBe("This layout is damaged (fans and filters).");
    }
  });

  it("what a cabinet doesn't need: a second door, parts that the maker has drawn", () => {
    for (const path of ["views.door2", "drawn"]) expect(without(`drawing.geometry.${path}`)).toBeNull();
  });
});

describe("the views beside each other", () => {
  const { geometry } = exampleCabinet(), of = (views: Cabinet["geometry"]["views"]) => sideBySide({ ...geometry, views }, 100);

  it("one after the other, whatever sticks out on the left", () => {
    const places = sideBySide(geometry, 100);
    expect(places.map((p) => p.view)).toEqual(["front", "door2", "inner", "right"]);
    places.forEach((p, i) => expect(p.x + p.box.x_mm).toBe(i ? places[i - 1].x + places[i - 1].box.x_mm + places[i - 1].box.width_mm + 100 : 0));
    expect(places[3].body).toEqual({ width_mm: geometry.body.depth_mm, height_mm: geometry.body.height_mm });
  });

  it("without a drawing of the inside there is still a place for it", () => {
    const { width_mm, height_mm } = geometry.body, plain = { x_mm: 0, y_mm: 0, width_mm, height_mm };
    expect(of({}).map((p) => [p.view, p.box])).toEqual([["inner", plain]]);
    expect(of({ front: plain, left: plain }).map((p) => [p.view, p.x])).toEqual([["front", 0], ["inner", width_mm + 100], ["left", 2 * (width_mm + 100)]]);
  });
});

describe("pictures from a file, the database or a share link", () => {
  it("lines, and only of views that exist", () => {
    expect(readPictures(examplePictures())).toEqual(examplePictures());
    expect(readPictures({ front: "M0 0L1.5,-2", roof: "M0 0" })).toEqual({ front: "M0 0L1.5,-2" });
  });

  it("nothing else gets into a drawing", () => {
    for (const x of [null, undefined, "M0 0", [], {}, { roof: "M0 0" }, { front: 5 }, { front: '"/><script>' }, { front: "M0 0", inner: "url(#x)" }])
      expect(readPictures(x)).toBeNull();
  });
});
