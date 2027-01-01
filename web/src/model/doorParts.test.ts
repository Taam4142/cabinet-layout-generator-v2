import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { readLines } from "./cabinetLines";
import { withCabinet } from "./cabinetPanel";
import { circle, rect } from "./cabinetSymbols";
import {
  addDoorPart, centreDoorParts, COLOURS, copyBeside, doorBox, doorIssues, doorOverlaps, doorPartName, doorSize, doorsOf, lettersOf, moveDoorParts, printedText,
  removeDoorParts, rowOf, snapDoorParts, updateDoorPart, usualDoor, withParts, type Around, type Door, type Dragged, type NewDoorPart,
} from "./doorParts";
import { newModel } from "./factory";
import { boxesOverlap } from "./geometry";
import { hmiBrands, hmiOf, HMIS } from "./hmi";
import type { DoorKind, DoorPart, LayoutCabinet, Library } from "./types";

const LIB: Library = {
  socket: { lib_key: "socket", source: "rect", name: "Socket", width_mm: 70, height_mm: 90, band: 8 },
  open: { lib_key: "open", source: "rect", name: "Fan", width_mm: 60, height_mm: 60, custom: true, confirm: true },
  broken: { lib_key: "broken", source: "rect", name: "Broken", width_mm: 0, height_mm: 10 },
};
const part = (kind: DoorKind, x_mm: number, y_mm: number, more: Partial<DoorPart> = {}): DoorPart =>
  ({ id: more.tag ?? `${kind}${x_mm}`, kind, on: "front", x_mm, y_mm, width_mm: 29, height_mm: 29, tag: "", text: "", ...more });
/** The invented cabinet, 600 × 901, with a second door. */
const cabinet = (...parts: DoorPart[]): LayoutCabinet => withParts({ drawing: exampleCabinet() }, parts);
const MM: Around = { mm: 8 };
/** Adds these one after the other, each time with nothing selected. */
const adds = (c: LayoutCabinet, on: Door, whats: NewDoorPart[], around = MM) => whats.reduce((now, what) => addDoorPart(now, LIB, on, what, around).cabinet, c);
const places = (c: LayoutCabinet) => (c.parts ?? []).map((p) => [p.tag, p.x_mm, p.y_mm]);

describe("a new part on a door", () => {
  it("goes to the middle of the door, as high as such parts usually are, with its first tag and its real size", () => {
    const one = (kind: DoorKind, on: Door = "front") => { const { cabinet: c, id } = addDoorPart(cabinet(), LIB, on, { kind }, MM); expect(c.parts).toHaveLength(1); expect(c.parts![0].id).toBe(id); return c.parts![0]; };
    expect(one("lamp")).toMatchObject({ kind: "lamp", on: "front", x_mm: 300, y_mm: 325, width_mm: 29, height_mm: 29, tag: "H1", text: "" });
    expect(one("plate")).toMatchObject({ width_mm: 200, height_mm: 40, tag: "NP1", y_mm: 120 });
    expect(one("hmi", "door2")).toMatchObject({ on: "door2", brand: "Samkoon", model: "SK-102QS", width_mm: 273, height_mm: 211, tag: "HMI01" });
    expect(one("meter")).toMatchObject({ width_mm: 96, height_mm: 96, tag: "DPM01" }); // digital power meter
    expect(one("meter").unit).toBeUndefined(); // a power meter shows many
    expect([one("button").tag, one("selector").tag]).toEqual(["PB1", "S1"]);
    expect(one("lamp").unit).toBeUndefined();
    expect(one("lamp").brand).toBeUndefined();
  });

  it("has no colour until somebody chooses one. Only lamps and buttons are sold in colours", () => {
    expect(adds(cabinet(), "front", [{ kind: "lamp" }, { kind: "button" }]).parts!.every((p) => !("colour" in p))).toBe(true);
    expect(Object.keys(COLOURS)).toEqual(["lamp", "button"]);
    for (const list of Object.values(COLOURS)) expect(list).toEqual(expect.arrayContaining(["Red", "Yellow", "Green", "Blue", "White"]));
  });

  it("gets the first tag that is free, also when it is a special one", () => {
    expect(adds(cabinet(part("lamp", 100, 100, { tag: "H2" })), "front", [{ kind: "lamp" }, { kind: "lamp" }, { kind: "lamp" }]).parts!.map((p) => p.tag)).toEqual(["H2", "H1", "H3", "H4"]);
    expect(adds(cabinet(), "front", [{ kind: "lamp", tag: "L09" }, { kind: "lamp", tag: "L09" }]).parts!.map((p) => p.tag)).toEqual(["L09", "L10"]);
    expect(adds(cabinet(), "front", [{ kind: "own", lib_key: "socket" }, { kind: "own", lib_key: "socket" }]).parts!.map((p) => p.tag)).toEqual(["", ""]);
  });

  it("gets no tag that is on the panel", () => {
    const taken = ["H1", "H3", "K1"], c = adds(cabinet(), "front", [{ kind: "lamp" }], { mm: 8, taken });
    expect(c.parts![0].tag).toBe("H2");
    expect(copyBeside(c, LIB, c.parts![0].id, { mm: 8, taken })!.cabinet.parts![1].tag).toBe("H4");
  });

  it("goes beside others of its kind: to the right, then to the left, then into a new row", () => {
    const c = adds(cabinet(), "front", Array.from({ length: 9 }, () => ({ kind: "lamp" })));
    expect(places(c)).toEqual([["H1", 300, 325], ["H2", 375, 325], ["H3", 450, 325], ["H4", 525, 325], ["H5", 225, 325], ["H6", 150, 325], ["H7", 75, 325], ["H8", 300, 395], ["H9", 375, 395]]);
    expect(doorOverlaps(c, LIB).size).toBe(0);
  });

  it("stands at least 60 mm from the next one, also on a narrow door", () => {
    const c = cabinet(); c.drawing.geometry.body.width_mm = 300;
    expect(places(adds(c, "front", [{ kind: "lamp" }, { kind: "lamp" }])).map((p) => p[1])).toEqual([150, 210]);
    c.drawing.geometry.body.width_mm = 1200;
    expect(places(adds(c, "front", [{ kind: "lamp" }, { kind: "lamp" }])).map((p) => p[1]), "and at most 120").toEqual([600, 720]);
  });

  it("needs room for its own text, too", () => {
    const below = part("own", 300, 345 + 45, { lib_key: "socket" }); // it begins 5.5 mm below a lamp at 325
    expect(places(adds(cabinet(below), "front", [{ kind: "lamp" }])).pop()).toEqual(["H1", 300, 455]);
    expect(places(adds(cabinet(below), "front", [{ kind: "lamp", tag: "" }])).pop(), "without a tag there is no text").toEqual(["", 300, 325]);
  });

  it("goes beside the selected one, as far as its neighbours are from each other", () => {
    const c = cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 140, 200, { tag: "H2" }), part("lamp", 500, 600, { tag: "H3" }));
    const next = (near: string | null) => places(addDoorPart(c, LIB, "front", { kind: "lamp" }, { mm: 8, near }).cabinet).pop();
    expect(next("H2")).toEqual(["H4", 180, 200]);
    expect(next(null), "beside the last one").toEqual(["H4", 575, 600]);
    expect(next("H1"), "that place is taken, so behind the last one of the row").toEqual(["H4", 180, 200]);
    expect(places(addDoorPart(c, LIB, "front", { kind: "button" }, { mm: 8, near: "H2" }).cabinet).pop(), "another kind has its own row").toEqual(["PB1", 300, 405]);
    expect(places(addDoorPart(c, LIB, "door2", { kind: "lamp" }, { mm: 8, near: "H2" }).cabinet).pop(), "another door").toEqual(["H4", 300, 325]);
  });

  it("puts push buttons and selector switches into one row, but not meters and lamps", () => {
    const c = adds(cabinet(), "front", [{ kind: "selector" }, { kind: "button" }, { kind: "lamp" }, { kind: "meter" }]);
    expect(places(c)).toEqual([["S1", 300, 405], ["PB1", 375, 405], ["H1", 300, 325], ["DPM01", 300, 225]]);
  });

  it("goes below what is there, with room for the text", () => {
    const c = adds(cabinet(), "front", [{ kind: "plate" }, { kind: "hmi" }, { kind: "hmi" }]), [plate, a, b] = c.parts!.map((p) => doorBox(p, LIB));
    expect(a.y).toBeGreaterThan(plate.y + plate.h + 4);
    const plateAbove = part("plate", 300, 280, { width_mm: 200, height_mm: 40, text: "A\nB" });
    expect(places(adds(cabinet(plateAbove), "front", [{ kind: "lamp" }])).pop(), "a name plate has its text on it").toEqual(["H1", 300, 325]);
    expect(b.y - (a.y + a.h)).toBeGreaterThan(8 * 3); // "HMI01" stands between them
    expect(b.y - (a.y + a.h)).toBeLessThan(8 * 5);
    expect(c.parts!.map((p) => p.x_mm)).toEqual([300, 300, 300]);
    const words = (text: string) => { const s = adds(cabinet(part("selector", 300, 405, { text }), part("lamp", 420, 405, { text: "X" })), "front", [{ kind: "own", lib_key: "socket", y_mm: 405 }]).parts!.pop()!; return doorBox(s, LIB).y; };
    expect(words("MAN AUTO") - words("MAN"), "a text in two lines needs more room").toBeCloseTo(1.2 * 2.8 * 8, -1);
    const full = adds(c, "front", [{ kind: "hmi" }, { kind: "hmi" }]).parts!; // the door is full: it comes all the same, where such parts usually are
    expect(full).toHaveLength(5);
    expect(places({ ...c, parts: full }).pop()).toEqual(["HMI04", 300, 270]);
  });

  it("keeps off the locks", () => {
    const locks = [{ x: 200, y: 300, w: 60, h: 60 }, { x: 360, y: 300, w: 30, h: 90 }];
    expect(places(adds(cabinet(), "front", [{ kind: "lamp" }, { kind: "lamp" }, { kind: "lamp" }], { mm: 8, locks }))).toEqual([["H1", 300, 325], ["H2", 300, 395], ["H3", 225, 395]]);
    const c = cabinet(part("lamp", 300, 325, { tag: "H1" }));
    expect(copyBeside(c, LIB, "H1", { mm: 8, locks: [{ x: 0, y: 0, w: 600, h: 901 }] })).toBeNull();
  });

  it("goes into a hole that the maker drew for it, if that is free", () => {
    const drawn = readLines(rect(0, 0, 600, 901) + rect(60, 100, 259, 201) + circle(500, 500, 11.4) + circle(540, 500, 11.4));
    const c = adds(cabinet(), "door2", [{ kind: "hmi" }, { kind: "lamp" }, { kind: "button" }, { kind: "lamp" }], { mm: 8, drawn });
    expect(places(c)).toEqual([["HMI01", 189.5, 200.5], ["H1", 500, 500], ["PB1", 540, 500], ["H2", 580, 500]]);
    expect(places(adds(cabinet(), "door2", [{ kind: "hmi", brand: "IDEC", model: "HG1G", width_mm: 128, height_mm: 102 }], { mm: 8, drawn }))[0], "too large for this one").toEqual(["HMI01", 300, 270]);
  });

  it("stays where somebody let it go, on others too", () => {
    const c = cabinet(part("lamp", 100, 200, { tag: "H1" })), drawn = readLines(circle(500, 500, 11.4));
    expect(places(addDoorPart(c, LIB, "front", { kind: "lamp", x_mm: 101, y_mm: 203 }, { mm: 8, near: "H1", drawn }).cabinet).pop()).toEqual(["H2", 101, 203]);
  });

  it("of the library has the size from there", () => {
    const { cabinet: c } = addDoorPart(cabinet(), LIB, "inner", { kind: "own", lib_key: "socket" }, MM), [p] = c.parts!;
    expect(p).toMatchObject({ kind: "own", on: "inner", lib_key: "socket", width_mm: 70, height_mm: 90 });
    expect(doorSize(p, { socket: { ...LIB.socket, width_mm: 80 } } as Library)).toEqual({ w: 80, h: 90 });
    expect(doorSize(p, {}), "missing: as large as it was").toEqual({ w: 70, h: 90 });
    expect(doorSize({ ...p, kind: "lamp" }, LIB)).toEqual({ w: 70, h: 90 });
    expect(doorBox({ ...p, x_mm: 100, y_mm: 100 }, LIB)).toEqual({ x: 65, y: 55, w: 70, h: 90 });
  });
});

describe("one more beside it", () => {
  it("is the same with the next tag, and without its text", () => {
    const lamp = part("lamp", 300, 325, { tag: "H1", text: "POWER", colour: "Green" }), { cabinet: c, id } = copyBeside(cabinet(lamp), LIB, "H1", MM)!;
    expect(c.parts).toEqual([lamp, { ...lamp, id, tag: "H2", text: "", x_mm: 375 }]);
    const plate = part("plate", 150, 100, { tag: "NP1", text: "A\nB", width_mm: 200, height_mm: 40 });
    expect(copyBeside(cabinet(plate), LIB, "NP1", MM)!.cabinet.parts![1]).toMatchObject({ tag: "NP2", text: "A\nB", x_mm: 370 });
  });

  it("needs room in the row", () => {
    expect(copyBeside(cabinet(part("hmi", 300, 300, { tag: "HMI01", width_mm: 273, height_mm: 211 })), LIB, "HMI01", MM)).toBeNull();
    expect(copyBeside(cabinet(), LIB, "nobody", MM)).toBeNull();
  });
});

describe("parts on the doors", () => {
  const three = () => cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 200, 201, { tag: "H2" }), part("lamp", 500, 600, { tag: "H3" }));

  it("move, change and go, and an empty list leaves nothing in the project", () => {
    expect(places(moveDoorParts(three(), ["H1", "H3"], 1 / 3, -10 / 3))).toEqual([["H1", 100.33, 196.67], ["H2", 200, 201], ["H3", 500.33, 596.67]]);
    expect(updateDoorPart(three(), "H2", { text: "RUN", on: "door2" }).parts![1]).toMatchObject({ text: "RUN", on: "door2", x_mm: 200 });
    expect(places(removeDoorParts(three(), ["H1", "H2"]))).toEqual([["H3", 500, 600]]);
    expect(removeDoorParts(three(), ["H1", "H2", "H3"])).toEqual({ drawing: exampleCabinet() });
  });

  it("stand in a row when they are on one line of the same door", () => {
    const c = withParts(three(), [...three().parts!, part("lamp", 50, 199, { tag: "H4" }), part("lamp", 60, 200, { tag: "H5", on: "door2" }), part("lamp", 70, 203, { tag: "H6" })]);
    expect(rowOf(c, "H1").map((p) => p.tag)).toEqual(["H4", "H1", "H2"]);
    expect(rowOf(c, "nobody")).toEqual([]);
  });

  it("go to the middle of the door together", () => {
    expect(places(centreDoorParts(three(), LIB, ["H1", "H2"]))).toEqual([["H1", 250, 200], ["H2", 350, 201], ["H3", 500, 600]]);
    const wide = cabinet(part("lamp", 100, 200, { tag: "a" }), part("hmi", 300, 200, { tag: "b", width_mm: 200, height_mm: 100 }));
    expect(places(centreDoorParts(wide, LIB, ["a", "b"])).map((p) => p[1]), "their edges count, not their middles").toEqual([157.25, 357.25]);
    expect(centreDoorParts(three(), LIB, [])).toEqual(three());
    const both = cabinet(part("lamp", 100, 200, { tag: "a" }), part("lamp", 200, 200, { tag: "b", on: "door2" }), part("lamp", 400, 200, { tag: "c", on: "door2" }));
    expect(places(centreDoorParts(both, LIB, ["a", "b", "c"])).map((p) => p[1]), "each door for itself").toEqual([300, 200, 400]);
  });

  it("stay as far from the middle of the door when another cabinet is chosen", () => {
    const other = exampleCabinet(); other.geometry.body.width_mm = 800;
    const m = { ...newModel("T", "tall_floor", exampleCabinet()), cabinet: { ...three(), lock: "handle" as const } }, now = withCabinet(m, other);
    expect(now.cabinet).toMatchObject({ lock: "handle", drawing: other });
    expect(places(now.cabinet!)).toEqual([["H1", 200, 200], ["H2", 300, 201], ["H3", 600, 600]]);
    expect(withCabinet({ ...m, cabinet: { drawing: exampleCabinet() } }, other).cabinet).toEqual({ drawing: other });
    expect(withCabinet(m, null).cabinet).toBeUndefined();
  });

  it("have names that people find: the tag, or what it is and where", () => {
    expect(doorPartName(part("lamp", 100, 200.25, { tag: "H1" }))).toBe('"H1"');
    expect(doorPartName(part("lamp", 100, 200.25))).toBe("pilot lamp at X 100, Y 200.25");
    expect(doorPartName(part("hmi", 100, 200))).toBe("HMI at X 100, Y 200");
    expect(doorPartName(part("own", 100, 200, { lib_key: "socket" }), LIB)).toBe("Socket at X 100, Y 200");
    expect(doorPartName(part("own", 100, 200, { lib_key: "gone" }), LIB)).toBe("part at X 100, Y 200");
    expect(doorPartName(part("horn" as DoorKind, 100, 200))).toBe("part at X 100, Y 200");
  });

  it("print their text, or their tag as long as they have none", () => {
    expect(printedText(part("lamp", 0, 0, { tag: "H1", text: " POWER " }))).toBe("POWER");
    expect(printedText(part("lamp", 0, 0, { tag: " H1", text: "  " }))).toBe("H1");
    expect(printedText(part("plate", 0, 0, { tag: "NP1", text: "PUMP" }))).toBe("");
  });

  it("are on the front, on the second door if there is one, and inside only out of the library", () => {
    const two = exampleCabinet(), one = exampleCabinet(); delete one.geometry.views.door2;
    expect([doorsOf("lamp", two), doorsOf("own", two)]).toEqual([["front", "door2"], ["front", "door2", "inner"]]);
    expect([doorsOf("lamp", one), doorsOf("own", one)]).toEqual([["front"], ["front", "inner"]]);
    expect([usualDoor("plate", two), usualDoor("hmi", two), usualDoor("own", two), usualDoor("hmi", one)]).toEqual(["front", "door2", "door2", "front"]);
  });
});

describe("what holds a part that somebody drags", () => {
  const c = cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 180, 200, { tag: "H2" }), part("lamp", 300, 500, { tag: "H3" }), part("lamp", 420, 500, { tag: "H4", on: "door2" }));
  const drag = (dx: number, dy: number, more: Partial<Dragged> = {}) => snapDoorParts(c, LIB, { ids: ["H3"], held: "H3", holes: [], reach: 10, step: 5, ...more }, dx, dy);

  it("the line of other parts, the same distance, the middle between two, or the part above", () => {
    expect(drag(-37, -293)).toEqual({ dx: -40, dy: -300, x: 260, y: 200 }); // 80 mm further, as H1 and H2 are
    expect(drag(-275, -300)).toEqual({ dx: -280, dy: -300, x: 20, y: 200 }); // …and at the other end
    expect(drag(-155, -300)).toEqual({ dx: -160, dy: -300, x: 140, y: 200 });
    expect(drag(-203, 0)).toEqual({ dx: -200, dy: 0, x: 100 });
    expect(drag(-203, -150), "the same distance counts only on the line of the others").toEqual({ dx: -200, dy: -150, x: 100 });
    expect(drag(-37, -150).x).toBeUndefined();
    const two = withParts(c, [...c.parts!, part("lamp", 110, 700, { tag: "H6" })]), to = (dx: number) => snapDoorParts(two, LIB, { ids: ["H3"], held: "H3", holes: [], reach: 10, step: 5 }, dx, 60).x;
    expect([to(-197), to(-193)], "the nearest one").toEqual([100, 110]);
    const more = withParts(c, [...c.parts!, part("lamp", 560, 700, { tag: "H5" })]);
    expect(snapDoorParts(more, LIB, { ids: ["H3"], held: "H3", holes: [], reach: 10, step: 5 }, 70, -300), "between H2 and H5, but H5 is on another line").toEqual({ dx: 70, dy: -300, y: 200 });
  });

  it("the middle of the door, for all of them together", () => {
    expect(drag(4, 33)).toEqual({ dx: 0, dy: 35, x: 300 });
    const both = snapDoorParts(c, LIB, { ids: ["H1", "H2"], held: "H2", holes: [], reach: 10, step: 5 }, 157, 100);
    expect(both).toEqual({ dx: 160, dy: 100, x: 300 }); // H1 at 260 and H2 at 340
  });

  it("a hole that it fits into, before everything else", () => {
    const holes = [{ x: 109, y: 189, w: 22, h: 22 }]; // its middle is 120, 200: H1 is nearer
    expect(drag(-195, -300, { holes })).toEqual({ dx: -180, dy: -300, x: 120, y: 200 });
    expect(drag(-155, -300, { holes }).x).toBe(140);
  });

  it("nothing that is too far, on another door, or itself", () => {
    expect(drag(111, 3)).toEqual({ dx: 110, dy: 5 });
    expect(drag(119, 3), "H4 is on the other door").toEqual({ dx: 120, dy: 5 });
    expect(drag(12, 12, { reach: 0, step: 1 })).toEqual({ dx: 12, dy: 12 });
    expect(drag(12.4, 12.6, { reach: 0, step: 1 })).toEqual({ dx: 12, dy: 13 });
    expect(drag(5, 5, { held: "nobody" })).toEqual({ dx: 0, dy: 0 });
  });
});

describe("what is wrong on the doors", () => {
  const issues = (c: LayoutCabinet, n = 8) => doorIssues(c, LIB, n).map((i) => [i.level, i.code, i.message, i.ref]);

  it("is nothing on a good one", () => {
    expect(issues(cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 200, 200, { tag: "H2" }), part("own", 300, 600, { tag: "X", on: "inner", lib_key: "socket" })))).toEqual([]);
    expect(issues(cabinet())).toEqual([]);
  });

  it("says what lies on what, and what stands out", () => {
    expect(issues(cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 110, 200, { tag: "H2" }), part("lamp", 100, 200, { tag: "H3", on: "door2" })))).toEqual([["warning", "OVERLAP", '"H1" overlaps "H2" on the front door', "H2"]]);
    expect(doorOverlaps(cabinet(part("lamp", 100, 200, { tag: "H1" }), part("lamp", 110, 200, { tag: "H2" }), part("lamp", 100, 200, { tag: "H3", on: "door2" })), LIB)).toEqual(new Set(["H1", "H2"]));
    expect(issues(cabinet(part("lamp", 10, 200, { tag: "H1", on: "door2" })))).toEqual([["warning", "OFF_DOOR", '"H1" extends beyond the inner door', "H1"]]);
    expect(issues(cabinet(part("own", 300, 880, { tag: "X", on: "inner", lib_key: "socket" })))[0][2]).toBe('"X" extends beyond the cabinet');
  });

  it("keeps what is on a door that this cabinet doesn't have, and says so", () => {
    const c = cabinet(part("lamp", 100, 200, { tag: "H1", on: "door2" }), part("lamp", 100, 200, { tag: "H2" })); delete c.drawing.geometry.views.door2;
    expect(issues(c)).toEqual([["error", "NO_DOOR", '"H1" is on the inner door, but this cabinet has none. So it is not drawn', "H1"]]);
  });

  it("finds sizes that can't be drawn or that nobody confirmed, and parts of a newer version", () => {
    expect(issues(cabinet(part("meter", 100, 200, { tag: "V1", width_mm: 0 })))).toEqual([["error", "BAD_SIZE", '"V1" on the front door is 0 × 29 mm', "V1"]]);
    expect(issues(cabinet(part("own", 100, 200, { tag: "F", lib_key: "open" })))).toEqual([["warning", "SIZE_UNCONFIRMED", '"F" on the front door: the size 60 × 60 mm is not confirmed', "F"]]);
    expect(issues(cabinet(part("horn" as DoorKind, 100, 200, { tag: "Z" }), part("lamp", 100, 200, { id: "q", on: "roof" as Door }))).map((i) => [i[1], i[3]])).toEqual([["BAD_DOOR_PART", "Z"], ["BAD_DOOR_PART", "q"]]);
    expect(issues(cabinet(part("horn" as DoorKind, 100, 200)))[0][2]).toBe("this app doesn't know what a part on a door is. Delete it, or open the project with a newer version");
  });

  it("letters need no room beside those on another door", () => {
    const near = (on: Door) => { const c = cabinet(part("lamp", 200, 200, { tag: "a", text: "COMMUNICATION" }), part("lamp", 240, 200, { tag: "b", on })); return lettersOf(c.parts![0], c, LIB, 8); };
    expect(near("door2")[0].em).toBeGreaterThan(2 * near("front")[0].em);
  });

  it("warns when nobody can read the letters", () => {
    const plate = part("plate", 300, 100, { tag: "NP1", text: "PUMP STATION 7\nCONTROL CABINET", width_mm: 200, height_mm: 40 });
    expect(issues(cabinet(plate))).toEqual([]);
    expect(issues(cabinet(plate), 15)).toEqual([["warning", "TEXT_SMALL", 'the letters on "NP1" are only 0.5 mm high on A3. Fewer lines or a larger plate help', "NP1"]]);
    expect(issues(cabinet({ ...plate, text: "PUMP STATION 7" }), 15)).toEqual([]);
    const lamps = ["COMMUNICATIONFAILURE", "RUN"].map((text, i) => part("lamp", 200 + 40 * i, 200, { tag: `H${i + 1}`, text }));
    expect(issues(cabinet(lamps[0], lamps[1]))[0]).toEqual(["warning", "TEXT_SMALL", 'there is so little room beside "H1" that the letters under it are only 0.2 mm high on A3', "H1"]);
  });
});

describe("the list of operator panels", () => {
  it("begins with the one that a new part gets, and each fits into its hole", () => {
    expect(hmiBrands()).toEqual(["Samkoon", "Siemens", "Mitsubishi", "IDEC"]);
    expect(HMIS[0]).toEqual({ brand: "Samkoon", model: "SK-102QS", inch: 10.2, front: { w: 273, h: 211 }, hole: { w: 259, h: 201 }, depth: 44 });
    expect(new Set(HMIS.map((h) => `${h.brand} ${h.model}`)).size).toBe(HMIS.length);
    for (const { model, front, hole, screen, inch, depth } of HMIS) {
      expect(front.w > hole.w && front.h > hole.h && depth > 25 && depth < 80, model).toBe(true);
      if (screen) {
        expect(screen.w < hole.w && screen.h < hole.h, model).toBe(true);
        expect(Math.abs(Math.hypot(screen.w, screen.h) / 25.4 - inch), `${model}: the screen is as large as its inches say`).toBeLessThan(0.35);
      }
    }
    expect(hmiOf("Siemens", "KTP700 Basic")!.front).toEqual({ w: 214, h: 158 });
    expect([hmiOf("IDEC", "KTP700 Basic"), hmiOf(undefined, undefined)]).toEqual([undefined, undefined]);
  });
});

it("two new parts never lie on each other, wherever there is room", () => {
  let c = cabinet();
  for (let i = 0; i < 24; i++) c = addDoorPart(c, LIB, i % 3 ? "front" : "door2", { kind: (["lamp", "button", "meter", "plate", "own", "selector"] as const)[i % 6], lib_key: "socket" }, MM).cabinet;
  const boxes = c.parts!.map((p) => ({ on: p.on, box: doorBox(p, LIB) }));
  expect(boxes.flatMap((a, i) => boxes.slice(0, i).filter((b) => a.on === b.on && boxesOverlap(a.box, b.box)))).toEqual([]);
});
