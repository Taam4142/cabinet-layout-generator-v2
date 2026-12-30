import { describe, expect, it } from "vitest";
import { buildDemo } from "../demo";
import { composeBomPagesSvg, composePageSvg } from "../render/page";
import { renderToSvg } from "../render/toSvg";
import { bomToCsv, buildBom } from "./bom";
import { cabinetProblems, readPictures, sideBySide } from "./cabinet";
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
      composeBomPagesSvg(m, SEED_LIBRARY, "A3"), bomToCsv(buildBom(m, SEED_LIBRARY)), marks(m, SEED_LIBRARY), [...usedKeys(m)],
    ];
    expect(made(inCabinet())).toEqual(made(buildDemo()));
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
    ["drawing.geometry.nuts.2", null, "cabinet nuts"], ["drawing.geometry.side_area", {}, "cabinet side"],
    ["drawing.geometry.drawn", [{ qty: 1 }], "cabinet parts"],
  ])("%s = %j", (path, value, what) => {
    expect(without(path, value)).toBe(`This layout is damaged (${what}).`);
  });

  it("what a cabinet doesn't need: a second door, the area on the side, parts that the maker has drawn", () => {
    for (const path of ["views.door2", "side_area", "drawn"]) expect(without(`drawing.geometry.${path}`)).toBeNull();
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
