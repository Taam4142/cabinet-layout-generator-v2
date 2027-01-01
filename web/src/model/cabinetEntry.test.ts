import { describe, expect, it } from "vitest";
import { cabinetDamage, cabinetProblems, readPictures } from "./cabinet";
import example from "./cabinetDrawing.example.json";
import { exampleCabinet, examplePictures } from "./cabinet.example";
import { at, circle, drawing, FRONT, fromPdf, INSIDE, line, outline, SIDE, title, wall } from "./cabinetDrawing.example";
import { entryOf, formFor, listSize, missing, namesake, panelBox, panelMm, reopen, steelIn, viewsFound, type CabinetForm } from "./cabinetEntry";
import { findCabinet, type CabinetDrawing, type Marks } from "./cabinetFinder";
import type { Cabinet } from "./types";

const listed = (brand: string, series: string, type: Cabinet["type"]): Cabinet => ({ ...exampleCabinet(), brand, series, model: `${series}-1`, type });
const done: CabinetForm = { ...formFor("EX-06.dxf", []), brand: "ACME", type: "wall" };
const make = (d: CabinetDrawing, marks: Marks = {}, form = done) => entryOf(findCabinet(d, marks), marks, form);

describe("what is known before anybody types", () => {
  it.each([
    ["EX-13.dxf", "EX-13", "EX"], ["ex-13.DXF", "ex-13", "ex"], ["AB 062106.dxf", "AB 062106", "AB"], ["CAB_12_rev2.dxf", "CAB_12_rev2", "CAB"],
    ["big box.dxf", "big box", ""], ["800x1200.dxf", "800x1200", ""],
  ])("%s", (file, model, series) => expect(formFor(file, [])).toMatchObject({ model, series, brand: "", type: "" }));

  it("the brand and the type of the same series; of another series only the brand", () => {
    const list = [listed("Bolt", "B", "pole"), listed("ACME", "EX", "wall"), listed("ACME", "EX", "floor")]; // the newest first
    expect(formFor("ex-7.dxf", list)).toMatchObject({ brand: "ACME", type: "wall" });
    expect(formFor("ZZ-7.dxf", list)).toMatchObject({ brand: "Bolt", type: "" });
  });

  it("how thick the steel is, if the maker wrote it into the title block", () => {
    const of = (...words: string[]) => steelIn(words.map((text) => ({ text, x: 0, y: 0 })));
    expect([of("PLATE-1.4 mm.t"), of("1.2 mm t", "EX-07"), of("SHEET 2mm.t (1.2 KG)"), of("1.5 mm.t", "plate 1.5 mm. t"), of("PLATE-1.6 MM.T")]).toEqual([1.4, 1.2, 2, 1.5, 1.6]);
    for (const words of [[], ["1.2 mm.t", "1.4 mm.t"], ["800 mm", "1.4 mm"], ["21.4 mm.t"], ["0 mm.t"], ["1.4 mm.thick"]]) expect(of(...words), words.join()).toBeUndefined(); // two numbers: nobody knows which one
    expect(formFor("EX-13.dxf", [], [{ text: "PLATE-1.4 mm.t", x: 0, y: 0 }]).steel).toBe(1.4);
    expect("steel" in formFor("EX-13.dxf", [])).toBe(false);
  });
});

describe("what is missing, one after the other", () => {
  const two = (a: string, b: string, c: string) => wall([], [title(a, 300, 960), title(b, 1300, 960), title(c, 2125, 960)]);
  const say = (d: CabinetDrawing, marks: Marks = {}, form: Partial<CabinetForm> = {}) => missing(findCabinet(d, marks), marks, { ...done, ...form });
  const noInside = two("Front view", "Detail", "Side view"), noSide = two("Front view", "Inside view", "Detail");
  it.each([
    ["nothing", say(wall()), null],
    ["nothing found", say(drawing([])), /^The front view is missing/],
    ["the inside", say(noInside), /^The plate view is missing/],
    ["the inside, and there is none", say(noInside, { views: { inner: null } }), /^Type the size and the place of the panel/],
    ["neither front nor inside", say(noInside, { views: { inner: null, front: null } }), /One of them is needed/],
    ["the side", say(noSide), /^The side view is missing/],
    ["the side, and there is none", say(noSide, { views: { left: null, right: null } }), /^Type the depth/],
    ["now with the depth", say(noSide, { views: { left: null, right: null }, real: { d: 250 } }), null],
    ["the scale", say(fromPdf()), /doesn't say how big/], ["one real size", say(fromPdf(), { real: { w: 800 } }), null],
    ["the panel", say(drawing([...at(0, 0, FRONT), ...at(1000, 0, FRONT), ...at(2000, 0, SIDE)], { texts: wall().texts })), /^The panel is missing/],
    ["a panel that can't fit", say(wall(), { panel: { x: 1010, y: 50, w: 700, h: 800 } }), /bigger than the cabinet/],
    ["a panel in the wrong place", say(wall(), { panel: { x: 1025, y: 150, w: 550, h: 800 } }), /outside of the cabinet/],
    ["a slip in the list", say(wall(), {}, { size: { w: 60 } }), /^The size in the list/],
    ["brand", say(wall(), {}, { brand: " " }), /brand/], ["series", say(wall(), {}, { series: "" }), /series/],
    ["model", say(wall(), {}, { model: "" }), /model/], ["type", say(wall(), {}, { type: "" }), "Choose the type first."],
  ])("%s", (_what, says, want) => (want ? expect(says).toMatch(want) : expect(says).toBeNull()));

  it.each([
    [wall(), {}, true, "Front, plate, right side"], [noInside, {}, false, "Plate not found"], [noInside, { views: { inner: null } }, true, "Front, right side"],
    [drawing(at(1000, 0, INSIDE)), { views: { inner: { x: 990, y: -10, w: 620, h: 920 } } }, false, "Front and side not found"], [drawing([]), {}, false, "Front, plate and side not found"],
    [example as CabinetDrawing, {}, true, "Front, inner, plate, right side"],
  ] satisfies [CabinetDrawing, Marks, boolean, string][])("for the table of files (%#)", (d, marks, ok, text) => expect(viewsFound(findCabinet(d, marks), marks)).toEqual({ ok, text }));

  it("nothing is made as long as something is missing", () => {
    expect([make(noInside), make(fromPdf()), make(wall(), {}, { ...done, type: "" })]).toEqual([null, null, null]);
  });
});

describe("the panel in numbers", () => {
  it("from the corner of the cabinet, in mm, also in a drawing of 1:15", () => {
    expect(panelMm(findCabinet(wall()))).toEqual({ x_mm: 25, y_mm: 50, width_mm: 550, height_mm: 800 });
    const pdf = panelMm(findCabinet(fromPdf(), { real: { w: 800 } }));
    expect(Object.values(pdf).map(Math.round)).toEqual([50, 280, 700, 1500]);
    expect(panelMm(findCabinet(fromPdf()))).toEqual({}); // no scale, no mm
  });

  it("typed for a cabinet without a view of the inside, but only when all four numbers are there", () => {
    const marks: Marks = { views: { inner: null, door2: null } }, found = findCabinet(wall(), marks), size = { width_mm: 540.5, height_mm: 790 };
    expect([panelBox(found, {}), panelBox(found, size), panelBox(found, { ...size, x_mm: 30, y_mm: 0, width_mm: 0 })]).toEqual([null, null, null]);
    const panel = panelBox(found, { ...size, x_mm: 30, y_mm: 0 })!;
    expect(make(wall(), { ...marks, panel })!.cabinet.geometry).toMatchObject({ panel: { x_mm: 30, y_mm: 0, ...size }, nuts: [] });
  });
});

describe("the cabinet for the list", () => {
  it("has the drawn sizes, a rounded one for the list, and the parts that are in the drawing", () => {
    const { cabinet, pictures } = make(example as CabinetDrawing, {}, { ...done, model: " EX-06 ", drawn: [
      { description: "FAN", qty: 2 }, { description: "LED", qty: 0 }, { description: " SOCKET ", qty: 1 }, { description: "", qty: 3 }] })!;
    expect(cabinet).toMatchObject({ brand: "ACME", series: "EX", model: "EX-06", type: "wall", width_mm: 600, height_mm: 900, depth_mm: 250,
      geometry: { drawn: [{ description: "FAN", qty: 2 }, { description: "SOCKET", qty: 1 }] } });
    const stored = { id: exampleCabinet().id, ...cabinet };
    expect([cabinetDamage({ drawing: stored }), cabinetProblems(stored), readPictures(pictures)]).toEqual([null, [], pictures]);
    expect(make(wall())!.cabinet.geometry).not.toHaveProperty("drawn");
  });

  it("the list rounds to 10 mm, and what somebody typed counts", () => {
    const pdf = findCabinet(fromPdf(), { real: { w: 804, h: 2016 } });
    expect(listSize(pdf, done)).toEqual({ w: 800, h: 2020, d: 500 });
    expect(listSize(pdf, { ...done, size: { h: 2000 } })).toEqual({ w: 800, h: 2000, d: 500 });
    expect(listSize(findCabinet(fromPdf()), done)).toEqual({ w: null, h: null, d: null });
  });

  it("one with the same name is found, also written a little differently", () => {
    const list = [listed("ACME", "EX", "wall")];
    expect(namesake(list, { brand: "Acme ", model: "ex-1" })).toBe(list[0]);
    expect([namesake(list, { brand: "Bolt", model: "EX-1" }), namesake(list, { brand: "ACME", model: "EX-11" })]).toEqual([undefined, undefined]);
  });
});

describe("a cabinet of the list is opened again", () => {
  const louvre = Array.from({ length: 40 }, (_, i) => line(240, 60 + i, 330, 60 + i)).flat(), noSide = { left: null, right: null };
  const oddly = drawing([...at(0, 0, FRONT, circle(700.37, 20.21, 9)), ...at(1000.5, 0, INSIDE), ...at(-400.25, 0, SIDE)], { texts: wall().texts.slice(0, 2) });
  it.each<[string, CabinetDrawing, Marks]>([
    ["CAD", wall(), {}], ["with a second door, a roof and a handle", example as CabinetDrawing, {}],
    ["odd places, the side on the left", oddly, { views: { left: { x: -401, y: -1, w: 252, h: 902 } } }],
    ["a PDF at 1:15, sizes typed", fromPdf(), { real: { w: 800, h: 2000, d: 500 } }], ["a size that isn't the drawn one", wall(), { real: { d: 240 } }],
    ["hundredths of a mm", drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 0, SIDE), ...at(1000, 0, line(30.01, 60.03, 70.07, 60.05))], { texts: wall().texts }), { real: { h: 900.02 } }],
    ["no side, no inside", wall(), { views: { ...noSide, inner: null, door2: null }, real: { d: 210 }, panel: { x: 25, y: 50, w: 550, h: 800 } }],
    ["a louvre that looks like a logo", wall(louvre), { lines: new Map(louvre.map((l) => [l, true])) }],
    ["less than 200 mm wide", wall(), { real: { w: 150, h: 225, d: 62.5 }, panel: { x: 1025, y: 50, w: 550, h: 800 } }],
  ])("%s: saved without a change it is the same", (_what, d, marks) => {
    const { cabinet, pictures } = make(d, marks)!, again = reopen({ id: "x", ...cabinet }, pictures)!;
    expect(missing(findCabinet(again.drawing, again.marks), again.marks, again.form)).toBeNull();
    expect(make(again.drawing, again.marks, again.form)).toEqual({ cabinet, pictures });
  });

  it("the blue frame is round the cabinet itself again, not round its roof", () => {
    const { cabinet, pictures } = make(wall(outline(1975, -20, 300, 20)))!, { drawing: d, marks } = reopen({ id: "x", ...cabinet }, pictures)!;
    expect(findCabinet(d, marks).views.map(({ view, body }) => [view, body.w, body.h])).toEqual([["front", 600, 900], ["inner", 600, 900], ["right", 250, 900]]);
  });

  it("one name, one size and one edge can be changed", () => {
    const { cabinet, pictures } = make(wall())!, { drawing: d, marks, form } = reopen({ id: "x", ...cabinet }, pictures)!;
    const changed = make(d, { ...marks, real: { ...marks.real, d: 220 } }, { ...form, model: "EX-06A" })!.cabinet; // the list follows
    expect(changed).toEqual({ ...cabinet, model: "EX-06A", depth_mm: 220, geometry: { ...cabinet.geometry, body: { ...cabinet.geometry.body, depth_mm: 220 } } });
  });

  it("a size that somebody typed for the list stays, also when it is opened again", () => {
    const { cabinet, pictures } = make(wall(), {}, { ...done, size: { h: 850 } })!, again = reopen({ id: "x", ...cabinet }, pictures)!;
    expect([cabinet.height_mm, again.form.size]).toEqual([850, { h: 850 }]);
  });

  it("where the plate is goes along only if somebody typed it", () => {
    const { cabinet, pictures } = make(wall(), {}, { ...done, plateAt: 236.4 })!, again = reopen({ id: "x", ...cabinet }, pictures)!;
    expect([cabinet.geometry.plate_at_mm, again.form.plateAt]).toEqual([236.4, 236.4]);
    expect(make(again.drawing, again.marks, again.form)).toEqual({ cabinet, pictures });
    expect("plate_at_mm" in make(wall())!.cabinet.geometry).toBe(false);
  });

  it("its steel goes along, too", () => {
    const { cabinet, pictures } = make(wall(), {}, { ...done, steel: 1.4 })!, again = reopen({ id: "x", ...cabinet }, pictures)!;
    expect([cabinet.geometry.steel_mm, again.form.steel, "steel_mm" in make(wall())!.cabinet.geometry]).toEqual([1.4, 1.4, false]);
    expect(make(again.drawing, again.marks, again.form)).toEqual({ cabinet, pictures });
  });

  it("pictures that somebody made with other lines can't be opened", () => expect(reopen(exampleCabinet(), examplePictures())).toBeNull());
});
