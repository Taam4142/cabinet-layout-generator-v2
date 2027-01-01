import { describe, expect, it } from "vitest";
import { bomToCsv, buildBom, itemNo } from "./bom";
import { exampleCabinet } from "./cabinet.example";
import { dropTyped, keepBoth, offersFor, takeOffers, takeWords, typedTwice, typeInBom } from "./cabinetBom";
import { withCabinet } from "./cabinetPanel";
import { newModel } from "./factory";
import type { BomExtra, DoorPart, Element, LayoutCabinet, LayoutModel, Library } from "./types";

const LIB: Library = {
  socket: { lib_key: "socket", source: "rect", name: "Socket", description: "RECEPTACLE, 220 VAC", manufacturer: "ACME", model: "S-1", band: 6, width_mm: 60, height_mm: 60 },
  box: { lib_key: "box", source: "rect", name: "Box", width_mm: 60, height_mm: 60, custom: true, confirm: true },
};
let n = 0;
const part = (kind: string, tag: string, more: Partial<DoorPart> = {}): DoorPart =>
  ({ id: `d${++n}`, kind: kind as DoorPart["kind"], on: "front", x_mm: 100, y_mm: 100, width_mm: 29, height_mm: 29, tag, text: "", ...more });
const layout = (cabinet: Partial<LayoutCabinet> = {}, more: Partial<LayoutModel> = {}): LayoutModel => {
  const drawing = exampleCabinet();
  delete drawing.geometry.drawn;
  return { ...newModel("T", "tall_floor", null), ...more, cabinet: { drawing, ...cabinet } };
};
const device = (tag: string): Element => ({ id: tag, lib_key: "socket", tag, x_mm: 0, y_mm: 0, rot_deg: 0, gap_before_mm: 0, clearance_to_duct_mm: 0, group_id: null, locked: false });
/** As it stands in the list. */
const list = (m: LayoutModel) => buildBom(m, LIB).rows.map((r) => [itemNo(r), r.description, r.manufacturer, r.model, r.qty].join(" | "));
const rowOf = (m: LayoutModel, text: string) => buildBom(m, LIB).rows.find((r) => r.description.includes(text))!;
const CABINET = "CB1 | CABINET, 600 × 900 × 250 MM | ACME | EX-06 | 1";

describe("the cabinet in the parts list", () => {
  it("comes first, and nothing is counted that nobody chose", () => {
    expect(list(layout())).toEqual([CABINET]);
    expect(list(layout({}, { elements: [device("X1")], bom_extras: [typed("-", "CABLE")] }))).toEqual([CABINET, "X1 | RECEPTACLE, 220 VAC | ACME | S-1 | 1", "- | CABLE |  |  | 1"]);
    expect(buildBom(layout({}, { elements: [device("X1")], bom_extras: [typed("-", "CABLE")] }), LIB).rows.map((r) => r.group)).toEqual(["cabinet", "panel", "typed"]);
    expect(list(withCabinet(layout({ fans: [fan(4)] }), null)), "panel only").toEqual([]);
  });

  it("the size is the one that it is sold with, not the drawn one", () => {
    const m = layout();
    Object.assign(m.cabinet!.drawing, { width_mm: 800, height_mm: 1200, depth_mm: 300 });
    expect(list(m)).toEqual(["CB1 | CABINET, 800 × 1200 × 300 MM | ACME | EX-06 | 1"]);
  });

  it("its options: what the project adds, not what comes with the cabinet", () => {
    expect(list(layout({ side: "left" }))).toEqual([CABINET]);
    expect(list(layout({ lock: "handle", handle_y_mm: 300, master_key: 500, limit_switch: true, lamp: true }))).toEqual([
      CABINET, "- | DOOR HANDLE |  |  | 1", "- | MASTER KEY LOCK |  |  | 1", "LED1 | LAMP LED T5, 300 MM, 4 W |  |  | 1", "LS1 | LIMIT SWITCH |  |  | 1",
    ]);
    const wide = layout({ lamp: true }), narrow = layout({ lamp: true });
    wide.cabinet!.drawing.geometry.body.width_mm = 800;
    narrow.cabinet!.drawing.geometry.body.width_mm = 300;
    expect([list(wide)[1], list(narrow)[1]]).toEqual(["LED1 | LAMP LED T8, 600 MM, 8 W |  |  | 1", "LED1 | LED LAMP |  |  | 1"]);
  });

  it("fans and filters: one line for each size, with a dash as the brand", () => {
    const m = layout({ fans: [fan(6), fan(4)], filters: [fan(4), fan(4)] });
    expect(list(m).slice(1)).toEqual([
      "FAN01 | FAN WITH COVER, 6 INCH |  | FAN 6 in. | 1", "FAN02 | FAN WITH COVER, 4 INCH |  | FAN 4 in. | 1", "FIL01, FIL02 | FILTER WITH COVER, 4 INCH |  | FILTER 4 in. | 2",
    ]);
    expect(bomToCsv(buildBom(m, LIB))).toContain("FAN01,\"FAN WITH COVER, 6 INCH\",-,FAN 6 in.,1\r\n");
  });

  it("what the maker has drawn counts too, and its numbers go on behind those of the project", () => {
    const m = layout({ fans: [fan(6)] });
    m.cabinet!.drawing.geometry.drawn = [{ description: "FAN", qty: 2 }, { description: "LED", qty: 0 }, { description: " WARNING LIGHT ", qty: 1 }, { description: "WARNING LIGHT", qty: 2 }, { description: "LIMIT SWITCH", qty: 1 }];
    expect(list(m).slice(1)).toEqual(["FAN01 | FAN WITH COVER, 6 INCH |  | FAN 6 in. | 1", "FAN02, FAN03 | FAN |  |  | 2", "- | WARNING LIGHT |  |  | 3", "LS1 | LIMIT SWITCH |  |  | 1"]);
  });

  it("the parts on its doors: alike is one line, each colour has its own", () => {
    const m = layout({ parts: [
      part("lamp", "H1", { colour: "Red" }), part("button", "PB1", { colour: "Green" }), part("lamp", "H2", { colour: "Green" }), part("lamp", "H3", { colour: "Red" }), part("lamp", "H10"), part("selector", "S1"),
      part("plate", "NP1", { width_mm: 200, height_mm: 40, text: "PUMP" }), part("plate", "NP2", { width_mm: 100, height_mm: 40 }), part("meter", "DPM01", { width_mm: 96, height_mm: 96 }), part("meter", "V1", { width_mm: 96, height_mm: 96, unit: "V" }),
      part("hmi", "HMI01", { brand: "Siemens", model: "KTP700 Basic", width_mm: 214, height_mm: 158 }), part("hmi", "", { brand: "", model: "", width_mm: 200.5, height_mm: 150, on: "door2" }),
    ] });
    expect(list(m).slice(1)).toEqual([
      "HMI01 | HMI, 7 INCH | Siemens | KTP700 Basic | 1", "- | HMI, 200.5 × 150 MM |  |  | 1", "NP1 | NAME PLATE, 200 × 40 MM |  |  | 1", "NP2 | NAME PLATE, 100 × 40 MM |  |  | 1",
      "H1, H3 | PILOT LAMP, 22 MM, RED |  |  | 2", "H2 | PILOT LAMP, 22 MM, GREEN |  |  | 1", "H10 | PILOT LAMP, 22 MM |  |  | 1",
      "DPM01 | DIGITAL POWER METER, 96 × 96 MM |  |  | 1", "V1 | METER, 96 × 96 MM, V |  |  | 1", "S1 | SELECTOR SWITCH, 22 MM |  |  | 1", "PB1 | PUSH BUTTON, 22 MM, GREEN |  |  | 1",
    ]);
  });

  it("an operator panel whose size nobody confirmed has a star, as on the panel", () => {
    const of = (more: Partial<DoorPart>) => buildBom(layout({ parts: [part("hmi", "HMI01", { width_mm: 273, height_mm: 211, brand: "", model: "", ...more })] }), LIB).rows.find((r) => r.key.startsWith("cabinet:hmi"))!.confirm;
    expect([of({ confirm: true }), of({}), of({ confirm: true, brand: "Samkoon", model: "SK-102QS" })]).toEqual([true, false, false]);
  });

  it("a part of the library has its texts there, and is not mixed with those on the panel", () => {
    const own = (lib_key: string, tag: string) => part("own", tag, { lib_key, on: "inner" }), m = layout({ parts: [own("socket", "X2"), own("gone", ""), own("box", "U1"), own("socket", "X1"), own("socket", "")] }, { elements: [device("X3")] });
    expect(list(m).slice(1)).toEqual([
      "X1, X2 | RECEPTACLE, 220 VAC | ACME | S-1 | 3", "- | PART MISSING FROM THE LIBRARY |  |  | 1", "U1 | Box |  |  | 1", "X3 | RECEPTACLE, 220 VAC | ACME | S-1 | 1",
    ]);
    const rows = buildBom(m, LIB).rows;
    expect([rows[2].missing, rows[3].confirm, rows[1].fields], "red, an estimate, and nothing to type here").toEqual([true, true, undefined]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it("what this version doesn't know is in the list, in red: it is never short without a word", () => {
    const row = rowOf(layout({ parts: [part("horn", "P1"), part("horn", "P2")] }), "DOESN'T KNOW");
    expect([itemNo(row), row.qty, row.missing]).toEqual(["P1, P2", 2, true]);
    expect(list(layout({ parts: [part("horn", "P1"), part("siren", "P2")] }))).toHaveLength(3);
    expect(list(layout({ fans: [fan(8)] }))[1]).toBe("FAN01 | FAN WITH COVER, 8 INCH |  | FAN 8 in. | 1");
  });

  it("a number that is in the drawing already is not used again", () => {
    expect(list(layout({ limit_switch: true, fans: [fan(4)], parts: [part("lamp", "LS1")] }, { elements: [device("FAN01")] })).map((t) => t.split(" | ")[0])).toEqual(["CB1", "FAN02", "LS1", "LS2", "FAN01"]);
  });
});

describe("what somebody types in the list", () => {
  const red = () => layout({ parts: [part("lamp", "H1", { colour: "Red" }), part("lamp", "H2", { colour: "Green" })] });
  const put = (m: LayoutModel, text: string, change: Parameters<typeof typeInBom>[2]): LayoutModel => ({ ...m, cabinet: typeInBom(m.cabinet!, rowOf(m, text), change) });

  it("stands in this line, and in no other one", () => {
    const m = put(put(red(), "RED", { manufacturer: " TEST & CO " }), "RED", { model: "L-22R" });
    expect(list(m).slice(1)).toEqual(["H1 | PILOT LAMP, 22 MM, RED | TEST & CO | L-22R | 1", "H2 | PILOT LAMP, 22 MM, GREEN |  |  | 1"]);
    expect(m.cabinet!.bom).toEqual({ "lamp Red": { manufacturer: "TEST & CO", model: "L-22R" } });
  });

  it("an empty box gets the text of the app back, and nothing of it stays in the project", () => {
    const m = put(layout(), "CABINET", { description: "RTU CABINET", manufacturer: "", item_no: "1" });
    expect(list(m)).toEqual(["1 | RTU CABINET | ACME | EX-06 | 1"]);
    const back = put(put(m, "RTU", { description: " ", item_no: "" }), "CABINET", { model: "EX-06" });
    expect(list(back)).toEqual([CABINET]);
    expect("bom" in back.cabinet!).toBe(false);
  });

  it("belongs to this cabinet: another one has its own brand and model", () => {
    const other = { ...exampleCabinet(), id: "0a0a0a0a-0000-4000-8000-000000000002", model: "EX-07" }, m = put(red(), "CABINET", { manufacturer: "SOMEBODY" });
    const there = withCabinet(put(m, "RED", { model: "L-22R" }), other);
    expect(list(there).slice(0, 2)).toEqual([expect.stringContaining("| ACME | EX-07 |"), expect.stringContaining("| L-22R |")]);
    expect(list(withCabinet(there, exampleCabinet()))[0], "and the old text is there again").toContain("| SOMEBODY | EX-06 |");
  });

  it("the tag of a part on a door and the brand of an operator panel come from the drawing", () => {
    const m = layout({ parts: [part("lamp", "H1"), part("hmi", "HMI01", { brand: "IDEC", model: "HG1G" })], bom: { lamp: { item_no: "X", model: " L ", manufacturer: "  " }, "hmi IDEC HG1G 29 × 29 MM": { manufacturer: "Y", description: "PANEL" } } });
    expect(list(m).slice(1)).toEqual(["HMI01 | PANEL | IDEC | HG1G | 1", "H1 | PILOT LAMP, 22 MM |  | L | 1"]);
  });
});

describe("typed before, in other layouts", () => {
  const m = layout({ parts: [part("lamp", "H1", { colour: "Red" }), part("lamp", "H2", { colour: "Green" }), part("hmi", "HMI01", { brand: "IDEC", model: "HG1G" })], limit_switch: true });
  const offers = (before: Parameters<typeof offersFor>[2], at = m) => offersFor(at.cabinet!, buildBom(at, LIB).rows, before), brief = (o: ReturnType<typeof offers>) => o.map((x) => [x.row.description, x.words]);

  it("the newest words for the same line, and nothing for the others", () => {
    expect(brief(offers([{ "lamp Blue": { model: "B" } }, { "lamp Red": { manufacturer: "NEW", model: " R2 " } }, { "lamp Red": { manufacturer: "OLD", description: "X" }, "limit switch": { model: "SW" } }]))).toEqual([
      ["PILOT LAMP, 22 MM, RED", { manufacturer: "NEW", model: "R2" }], ["LIMIT SWITCH", { model: "SW" }],
    ]);
    expect(offers([])).toEqual([]);
  });

  it("no number of another list, nothing that the app writes anyway, and no brand for an operator panel", () => {
    expect(offers([{ "limit switch": { item_no: "SWITCH", description: "LIMIT SWITCH", model: " " }, "hmi IDEC HG1G 29 × 29 MM": { manufacturer: "Y" } }])).toEqual([]);
    expect(brief(offers([{ "limit switch": { item_no: "SWITCH", model: "SW" } }]))).toEqual([["LIMIT SWITCH", { model: "SW" }]]);
  });

  it("only where nobody has typed anything here, and only for the cabinet", () => {
    const typedHere = { ...m, cabinet: { ...m.cabinet!, bom: { "lamp Red": { model: "MINE" } } } }, before = [{ "lamp Red": { manufacturer: "T" }, "lamp Green": { model: "G" }, socket: { model: "S" } }];
    expect(brief(offers(before, { ...typedHere, elements: [device("X1")] }))).toEqual([["PILOT LAMP, 22 MM, GREEN", { model: "G" }]]);
  });

  it("taken, they stand in the list as if somebody had typed them", () => {
    const taken = takeOffers(m, offers([{ "lamp Red": { manufacturer: "T", model: "R" }, "limit switch": { model: "SW" } }]));
    expect(taken.cabinet!.bom).toEqual({ "lamp Red": { manufacturer: "T", model: "R" }, "limit switch": { model: "SW" } });
    expect(list(taken)).toContain("H1 | PILOT LAMP, 22 MM, RED | T | R | 1");
    expect(offers([{ "lamp Red": { manufacturer: "T" } }], taken)).toEqual([]);
    expect(takeOffers(withCabinet(m, null), [])).toEqual(withCabinet(m, null));
  });
});

describe("typed by hand, and counted by the app now", () => {
  const all = (extras: BomExtra[]) => layout({ fans: [fan(6), fan(4)], filters: [fan(4)], lock: "handle", master_key: "below", limit_switch: true, lamp: true, parts: [
    part("lamp", "H1", { colour: "Red" }), part("lamp", "H2", { colour: "Green" }), part("plate", "NP1", { width_mm: 200, height_mm: 40 }), part("meter", "DPM01", { width_mm: 96, height_mm: 96 }),
    part("hmi", "HMI01", { brand: "IDEC", model: "HG1G" }), part("selector", "S1"), part("button", "PB1"), part("own", "", { lib_key: "socket" }),
  ] }, { bom_extras: extras });
  const twice = (extra: BomExtra, m = all([extra])) => typedTwice(m, buildBom(m, LIB).rows).map((t) => t.row.description)[0] ?? null;

  it.each([
    ["1", "RTU CABINET, STEEL SHEET 2 MM", "CABINET, 600 × 900 × 250 MM"], ["", "OUTDOOR ENCLOSURE", "CABINET, 600 × 900 × 250 MM"],
    ["FAN01", "VENTILATION 220VAC", "FAN WITH COVER, 6 INCH"], ["", "VENTILATION FAN 4 INCH", "FAN WITH COVER, 4 INCH"], ["", "FAN 6\" FOR CABINET", "FAN WITH COVER, 6 INCH"], ["FAN02", "AXIAL", "FAN WITH COVER, 4 INCH"],
    ["", "INLET FILTER", "FILTER WITH COVER, 4 INCH"], ["", "Name plate", "NAME PLATE, 200 × 40 MM"], ["", "PILOT LAMP GREEN", "PILOT LAMP, 22 MM, GREEN"], ["", "INDICATOR LIGHT RED", "PILOT LAMP, 22 MM, RED"],
    ["FLOURESCENT", "TUBE", "LAMP LED T5, 300 MM, 4 W"], ["", "CABINET LAMP", "LAMP LED T5, 300 MM, 4 W"], ["SWITCH", "MICRO SWITCH, ROLLER", "LIMIT SWITCH"], ["", "POWER METER", "DIGITAL POWER METER, 96 × 96 MM"],
    ["", "TOUCH SCREEN 4.3 INCH", "HMI, 4.3 INCH"], ["", "SELECTOR SWITCH 2 POS", "SELECTOR SWITCH, 22 MM"], ["", "PUSHBUTTON", "PUSH BUTTON, 22 MM"], ["", "HANDLE", "DOOR HANDLE"], ["", "MASTER KEY", "MASTER KEY LOCK"], ["", "KEY LOCK", "MASTER KEY LOCK"],
    ["FAN03", "AXIAL 4 INCH", "FAN WITH COVER, 4 INCH"], ["", "HMI 4.3\"", "HMI, 4.3 INCH"],
    ["", "receptacle 220 vac", "RECEPTACLE, 220 VAC"],
  ])("%s %s → %s", (item_no, description, counted) => {
    expect(twice(typed(item_no, description))).toBe(counted);
  });

  it.each(["CABLE 10 METER", "MOUNTING PLATE", "TERMINAL CLAMP", "NETWORK SWITCH", "พัดลม", "OUTLET", "FANCY BOX"])("%s is something else", (description) => {
    expect(twice(typed("2", description))).toBeNull();
  });

  it("the same model is the same thing, whatever its name is", () => {
    expect(twice({ ...typed("", "OPERATOR"), model: "hg1g" })).toBe("HMI, 4.3 INCH");
    expect(twice({ ...typed("", "OUTLET"), model: "S-1" })).toBe("RECEPTACLE, 220 VAC");
    expect(twice({ ...typed("", ""), model: "S-1" }), "also when that is all").toBe("RECEPTACLE, 220 VAC");
  });

  it("the same number only if it has letters: a 1 is just the first line", () => {
    const at = (tag: string) => { const x = typed(tag, "OUTLET"); return twice(x, layout({ parts: [part("lamp", tag)] }, { bom_extras: [x] })); };
    expect([at("1"), at("P1")]).toEqual([null, "PILOT LAMP, 22 MM"]);
  });

  it("only what the app counts: without a fan, a typed fan is right", () => {
    expect(twice(typed("", "FAN 6 INCH"), layout({}, { bom_extras: [typed("", "FAN 6 INCH")] }))).toBeNull();
    expect(typedTwice(withCabinet(all([typed("1", "RTU CABINET")]), null), [])).toEqual([]);
    expect(twice({ ...typed("1", "RTU CABINET"), qty: 0 })).toBeNull();
    expect(twice(typed("", ""))).toBeNull();
    expect(twice(typed("", "PILOT LAMP"), layout({ lamp: true }, { bom_extras: [typed("", "PILOT LAMP")] })), "the lamp inside is another one").toBeNull();
  });

  it("a person decides: take the words, remove the line, or keep both", () => {
    const mine = { ...typed("1", "RTU CABINET, STEEL SHEET"), manufacturer: "LOCAL" }, m = all([mine, typed("", "CABLE")]), [t] = typedTwice(m, buildBom(m, LIB).rows);
    const taken = takeWords(m, t);
    expect(list(taken)[0]).toBe("1 | RTU CABINET, STEEL SHEET | LOCAL | EX-06 | 1");
    expect(taken.bom_extras!.map((x) => x.description)).toEqual(["CABLE"]);
    expect(list(dropTyped(m, mine.id))[0]).toBe(CABINET);
    expect(dropTyped(m, mine.id).bom_extras).toHaveLength(1);
    expect("bom_extras" in dropTyped(all([mine]), mine.id)).toBe(false);
    const kept = keepBoth(m, mine.id);
    expect(kept.bom_extras!.map((x) => x.keep)).toEqual([true, undefined]);
    expect(typedTwice(kept, buildBom(kept, LIB).rows)).toEqual([]);
    expect(list(kept)).toEqual(list(m));
  });

  it("a number that the app gives anyway is not kept, so it still counts on", () => {
    const m = layout({ fans: [fan(6)] }, { bom_extras: [typed("FAN01", "FAN 220 VAC")] }), [t] = typedTwice(m, buildBom(m, LIB).rows), taken = takeWords(m, t);
    expect(taken.cabinet!.bom).toEqual({ "fan 6": { description: "FAN 220 VAC" } });
    expect(list({ ...taken, cabinet: { ...taken.cabinet!, fans: [fan(6), fan(6)] } })[1]).toBe("FAN01, FAN02 | FAN 220 VAC |  | FAN 6 in. | 2");
  });

  it("the words of a lamp go to the lamp, but its tag stays as in the drawing", () => {
    const m = all([typed("LAMP-R", "PILOT LAMP RED, LED 24VDC")]), [t] = typedTwice(m, buildBom(m, LIB).rows);
    expect(list(takeWords(m, t))).toContain("H1 | PILOT LAMP RED, LED 24VDC |  |  | 1");
    const before = { ...m, cabinet: { ...m.cabinet!, bom: { "lamp Red": { model: "L-22R" } } } };
    expect(list(takeWords(before, t)), "what the line doesn't say stays").toContain("H1 | PILOT LAMP RED, LED 24VDC |  | L-22R | 1");
  });
});

function fan(inch: number) { return { side: "left" as const, inch: inch as 4, y_mm: 300 }; }
function typed(item_no: string, description: string): BomExtra { return { id: `x${++n}`, item_no, description, manufacturer: "", model: "", qty: 1 }; }
