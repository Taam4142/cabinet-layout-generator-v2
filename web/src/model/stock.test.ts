import { describe, expect, it } from "vitest";
import { bomToCsv, bomToXlsx, buildBom, itemNo } from "./bom";
import { offersFor, takeOffers, takeWords, typedTwice, typeInBom } from "./cabinetBom";
import { newModel } from "./factory";
import { stockLines } from "./stock";
import type { BomExtra, Duct, LayoutModel } from "./types";
import { unreadable } from "./validate";
import { dxfRequest } from "../service/dxfClient";
import { renderToSvg } from "../render/toSvg";
import { composeBomPagesSvg, composePageSvg } from "../render/page";

let n = 0;
const duct = (length_mm: number, width_mm = 40, label_h_mm = 60, rot_deg = 0): Duct => ({ id: `d${++n}`, x_mm: 60, y_mm: 0, length_mm, width_mm, label_h_mm, rot_deg });
const layout = (ducts: Duct[], more: Partial<LayoutModel> = {}): LayoutModel => ({ ...newModel("T"), ducts, ...more });
const list = (m: LayoutModel) => buildBom(m, {}).rows.map((r) => [itemNo(r), r.description, r.manufacturer, r.model, r.qty].join(" | "));
const typed = (item_no: string, description: string, qty = 1): BomExtra => ({ id: `x${++n}`, item_no, description, manufacturer: "", model: "", qty });

describe("wire ducts in the parts list", () => {
  it("one line for each size, the wide ones first, however they lie", () => {
    const m = layout([duct(480), duct(480), duct(840, 60, 60, 90), duct(840, 60, 60, 90), duct(480), duct(480), duct(480), duct(480), duct(300, 40, 40)]);
    expect(list(m)).toEqual(["WIRE DUCT | WIRE DUCT 60X60 MM, 2 M |  |  | 1", "WIRE DUCT | WIRE DUCT 40X60 MM, 2 M |  |  | 2", "WIRE DUCT | WIRE DUCT 40X40 MM, 2 M |  |  | 1"]);
    expect(buildBom(m, {}).totalParts).toBe(4);
  });

  it("behind the parts of the panel, before what somebody typed by hand; a new project has its two side ducts", () => {
    expect(buildBom({ ...newModel("T"), bom_extras: [typed("-", "CABLE")] }, {}).rows.map((r) => [r.group, r.qty])).toEqual([["panel", 2], ["typed", 1]]);
    expect(list(layout([]))).toEqual([]);
  });

  it("one that can't be drawn is a mistake in the list of mistakes, and not counted", () => {
    expect(list(layout([duct(0), duct(-5), duct(300, 0)]))).toEqual([]);
  });

  it("the lengths are in no file", () => {
    const m = layout([duct(1234.5), duct(765.4)]), bom = buildBom(m, {}), [line] = stockLines(m);
    expect(line.cut.pieces).toEqual([1234.5, 765.4]);
    const textsIn = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)/g)].map((t) => t[1]).join("\n");
    const files = [bomToCsv(bom), JSON.stringify(bomToXlsx(bom)), JSON.stringify(dxfRequest(m, {}, "1:1").bom), ...[...composeBomPagesSvg(m, {}, "A3").svgs, composePageSvg(m, {}, "A3").svg, renderToSvg(m, {})].map(textsIn)];
    expect(files.map((file) => [/WIRE DUCT/.test(file), /1234|765/.test(file)])).toEqual(files.map(() => [true, false]));
  });
});

describe("DIN rails in the parts list", () => {
  const rail = (length_mm: number, rot_deg = 0) => ({ id: `r${++n}`, x_mm: 63, y_mm: 100, length_mm, rot_deg });
  it("one line behind the ducts, in pieces of 1 m; no row is made of two short ones", () => {
    const m = layout([duct(480)], { rails: Array.from({ length: 6 }, () => rail(574)) });
    expect(list(m)).toEqual(["WIRE DUCT | WIRE DUCT 40X60 MM, 2 M |  |  | 1", "DIN RAIL | DIN RAIL 35X7.5 MM, ALUMINUM, 1 M |  |  | 6"]);
    expect(list(layout([], { rails: [rail(474), rail(474, 90), rail(0)] }))).toEqual(["DIN RAIL | DIN RAIL 35X7.5 MM, ALUMINUM, 1 M |  |  | 1"]);
    expect(list(layout([], { rails: [] }))).toEqual([]);
  });
  it("its words stay, and its length is in no file", () => {
    const m = layout([], { rails: [rail(876.5)] }), mine = typeInBom(m, buildBom(m, {}).rows[0], { model: "R-35" });
    expect([mine.bom_texts, list(mine)]).toEqual([{ rail: { model: "R-35" } }, ["DIN RAIL | DIN RAIL 35X7.5 MM, ALUMINUM, 1 M |  | R-35 | 1"]]);
    const texts = [...renderToSvg(m, {}).matchAll(/<text[^>]*>([^<]*)/g)].map((t) => t[1]).join();
    for (const file of [bomToCsv(buildBom(m, {})), texts, ...composeBomPagesSvg(m, {}, "A3").svgs]) expect(file).not.toContain("876");
  });
  it.each([["DIN RAIL", true], ["Din-rail 35 mm aluminium 1 m", true], ["ราง DIN", true], ["DIN RAIL TERMINAL BLOCK 1 POLE", false], ["DIN-RAIL FUSE HOLDER", false], ["END STOPPER FOR DIN RAIL", false], ["LABEL FOR DIN-RAIL CONNECTOR END CLAMP", false]])("typed by hand: %s", (text, same) => {
    const m = layout([], { rails: [rail(474)], bom_extras: [typed("", text)] });
    expect(typedTwice(m, buildBom(m, {}).rows).length).toBe(same ? 1 : 0);
  });
});

describe("what people type there", () => {
  const m = layout([duct(480), duct(840, 60)]), row = (text: string, at = m) => buildBom(at, {}).rows.find((r) => r.description.includes(text))!;

  it("stays with its size, without a cabinet too, and an empty box gets the text of the app back", () => {
    const mine = typeInBom(m, row("40X60"), { manufacturer: " ACME ", model: "WD-4060" });
    expect(mine.bom_texts).toEqual({ "duct 40X60": { manufacturer: "ACME", model: "WD-4060" } });
    expect(list(mine)).toEqual(["WIRE DUCT | WIRE DUCT 60X60 MM, 2 M |  |  | 1", "WIRE DUCT | WIRE DUCT 40X60 MM, 2 M | ACME | WD-4060 | 1"]);
    const back = typeInBom(mine, row("40X60", mine), { manufacturer: "", model: " " });
    expect("bom_texts" in back).toBe(false);
  });

  it("is offered in the next project", () => {
    const before = [{ "duct 40X60": { item_no: "D1", manufacturer: "ACME" } }], offers = offersFor(m, buildBom(m, {}).rows, before);
    expect(offers.map((o) => [o.row.description, o.words])).toEqual([["WIRE DUCT 40X60 MM, 2 M", { manufacturer: "ACME" }]]);
    const taken = takeOffers(m, offers);
    expect([taken.bom_texts, offersFor(taken, buildBom(taken, {}).rows, before)]).toEqual([{ "duct 40X60": { manufacturer: "ACME" } }, []]);
  });

  it("a damaged file says so", () => {
    expect(unreadable({ ...m, bom_texts: { "duct 40X60": { model: "x" } } })).toBeNull();
    expect(unreadable({ ...m, bom_texts: { "duct 40X60": { model: 5 } } })).toMatch(/damaged/);
    expect(unreadable({ ...m, bom_texts: "x" })).toMatch(/damaged/);
  });
});

describe("ducts that somebody typed by hand before", () => {
  const counted = (x: BomExtra) => { const m = layout([duct(480), duct(840, 60)], { bom_extras: [x] }); return typedTwice(m, buildBom(m, {}).rows).map((t) => t.row.description)[0] ?? null; };

  it.each([
    ["WIRE DUCT", "GREY, 2 M", "60X60"], ["-", "WIRE DUCT 40X60 MM", "40X60"], ["", "Wiring duct 40 x 60", "40X60"], ["3", "CABLE TRUNKING 60×60", "60X60"], ["", "WIREWAY", "60X60"], ["", "รางวายดักท์ 40x60", "40X60"],
  ])("%s %s → %s", (no, text, size) => expect(counted(typed(no, text))).toBe(`WIRE DUCT ${size} MM, 2 M`));

  it.each(["CABLE GLAND", "DIN RAIL TERMINAL BLOCK", "PRODUCT LABEL", "WIRE MARKER"])("%s is something else", (text) => expect(counted(typed("", text))).toBeNull());

  it("its words can go into the line that the app counts", () => {
    const m = layout([duct(480)], { bom_extras: [{ ...typed("DUCT", "WIRING DUCT, GREY", 5), manufacturer: "ACME" }] }), [t] = typedTwice(m, buildBom(m, {}).rows);
    expect(list(takeWords(m, t))).toEqual(["DUCT | WIRING DUCT, GREY | ACME |  | 1"]);
  });
});
