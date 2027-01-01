import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import type { Inside } from "./cabinetDepth";
import type { SideAreas } from "./cabinetSides";
import { newCustomPart } from "./confirm";
import { AIR_MM, coverDepth, depthIssues, depthOf, doorDepth, inMm, namesOf, roomOf } from "./depth";
import { addDuct, addElement, addSet, updateDuct, updateElement, updateGroup } from "./edit";
import { newModel } from "./factory";
import type { DoorPart, LayoutCabinet, LayoutModel, Library, RectLibItem } from "./types";

/** An invented cabinet, 600 × 901 × 250. The plate, 550 × 800, is at 25, 50. Its front is 230 behind the front door, and 180 behind the second one. */
const ONE: Inside = { front: 0, door2: null, plate: 230 }, TWO: Inside = { front: 0, door2: 50, plate: 230 };
const AREAS: SideAreas = { left: { x: 0, y: 0, w: 230, h: 901 }, right: { x: 20, y: 0, w: 230, h: 901 } };
const item = (lib_key: string, w: number, h: number, depth_mm?: number): RectLibItem => ({ lib_key, source: "rect", name: lib_key, width_mm: w, height_mm: h, ...(depth_mm !== undefined && { depth_mm }) });
const LIB: Library = { psu: item("psu", 40, 120, 125), flat: item("flat", 40, 120, 40), cap: item("cap", 5, 120, 60), odd: item("odd", 40, 120), zero: item("zero", 40, 120, 0), big: item("big", 40, 120, 130) };

const empty = (cabinet: Omit<LayoutCabinet, "drawing"> = {}): LayoutModel => {
  const m = newModel("T", "tall_floor", exampleCabinet());
  return { ...m, plate: { ...m.plate, width_mm: 550, height_mm: 800 }, ducts: [], cabinet: { drawing: exampleCabinet(), ...cabinet } };
};
/** One part of the library with its corner there on the plate. */
const put = (m: LayoutModel, key: string, x: number, y: number, tag = key.toUpperCase()): LayoutModel => { const { model, id } = addElement(m, key, LIB, x, y); return updateElement(model, id, { x_mm: x, y_mm: y, tag }); };
const door = (p: Partial<DoorPart>): DoorPart => ({ id: p.tag ?? "HMI01", kind: "hmi", on: "front", x_mm: 300, y_mm: 300, width_mm: 200, height_mm: 150, tag: "HMI01", text: "", depth_mm: 40, ...p });
/** ONE has no second door, so its drawing has none either. */
const onlyOne = (m: LayoutModel): LayoutModel => { if (!m.cabinet) return m; const { drawing } = m.cabinet, { door2: _, ...views } = drawing.geometry.views; return { ...m, cabinet: { ...m.cabinet, drawing: { ...drawing, geometry: { ...drawing.geometry, views } } } }; };
const check = (m: LayoutModel, inside = ONE, areas: SideAreas | null = null) => depthOf(inside.door2 === null ? onlyOne(m) : m, LIB, inside, areas);
const says = (m: LayoutModel, inside = ONE, areas: SideAreas | null = null) => depthIssues(check(m, inside, areas)).map((i) => `${i.level} ${i.message}`);
const between = (m: LayoutModel, inside = ONE) => check(m, inside).meetings.filter((x) => x.from && x.to).map((x) => x.mm);

describe("how much air there is", () => {
  // the part on the plate is in front of x 275 to 315, y 250 to 370
  const facing = (depth_mm: number, p: Partial<DoorPart> = {}) => put(empty({ parts: [door({ depth_mm, ...p })] }), "psu", 250, 200);

  it("from the part on the door to the one on the plate", () => {
    expect(between(facing(40))).toEqual([65]); // 230 - 125 - 40
    expect(between(facing(40, { on: "door2" }), TWO)).toEqual([15]);
  });

  it("30 mm or more is enough, less is a notice, and on top of each other is a mistake", () => {
    const room = (depth: number) => { const c = check(facing(depth)); return [c.rooms.get("HMI01"), ...c.solids.filter((s) => s.on === "plate").map((s) => c.rooms.get(s.id))]; };
    expect(AIR_MM).toBe(30);
    expect([75, 76, 105, 105.04, 106].map(room)).toEqual([["free", "free"], ["tight", "tight"], ["tight", "tight"], ["tight", "tight"], ["hit", "hit"]]);
    expect(room(75.4)).toEqual(["free", "free"]); // 29.6 is 30 for people
    expect(says(facing(75))).toEqual([]);
    expect(says(facing(80))).toEqual(['warning only 25 mm between "HMI01" on the front door and "PSU". Less than 30 mm is little room for wires']);
    expect(says(facing(117))).toEqual(['error "HMI01" on the front door and "PSU" are in each other\'s way: 12 mm too deep']);
  });

  it("side by side they don't meet: to the left, to the right, above and below", () => {
    for (const at of [{ x_mm: 174 }, { x_mm: 416 }, { y_mm: 174 }, { y_mm: 446 }]) expect(between(facing(200, at)), JSON.stringify(at)).toEqual([]);
    for (const at of [{ x_mm: 176 }, { x_mm: 414 }, { y_mm: 176 }, { y_mm: 444 }]) expect(between(facing(200, at)), JSON.stringify(at)).toHaveLength(1);
  });

  it("the plate is in the middle of its place in the cabinet, also a smaller one", () => {
    const m = facing(80), small = { ...m, plate: { ...m.plate, width_mm: 450, height_mm: 600 } }; // its corner is at 75, 150
    const [s] = check(small).solids;
    expect([s.box, s.z, s.d]).toEqual([{ x: 325, y: 350, w: 40, h: 120 }, 105, 125]);
  });

  it("a wire duct stands out as far as its second number says", () => {
    const { model, id } = addDuct(empty({ parts: [door({ depth_mm: 145 })] }), "horizontal"), m = updateDuct(model, id, { x_mm: 0, y_mm: 250, length_mm: 550, width_mm: 40, label_h_mm: 60 });
    expect(between(m)).toEqual([25]);
    expect(check(updateDuct(m, id, { label_h_mm: 0 })).solids.map((s) => s.on)).toEqual(["front"]);
  });

  it("a set is as deep as its deepest part", () => {
    const { model, id } = addSet(empty({ parts: [door({ depth_mm: 150 })] }), "flat", 3, { cap_start_key: "cap" }), m = updateGroup(model, id, { x_mm: 200, y_mm: 200 });
    expect(between(m)).toEqual([20]);
  });

  it("the nearest two come first, also when that is only the closed door", () => {
    const m = put(empty({ parts: [door({ depth_mm: 20, x_mm: 120, y_mm: 120 })] }), "psu", 250, 200), c = check(m);
    expect([c.closest!.from, c.closest!.to!.name, c.closest!.mm, namesOf(c.closest!, c.hind)]).toEqual([null, '"PSU"', 105, ["the front door", '"PSU"']]);
    expect(check(facing(40)).closest).toMatchObject({ mm: 65, line: { y: 310, from: 40, to: 105 } }); // the middle of what both share: 250 to 370
  });
});

describe("the doors themselves, and the plate", () => {
  it("a part on the plate needs room behind the door", () => {
    const m = put(put(empty(), "psu", 0, 0, "PS1"), "psu", 100, 0, "PS2"), low = (plate: number) => says(m, { ...ONE, plate });
    expect(low(155)).toEqual([]);
    expect(low(140)).toEqual(['warning only 15 mm between the front door and "PS1", "PS2". Less than 30 mm is little room for wires']);
    expect(low(120)).toEqual(['error the front door and "PS1", "PS2" are in each other\'s way: 5 mm too deep']);
    expect(says(m, { ...TWO, plate: 190 })).toEqual(['warning only 15 mm between the inner door and "PS1", "PS2". Less than 30 mm is little room for wires']);
  });

  it("a part on a door needs room in front of the plate, and one on the front door in front of the second door", () => {
    const deep = (depth_mm: number, on: DoorPart["on"] = "front") => empty({ parts: [door({ depth_mm, on })] });
    expect(says(deep(210))).toEqual(['warning only 20 mm between "HMI01" on the front door and the plate. Less than 30 mm is little room for wires']);
    expect(says(deep(60), TWO)).toEqual(['error "HMI01" on the front door and the inner door are in each other\'s way: 10 mm too deep']);
    expect(says(deep(60, "door2"), TWO)).toEqual([]);
    expect(says(deep(160, "door2"), TWO)).toEqual(['warning only 20 mm between "HMI01" on the inner door and the plate. Less than 30 mm is little room for wires']);
    expect(says(empty({ parts: [door({ depth_mm: 210, x_mm: 590, width_mm: 20 })] }))).toEqual([]); // beside the plate
  });

  it("a part behind the front door doesn't meet the plate when there is a second door between them", () => {
    const m = put(empty({ parts: [door({ depth_mm: 20 })] }), "flat", 250, 200);
    expect(check(m, TWO).meetings.map((x) => namesOf(x, "door2"))).toEqual([['"HMI01" on the front door', '"FLAT"'], ['"HMI01" on the front door', "the inner door"], ["the inner door", '"FLAT"']]);
  });

  it("without the place of the plate nothing on it is checked: it is not green, and the list says so", () => {
    const of = (depth_mm: number, more: Partial<LayoutCabinet> = {}) => put(empty({ parts: [door({ depth_mm })], ...more }), "psu", 250, 200), NOWHERE = { ...ONE, plate: null };
    const c = check(of(240), NOWHERE);
    expect([c.meetings, c.unknown, c.closest, [...c.rooms]]).toEqual([[], [], null, [["HMI01", "unknown"]]]);
    expect(says(of(240), NOWHERE)).toEqual(['warning nobody has checked if there is enough room for "HMI01" on the front door. Type at "Depth" how far the plate is behind the front']);
    expect([...check(of(40, { fans: [{ side: "right", inch: 4, y_mm: 700 }] }), NOWHERE, AREAS).rooms]).toEqual([["HMI01", "unknown"], ["fan1", "unknown"]]);
    expect(says(put(empty(), "psu", 250, 200), NOWHERE)).toEqual([]); // nothing on the doors: nothing to ask for
  });

  it("… but deeper than the cabinet itself is wrong wherever the plate is", () => {
    const m = empty({ parts: [door({ depth_mm: 262 }), door({ id: "L", tag: "H1", depth_mm: 250 })] }), c = check(m, { ...ONE, plate: null });
    expect([...c.rooms]).toEqual([["HMI01", "hit"], ["L", "unknown"]]);
    expect(says(m, { ...ONE, plate: null })[0]).toBe('error "HMI01" on the front door and the back of the cabinet are in each other\'s way: 12 mm too deep');
  });

  it("a second door, and nobody knows where it is: what is on the front door isn't checked", () => {
    const m = put(empty({ parts: [door({ depth_mm: 40 }), door({ id: "D", tag: "H1", on: "front", depth_mm: 100 })] }), "psu", 250, 200), c = depthOf(m, LIB, ONE, null);
    expect([...c.rooms.entries()].filter(([id]) => id === "HMI01" || id === "D")).toEqual([["HMI01", "unknown"], ["D", "tight"]]);
    expect(depthIssues(c).at(-1)!.message).toMatch(/HMI01.*how far the inner door is behind the front$/);
    expect([...depthOf(m, LIB, TWO, null).rooms.values()]).not.toContain("unknown");
  });

  it("a part on a door that isn't there is no part", () => {
    const m = put(empty({ parts: [door({ depth_mm: 400 })] }), "psu", 250, 200);
    expect(check(empty({ parts: [door({ on: "door2" })] })).solids).toEqual([]);
    expect(check({ ...m, cabinet: undefined }).solids).toEqual([]);
  });
});

describe("the list names a thing once, however much it meets", () => {
  it("first what is in the way, then what is near", () => {
    let m = empty({ parts: [door({ depth_mm: 110 })] });
    for (const [i, key] of ["psu", "psu", "flat"].entries()) m = put(m, key, 200 + 45 * i, 200, `P${i + 1}`);
    expect(says(m)).toEqual(['error "HMI01" on the front door and "P1", "P2" are in each other\'s way: 5 mm too deep']);
    const more = Array.from({ length: 4 }, (_, i) => i).reduce((now, i) => put(now, "psu", 200 + 45 * i, 200, `P${i + 1}`), empty({ parts: [door({ depth_mm: 95, width_mm: 260 })] }));
    expect(says(more)).toEqual(['warning only 10 mm between "HMI01" on the front door and "P1", "P2", "P3" and 1 more. Less than 30 mm is little room for wires']);
  });

  it("the worst one comes first, and its number counts", () => {
    const m = put(put(empty({ parts: [door({ depth_mm: 110 })] }), "psu", 200, 200, "P1"), "big", 245, 200, "P2");
    expect(says(m)).toEqual(['error "HMI01" on the front door and "P2", "P1" are in each other\'s way: 10 mm too deep']);
  });

  it("leads to the thing on the door, or to the first part behind it", () => {
    const m = put(empty({ parts: [door({ depth_mm: 120 })] }), "psu", 250, 200), plate = m.elements[0].id;
    expect(depthIssues(check(m)).map((i) => [i.code, i.ref])).toEqual([["TOO_DEEP", "HMI01"]]);
    expect(depthIssues(check(m, { ...ONE, plate: 130 })).map((i) => [i.code, i.ref])).toEqual([["TOO_DEEP", "HMI01"], ["LITTLE_ROOM", "HMI01"], ["LITTLE_ROOM", plate]]);
  });

  it("numbers as people read them", () => expect([21.4, 29.5, 0.4, -12.6, -0.3, 0].map(inMm)).toEqual(["21 mm", "30 mm", "0.4 mm", "13 mm", "0.3 mm", "0 mm"]));
});

describe("how deep a part is", () => {
  const own = (lib_key: string) => doorDepth(door({ kind: "own", lib_key, depth_mm: undefined }), LIB);

  it("an HMI of the list, unless somebody typed another number", () => {
    const known = door({ brand: "Siemens", model: "KTP700 Basic", depth_mm: undefined });
    expect(doorDepth(known, LIB)).toEqual({ mm: 39, guess: false });
    expect(doorDepth({ ...known, depth_mm: 45 }, LIB)).toEqual({ mm: 45, guess: false });
  });

  it("else an estimate, and it is called so", () => {
    const of = (kind: DoorPart["kind"]) => doorDepth(door({ kind, depth_mm: undefined, brand: "Other" }), LIB);
    expect((["hmi", "lamp", "button", "selector", "meter"] as const).map(of)).toEqual([60, 60, 60, 60, 62].map((mm) => ({ mm, guess: true })));
    expect(of("plate")).toBeNull();
    expect(says(empty({ parts: [door({ kind: "meter", tag: "V1", depth_mm: undefined })] }), { ...ONE, plate: 82 }))
      .toEqual(['warning only 20 mm between "V1" on the front door and the plate. Less than 30 mm is little room for wires. A depth here is only an estimate']);
  });

  it("a part of the library has it there. Without one it isn't checked, but named", () => {
    expect([own("psu"), own("odd"), own("zero"), own("gone")]).toEqual([{ mm: 125, guess: false }, null, null, null]);
    const m = put(put(empty({ parts: [door({ kind: "own", lib_key: "odd" }), door({ id: "i", tag: "X1", kind: "own", on: "inner", lib_key: "zero" })] }), "odd", 250, 200), "psu", 0, 0);
    const c = check(m);
    expect([c.solids.map((s) => s.name), c.unknown]).toEqual([['"PSU"'], ["odd", "zero"]]);
    expect(check(empty({ parts: [door({ kind: "own", lib_key: "odd" })] })).unknown).toEqual(["odd"]); // only on a door
  });

  it("a part of the library on a door is one box: on the door, not on the plate, too", () => {
    for (const on of ["front", "door2"] as const) expect(check(empty({ parts: [door({ kind: "own", lib_key: "flat", on })] }), TWO).solids.map((s) => [s.on, s.d])).toEqual([[on, 40]]);
  });

  it("a custom part without a depth, too", () => {
    const custom = newCustomPart("c1"), { model } = addElement(empty(), "c1", { c1: custom }, 0, 0);
    expect(depthOf(model, { c1: custom }, ONE, null).unknown).toEqual(["c1"]);
    expect(depthOf(model, { c1: { ...custom, depth_mm: 50 } }, ONE, null).solids.map((s) => s.d)).toEqual([50]);
  });

  it("a part beside the panel stands as deep as those on it", () => {
    const beside = empty({ parts: [door({ id: "i", tag: "X1", kind: "own", on: "inner", lib_key: "psu", x_mm: 100, y_mm: 100 })] }), c = check(beside);
    expect(check(beside, TWO).solids).toHaveLength(1);
    expect(c.solids).toMatchObject([{ id: "i", on: "plate", z: 105, d: 125, box: { x: 80, y: 40, w: 40, h: 120 } }]);
  });
});

describe("fans and filters reach in from the side", () => {
  const fan = { side: "right", inch: 4, y_mm: 300 } as const; // 120 × 120 × 38, in the middle of the side: 75 to 195 behind the front, x 562 to 600
  const duct = (x_mm: number, high: number, cabinet: Omit<LayoutCabinet, "drawing">) => {
    const { model, id } = addDuct(empty(cabinet), "vertical");
    return updateDuct(model, id, { x_mm, y_mm: 0, length_mm: 800, width_mm: 40, label_h_mm: high, rot_deg: 90 });
  };

  it("where they are", () => {
    const { solids } = check(empty({ fans: [fan, { ...fan, side: "left", inch: 6 }], filters: [{ side: "left", inch: 4, y_mm: 700, depth_mm: 20 }] }), ONE, AREAS);
    expect(solids.map((s) => [s.id, s.on, s.box, s.z, s.d, s.guess])).toEqual([
      ["fan1", "right", { x: 562, y: 240, w: 38, h: 120 }, 75, 120, true], ["fan2", "left", { x: 0, y: 214, w: 51, h: 172 }, 49, 172, true], ["filter1", "left", { x: 0, y: 638, w: 20, h: 124 }, 73, 124, false],
    ]);
    expect(check(empty({ fans: [fan] }), ONE, null).solids).toEqual([]); // the drawing is still on its way
  });

  it("in the way of a duct at the edge of the plate: a mistake. Only near it: nothing, there is never much room", () => {
    // the duct ends at 575, so 13 mm are missing. It stands 60 mm out: from 170 on
    expect(says(duct(510, 60, { fans: [fan] }), ONE, AREAS)).toEqual(["error Fan 1 and wire duct at X 510, Y 0 are in each other's way: 13 mm too deep. A depth here is only an estimate"]);
    expect(says(duct(497, 60, { fans: [fan] }), ONE, AREAS)).toEqual([]);
    expect(says(duct(510, 34, { fans: [fan] }), ONE, AREAS)).toEqual([]); // from 196 on: behind the fan
    expect(says(duct(510, 60, { fans: [{ ...fan, depth_mm: 25 }] }), ONE, AREAS)).toEqual([]);
    expect([909, 911].map((y_mm) => says(duct(510, 60, { fans: [{ ...fan, y_mm }] }), ONE, AREAS).length)).toEqual([1, 0]); // the duct ends at 850
  });

  it("and in the way of a part on a door", () => {
    const parts = [door({ x_mm: 520, y_mm: 300, depth_mm: 100 })]; // to x 620, 100 deep
    expect(says(empty({ parts, fans: [fan] }), ONE, AREAS)).toEqual(['error Fan 1 and "HMI01" on the front door are in each other\'s way: 25 mm too deep. A depth here is only an estimate']);
    const button = [door({ kind: "button", tag: "PB1", x_mm: 590, y_mm: 300, width_mm: 30, height_mm: 30, depth_mm: undefined })], of = (fans: NonNullable<LayoutCabinet["fans"]>) => says(empty({ parts: button, fans }), { ...ONE, front: 50 }, AREAS);
    expect(of([{ ...fan, depth_mm: 30 }])[0]).toMatch(/A depth here is only an estimate$/); // that of the button
  });

  it("isn't the nearest thing as long as it only is near", () => {
    const c = check(duct(497, 60, { fans: [fan] }), ONE, AREAS);
    expect([c.meetings.length, c.closest!.mm, roomOf(c.closest!)]).toEqual([1, 170, "free"]); // only the closed door and the duct
  });

  it("how deep they are: typed, else the usual ones", () => {
    expect([coverDepth({ kind: "fan", inch: 4 }), coverDepth({ kind: "fan", inch: 6, depth_mm: 60 }), coverDepth({ kind: "filter", inch: 6 })]).toEqual([{ mm: 38, guess: true }, { mm: 60, guess: false }, { mm: 25, guess: true }]);
  });
});
