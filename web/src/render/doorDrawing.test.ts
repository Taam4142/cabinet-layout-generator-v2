import { describe, expect, it } from "vitest";
import { exampleCabinet } from "../model/cabinet.example";
import { around, readLines } from "../model/cabinetLines";
import { doorBox } from "../model/doorParts";
import { widthEm } from "../model/sheet";
import type { Box } from "../model/geometry";
import type { DoorKind, DoorPart, LayoutCabinet, Library } from "../model/types";
import { coverPieces, doorPieces, inOrder, overPanel, type DoorPiece } from "./doorDrawing";

const LIB: Library = {
  socket: { lib_key: "socket", source: "rect", name: "Socket", width_mm: 70, height_mm: 90, band: 8 },
  flat: { lib_key: "flat", source: "rect", name: "Flat", width_mm: 200, height_mm: 0 },
};
const part = (kind: DoorKind, x_mm: number, y_mm: number, more: Partial<DoorPart> = {}): DoorPart =>
  ({ id: `${kind}${x_mm}`, kind, on: "front", x_mm, y_mm, width_mm: 29, height_mm: 29, tag: "", text: "", ...more });
const cabinet = (...parts: DoorPart[]): LayoutCabinet => ({ drawing: exampleCabinet(), parts });
/** The one part on the front, at 1:8. */
const one = (p: DoorPart, mm = 8): DoorPiece => doorPieces(cabinet(p), LIB, null, mm).front![0];
const boxes = (d: string): Box[] => readLines(d).map((l) => l.box);
const near = (b: Box) => ({ x: expect.closeTo(b.x, 1), y: expect.closeTo(b.y, 1), w: expect.closeTo(b.w, 1), h: expect.closeTo(b.h, 1) });

describe("a part on a door", () => {
  const sized: [DoorKind, Partial<DoorPart>][] = [
    ["lamp", {}], ["button", {}], ["selector", {}], ["plate", { width_mm: 200, height_mm: 40 }], ["meter", { width_mm: 96, height_mm: 96 }],
    ["hmi", { width_mm: 273, height_mm: 211, brand: "Samkoon", model: "SK-102QS" }], ["hmi", { width_mm: 5, height_mm: 4 }], ["plate", { width_mm: 5, height_mm: 4 }],
  ];
  it.each(sized)("%s: its lines are as large as it is, around its middle, in words that the service can read", (kind, more) => {
    const p = part(kind, 0.1 + 0.2, 200 + 1e-7, more), { area, lines } = one(p), read = readLines(lines);
    expect(area).toEqual(doorBox(p, LIB));
    expect(read.length).toBeGreaterThan(0);
    expect(lines).toMatch(/^[MLAZ\d\s.-]+$/);
    expect(around(read.map((l) => l.box))).toEqual(near(area));
    if (kind === "plate" || kind === "hmi") expect(read[0].points[1].x, "round corners are never larger than the part").toBeGreaterThanOrEqual(read[0].points[0].x);
  });

  it("each kind looks different, and a colour is only for the parts list", () => {
    expect(one(part("lamp", 100, 200, { tag: "H1", colour: "Red" }))).toEqual(one(part("lamp", 100, 200, { tag: "H1" })));
    expect(new Set(["lamp", "button", "selector"].map((k) => one(part(k as DoorKind, 100, 200)).lines)).size).toBe(3);
  });

  it("an operator panel shows its screen: as the maker says, else as large as its inches say", () => {
    const screen = (brand: string, model: string, w = 273, h = 211) => { const b = boxes(one(part("hmi", 300, 400, { width_mm: w, height_mm: h, brand, model })).lines); expect(b).toHaveLength(3); return b[2]; };
    expect(screen("Siemens", "KTP700 Basic", 214, 158)).toEqual(near({ x: 300 - 154.1 / 2, y: 400 - 85.9 / 2, w: 154.1, h: 85.9 }));
    const usual = screen("Samkoon", "SK-102QS");
    expect(Math.hypot(usual.w, usual.h) / 25.4).toBeCloseTo(10.2, 1);
    expect(usual.w / usual.h).toBeCloseTo(1024 / 600, 1);
    expect(screen("Somebody", "X", 200, 100)).toEqual(near({ x: 220, y: 367, w: 160, h: 66 }));
  });

  it("an operator panel whose size nobody confirmed has a dashed outline, as large as the other one; one out of the list never", () => {
    const at = { width_mm: 200, height_mm: 150, brand: "X", model: "Y" }, sure = one(part("hmi", 300, 300, at)), p = one(part("hmi", 300, 300, { ...at, confirm: true })), outline = readLines(p.lines).length - readLines(sure.lines).length;
    expect(outline).toBeGreaterThan(20);
    expect(around(boxes(p.lines))).toEqual(near(around(boxes(sure.lines))!));
    expect(p.lines).toMatch(/^[MLAZ\d\s.-]+$/);
    expect(one(part("hmi", 300, 300, { brand: "Samkoon", model: "SK-102QS", confirm: true })).lines).toBe(one(part("hmi", 300, 300, { brand: "Samkoon", model: "SK-102QS" })).lines);
    expect(readLines(one(part("hmi", 300, 300, { width_mm: 5, height_mm: 4, confirm: true })).lines).length).toBeGreaterThan(0);
  });

  it("a meter has its unit in it, and all of it fits into a smaller one", () => {
    const large = one(part("meter", 300, 400, { width_mm: 96, height_mm: 96, unit: "V" })), small = one(part("meter", 300, 400, { width_mm: 48, height_mm: 96, unit: "V" }));
    expect(large.texts).toEqual([{ text: "V", x: 325, y: expect.closeTo(395.7, 1), em: 16 }]);
    expect(small.texts).toEqual([{ text: "V", x: 312.5, y: expect.closeTo(397.9, 1), em: 8 }]);
    expect(boxes(small.lines).slice(1).every((b) => b.x >= 276 && b.x + b.w <= 324)).toBe(true);
    expect(one(part("meter", 300, 400, { width_mm: 96, height_mm: 96, unit: " " })).texts).toEqual([]);
    expect(one(part("meter", 300, 400, { width_mm: 96, height_mm: 96, unit: "COS PHI" })).texts[0].em).toBeLessThan(12);
  });

  it("a meter is a digital one: a display with digits, and buttons below it. Nothing lies on its unit", () => {
    const { lines, texts: [unit] } = one(part("meter", 300, 400, { width_mm: 96, height_mm: 96, unit: "kWh" })), [face, display, ...rest] = boxes(lines), half = (widthEm("kWh") * unit.em) / 2;
    expect([face, display]).toEqual([near({ x: 252, y: 352, w: 96, h: 96 }), near({ x: 262, y: 362, w: 76, h: 56 })]);
    expect([rest.filter((b) => b.y < 418).length, rest.filter((b) => b.y > 418).length]).toEqual([6, 4]);
    expect(lines).not.toMatch(/A(?!3 3 )/); // no scale: only the round corners
    expect([unit.x - half > Math.max(...rest.slice(0, 6).map((b) => b.x + b.w)), unit.x + half < 338]).toEqual([true, true]);
  });

  it("its text stands under it, a name plate has its lines on it", () => {
    expect(one(part("lamp", 100, 200, { text: "RUN", tag: "H1" })).texts).toEqual([{ text: "RUN", x: 100, y: expect.closeTo(238, 0), em: expect.closeTo(22.4, 5) }]);
    expect(one(part("lamp", 100, 200, { tag: "H1" })).texts[0].text).toBe("H1");
    const plate = one(part("plate", 300, 100, { width_mm: 200, height_mm: 40, tag: "NP1", text: "PUMP 7\nCONTROL" }));
    expect(plate.texts.map((t) => [t.text, t.x, !!t.bold])).toEqual([["PUMP 7", 300, true], ["CONTROL", 300, false]]);
    for (const t of plate.texts) expect(t.y > 80 && t.y < 120).toBe(true);
    expect(one(part("plate", 300, 100, { width_mm: 200, height_mm: 40, text: "PUMP 7" }), 20).texts[0].em, "engraved: as large on every paper").toBe(one(part("plate", 300, 100, { width_mm: 200, height_mm: 40, text: "PUMP 7" })).texts[0].em);
  });

  it("one of the library brings its own drawing", () => {
    expect(one(part("own", 300, 400, { lib_key: "socket", tag: "X1" }))).toEqual({ id: "own300", area: { x: 265, y: 355, w: 70, h: 90 }, lines: "", lib_key: "socket", texts: [expect.objectContaining({ text: "X1" })] });
  });

  it("one that can't be drawn is a red box that says why, and nothing else", () => {
    const red = (p: DoorPart) => { const { area, red: r, ...rest } = one(p); expect(rest).toEqual({ id: p.id, lines: "", texts: [] }); expect(r!.box).toEqual(area); return [r!.texts.map((t) => t.text), area]; };
    expect(red(part("own", 300, 400, { lib_key: "gone", tag: "X1", width_mm: 100, height_mm: 20 }))).toEqual([["X1", "PART", "MISSING"], { x: 250, y: 380, w: 100, h: 40 }]);
    expect(red(part("own", 300, 400, { lib_key: "flat" }))).toEqual([["PART", "SIZE 200 X 0"], { x: 280, y: 380, w: 40, h: 40 }]);
    expect(red(part("own", 300, 400))[0]).toEqual(["PART", "MISSING"]);
    expect(red(part("meter", 300, 400, { width_mm: -3 }))).toEqual([["PART", "SIZE -3 X 29"], { x: 280, y: 380, w: 40, h: 40 }]);
    expect(red(part("horn" as DoorKind, 300, 400, { tag: "Z" }))[0]).toEqual(["Z", "PART", "UNKNOWN"]);
  });
});

describe("fans and filters", () => {
  const areas = { left: { x: 2, y: 35, w: 223, h: 840 }, right: { x: 23, y: 35, w: 223, h: 840 } };
  const sides = (c: Partial<LayoutCabinet>, mm = 8) => coverPieces({ drawing: exampleCabinet(), ...c }, areas, mm);

  it("a fan is a plain square, a filter has seven slots; both in the middle of their side", () => {
    const { left, right, front } = sides({ fans: [{ side: "right", inch: 4, y_mm: 225 }], filters: [{ side: "left", inch: 4, y_mm: 700 }] }), [fan] = right!, [filter] = left!;
    expect(front).toBeUndefined();
    expect([fan.id, fan.area, filter.id, filter.area]).toEqual(["fan1", { x: 59.5, y: 150, w: 150, h: 150 }, "filter1", { x: 38.5, y: 625, w: 150, h: 150 }]);
    expect(boxes(fan.lines)).toEqual([near(fan.area)]);
    const [cover, ...slots] = boxes(filter.lines);
    expect(cover).toEqual(near(filter.area));
    expect(slots.map((s) => s.y)).toEqual([-3, -2, -1, 0, 1, 2, 3].map((i) => expect.closeTo(700 + i * 18, 1)));
    for (const s of slots) expect(s).toEqual(near({ ...s, x: 53.5, w: 120, h: 0 }));
    for (const p of [fan, filter]) expect(p.lines).toMatch(/^[MLAZ\d\s.-]+$/); // the DXF service can read it
  });

  it("the text says what it is, in the middle above it", () => {
    const [fan] = sides({ fans: [{ side: "right", inch: 4, y_mm: 225 }] }).right!;
    expect(fan.texts).toEqual([{ text: "FAN 4 in.", x: 134.5, y: expect.closeTo(142.5, 1), em: expect.closeTo(22.4, 5) }]);
  });

  it("two on one side: both are there, in the order of the list. Without any there is nothing", () => {
    expect(sides({ fans: [{ side: "left", inch: 4, y_mm: 700 }, { side: "left", inch: 4, y_mm: 300 }] }).left!.map((p) => p.id)).toEqual(["fan1", "fan2"]);
    expect([sides({}), sides({ fans: [] })]).toEqual([{}, {}]);
  });
});

describe("what is seen through the glass", () => {
  const glass = { x: 100, y: 100, w: 400, h: 600 }, D2 = { on: "door2" as const };
  const front = (...parts: DoorPart[]) => doorPieces(cabinet(...parts), LIB, glass, 8).front ?? [];

  it("a part behind it, with its letters, as on its own door", () => {
    const lamp = part("lamp", 300, 400, { ...D2, text: "RUN" }), all = doorPieces(cabinet(lamp), LIB, glass, 8);
    expect(all.front).toEqual([{ ...all.door2![0], behind: true }]);
    expect(all.door2![0].behind).toBeUndefined();
    expect(doorPieces(cabinet(lamp), LIB, null, 8).front).toBeUndefined();
  });

  it("only the part of it that the glass shows; letters only as a whole", () => {
    const [p] = front(part("hmi", 110, 400, { ...D2, width_mm: 200, height_mm: 100, tag: "HMI01" }));
    expect(p.area).toEqual({ x: 100, y: 350, w: 110, h: 100 });
    expect(Math.min(...boxes(p.lines).map((b) => b.x))).toBeGreaterThanOrEqual(100);
    expect(Math.max(...boxes(p.lines).map((b) => b.x + b.w))).toBeCloseTo(210, 1);
    expect(p.texts).toEqual([]);
    expect(front(part("lamp", 300, 680, { ...D2, text: "RUN" }))[0]).toMatchObject({ texts: [], area: { h: 29 } });
    expect(front(part("lamp", 300, 640, { ...D2, text: "RUN" }))[0].texts).toHaveLength(1);
    expect(front(part("lamp", 120, 400, { ...D2, text: "COMMUNICATION" }))[0].texts, "its text begins outside").toEqual([]);
    expect(front(part("lamp", 480, 400, { ...D2, text: "COMMUNICATION" }))[0].texts).toEqual([]);
    expect([105, 125].map((y) => front(part("meter", 300, y, { ...D2, width_mm: 96, height_mm: 96, unit: "V" }))[0].texts.length)).toEqual([0, 1]);
    expect(front(part("plate", 300, 105, { ...D2, width_mm: 200, height_mm: 40, text: "A\nB" }))[0].texts.map((t) => t.text), "the first line is above it").toEqual(["B"]);
  });

  it("nothing of what is beside it, or touches it", () => {
    expect(front(part("lamp", 50, 400, D2), part("lamp", 550, 400, D2), part("lamp", 300, 50, D2), part("lamp", 300, 750, D2), part("lamp", 85.5, 400, D2))).toEqual([]);
  });

  it("of one from the library that is cut only the outline, of a red box nothing", () => {
    const [p] = front(part("own", 100, 400, { ...D2, lib_key: "socket" }));
    expect(p).toEqual({ id: "own100", area: { x: 100, y: 355, w: 35, h: 90 }, lines: expect.any(String), texts: [], behind: true });
    expect(around(boxes(p.lines))).toEqual({ x: 100, y: 355, w: 35, h: 90 });
    expect(front(part("own", 100, 400, { ...D2, lib_key: "gone" }))).toEqual([]);
    expect(front(part("own", 300, 400, { ...D2, lib_key: "gone" }))[0].red).toBeDefined();
    expect(front(part("own", 300, 400, { ...D2, lib_key: "socket" }))[0].lib_key).toBe("socket");
  });
});

describe("the order", () => {
  const D2 = { on: "door2" as const }, glass = { x: 0, y: 0, w: 600, h: 900 };
  const words = (list: ReturnType<typeof inOrder>) => list.map((p) => ("area" in p ? p.id : p.text));

  it("what is behind the glass, then the front door; on each door the texts come last", () => {
    const { front } = doorPieces(cabinet(part("plate", 300, 100, { width_mm: 200, height_mm: 40, text: "PUMP" }), part("lamp", 100, 200, { tag: "H1" }), part("lamp", 300, 400, { ...D2, tag: "H2" }), part("lamp", 400, 400, { ...D2, tag: "H3" })), LIB, glass, 8);
    expect(words(inOrder(front))).toEqual(["lamp300", "lamp400", "H2", "H3", "plate300", "lamp100", "PUMP", "H1"]);
    expect(front!.map((p) => !!p.behind), "so a click takes the one in front").toEqual([true, true, false, false]);
    expect(inOrder(undefined)).toEqual([]);
  });

  it("each view has only its own parts; a second door that isn't there shows nothing", () => {
    const parts = [part("lamp", 100, 200), part("lamp", 200, 200, D2), part("own", 300, 200, { on: "inner", lib_key: "socket" })];
    const ids = (c: LayoutCabinet) => Object.fromEntries(Object.entries(doorPieces(c, LIB, null, 8)).map(([v, p]) => [v, p.map((o) => o.id)]));
    expect(ids(cabinet(...parts))).toEqual({ front: ["lamp100"], door2: ["lamp200"], inner: ["own300"] });
    const c = cabinet(...parts); delete c.drawing.geometry.views.door2;
    expect(ids(c)).toEqual({ front: ["lamp100"], inner: ["own300"] });
    expect(doorPieces({ drawing: exampleCabinet() }, LIB, glass, 8)).toEqual({});
  });

  it("what lies in front of the panel hides the text of a duct there", () => {
    expect(overPanel(doorPieces(cabinet(part("own", 300, 200, { on: "inner", lib_key: "socket" }), part("lamp", 1, 1)), LIB, null, 8), { x: 25, y: 50 })).toEqual([{ x: 240, y: 105, w: 70, h: 90 }]);
    expect(overPanel({}, { x: 25, y: 50 })).toEqual([]);
  });
});
