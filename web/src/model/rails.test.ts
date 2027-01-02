import { describe, expect, it } from "vitest";
import { deleteEntity, moveEntity } from "./edit";
import { newModel } from "./factory";
import { selectRow, marqueeSelect } from "./marquee";
import { addRail, addRails, dragRailEnds, fitRail, railIssues, railLines, railsGoAlong, railsKeepEnds, railsWithParts, rowsWithoutRail, sitsOnRail, snapToRail, tagsBeside } from "./rails";
import { centerRowDevices, packRow, setRowHeight } from "./rows";
import { groupLayout } from "./sets";
import { resizePlate, resizePlateWithDucts } from "./plate";
import type { Duct, Element, Group, LayoutModel, Library, Rail } from "./types";
import { unreadable, validate } from "./validate";

const LIB: Library = {
  relay: { lib_key: "relay", source: "rect", name: "Relay", band: 3, width_mm: 20, height_mm: 80 },
  plc: { lib_key: "plc", source: "rect", name: "PLC", band: 2, width_mm: 70, height_mm: 100, rail_offset_mm: 40 },
  term: { lib_key: "term", source: "rect", name: "Terminal", band: 4, width_mm: 5, height_mm: 50 },
  cover: { lib_key: "cover", source: "rect", name: "Cover", band: 4, width_mm: 2, height_mm: 44, rail_offset_mm: 20 },
  ground: { lib_key: "ground", source: "rect", name: "Ground bar", band: 5, width_mm: 100, height_mm: 20 },
  low: { lib_key: "low", source: "rect", name: "Low", band: 3, width_mm: 20, height_mm: 20 },
};
const duct = (id: string, x_mm: number, y_mm: number, length_mm: number, rot_deg = 0): Duct => ({ id, x_mm, y_mm, length_mm, width_mm: rot_deg ? 60 : 40, label_h_mm: 60, rot_deg });
const at = (id: string, lib_key: string, x_mm: number, y_mm: number, rot_deg = 0): Element => ({ id, lib_key, tag: id, x_mm, y_mm, rot_deg, gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false });
const set = (more: Partial<Group> = {}): Group => ({ id: "g", kind: "set", lib_key: "term", count: 10, internal_gap_mm: 0.1, tag_start: "1", tag_step: 1, x_mm: 100, y_mm: 400, rot_deg: 0, exploded: false, label_id: null, ...more });
/** 600 × 800 with two rows: 40..240 (middle 140) and 280..480 (middle 380), and the space below 520 without a duct under it. */
const plate = (elements: Element[] = [], more: Partial<LayoutModel> = {}): LayoutModel => ({
  ...newModel("T"), plate: { width_mm: 600, height_mm: 800, origin: "top_left" }, elements,
  ducts: [duct("L", 0, 0, 800, 90), duct("R", 540, 0, 800, 90), duct("a", 60, 0, 480), duct("b", 60, 240, 480), duct("c", 60, 480, 480)], ...more,
});
const rail = (x_mm: number, y_mm: number, length_mm: number, rot_deg = 0, id = "r"): Rail => ({ id, x_mm, y_mm, length_mm, rot_deg });
const shape = (m: LayoutModel) => (m.rails ?? []).map((r) => [r.x_mm, r.y_mm, r.length_mm, r.rot_deg].join(" "));
const TWO = [at("K1", "relay", 70, 100), at("K2", "relay", 90.1, 100), at("P", "plc", 200, 340)];

describe("where a rail goes", () => {
  it("under every row that has none, 3 mm from the ducts, and the rail line of the parts is its middle", () => {
    const m = plate(TWO), all = addRails(m, LIB);
    expect(rowsWithoutRail(m, LIB)).toBe(2);
    expect(shape(all)).toEqual(["63 122.5 474 0", "63 362.5 474 0"]); // relay: 100 + 40, PLC: 340 + 40
    expect([rowsWithoutRail(all, LIB), addRails(all, LIB) === all]).toEqual([0, true]);
  });

  it("also below the last duct, and up to the edge of a plate without side ducts", () => {
    expect(shape(addRails(plate([at("K1", "relay", 70, 600)]), LIB))).toEqual(["63 622.5 474 0"]);
    expect(shape(addRails(plate([at("K1", "relay", 70, 600)], { ducts: [] }), LIB))).toEqual(["10 622.5 580 0"]);
  });

  it("stops before a ground bar at the end of the row, is two rails with one in the middle, and a ground bar alone needs none", () => {
    const bar = (x: number) => at("PE", "ground", x, 630);
    expect(shape(addRails(plate([at("K1", "relay", 70, 600), bar(400)]), LIB))).toEqual(["63 622.5 327 0"]); // 10 mm before 400
    expect(shape(addRails(plate([at("K1", "relay", 300, 600), bar(70)]), LIB))).toEqual(["180 622.5 357 0"]);
    expect(shape(addRails(plate([at("K1", "relay", 70, 600), bar(200), at("K2", "relay", 400, 600)]), LIB))).toEqual(["63 622.5 127 0", "310 622.5 227 0"]);
    expect(rowsWithoutRail(plate([bar(70)]), LIB)).toBe(0);
  });

  it("parts a little off the line are in the same row; it goes where most of them are", () => {
    expect(shape(addRails(plate([at("K0", "relay", 70, 95), ...TWO.slice(0, 2).map((e) => ({ ...e, x_mm: e.x_mm + 50 }))]), LIB))).toEqual(["63 122.5 474 0"]);
  });

  it("an upright one: between the row ducts, for two parts or a set that stand upright, not for one turned part", () => {
    const one = [at("K1", "relay", 300, 290, 90)], both = [...one, at("K2", "relay", 300, 310.1, 90)];
    expect(rowsWithoutRail(plate(one), LIB)).toBe(0);
    expect(shape(addRails(plate(both), LIB))).toEqual(["322.5 283 194 90"]); // footprint 80 wide, line 340
    expect(shape(addRails(plate([], { groups: [set({ rot_deg: 90, x_mm: 200, y_mm: 300 })] }), LIB))).toEqual(["207.5 283 194 90"]);
  });

  it("the buttons: in the row of the selected part, else the next row without one, else an empty row, else in the middle", () => {
    const m = plate(TWO), first = addRail(m, LIB, false, "P");
    expect(shape(first.model)).toEqual(["63 362.5 474 0"]);
    expect(first.model.rails![0].id).toBe(first.id);
    expect(shape(addRail(first.model, LIB, false).model).at(-1)).toBe("63 122.5 474 0");
    expect(shape(addRail(plate(), LIB, false).model)).toEqual(["63 122.5 474 0"]);
    expect(shape(addRail(addRail(addRail(plate(), LIB, false).model, LIB, false).model, LIB, false).model).slice(1)).toEqual(["63 362.5 474 0", "63 452.5 474 0"]);
    expect(shape(addRail(plate(), LIB, true).model)).toEqual(["282.5 283 194 90"]);
  });
});

describe("rails come and go with their parts", () => {
  const empty = plate(), one = plate([TWO[0]]), came = railsGoAlong(empty, one, LIB, ["K1"]);

  it("the first part of a row brings it, the next ones don't", () => {
    expect(shape(came)).toEqual(["63 122.5 474 0"]);
    const two = { ...came, elements: TWO.slice(0, 2) };
    expect(railsGoAlong(came, two, LIB, ["K2"])).toBe(two);
  });

  it("an old layout stays as it is: its rows have parts already", () => {
    const old = plate([TWO[0]]), more = plate(TWO.slice(0, 2));
    expect(railsGoAlong(old, more, LIB, ["K2"])).toBe(more);
    const other = plate([TWO[0], TWO[2]]);
    expect(shape(railsGoAlong(old, other, LIB, ["P"])), "only an empty row gets one").toEqual(["63 362.5 474 0"]);
  });

  it("dragged into an empty row, the only part takes it along; with others there it stays", () => {
    const moved = railsGoAlong(came, moveEntity(came, "element", "K1", 70, 340), LIB, ["K1"]);
    expect(shape(moved)).toEqual(["63 362.5 474 0"]);
    const two = { ...came, elements: TWO.slice(0, 2) }, left = railsGoAlong(two, moveEntity(two, "element", "K1", 70, 340), LIB, ["K1"]);
    expect(shape(left)).toEqual(["63 122.5 474 0", "63 362.5 474 0"]);
    expect(shape(railsGoAlong(came, moveEntity(came, "element", "K1", 300, 100), LIB, ["K1"])), "in its own row").toEqual(shape(came));
  });

  it("deleted, the last part takes it away, and one that somebody made for later stays", () => {
    const gone = railsGoAlong(came, deleteEntity(came, "element", "K1"), LIB, ["K1"]);
    expect("rails" in gone).toBe(false);
    const planned = { ...came, rails: [...came.rails!, rail(63, 362.5, 474)] };
    expect(shape(railsGoAlong(planned, deleteEntity(planned, "element", "K1"), LIB, ["K1"]))).toEqual(["63 362.5 474 0"]);
  });
});

describe("rails move with their row and keep their ends at the ducts", () => {
  const m = addRails(plate(TWO), LIB);

  it("another height of a row: what is below goes along", () => expect(shape(setRowHeight(m, 0, 250))).toEqual(["63 122.5 474 0", "63 412.5 474 0"]));
  it("Centre and Pack put the rail on the same line as the parts", () => {
    const low = { ...m, elements: m.elements.map((e) => ({ ...e, y_mm: e.y_mm + 7 })), rails: m.rails!.map((r) => ({ ...r, y_mm: r.y_mm + 7 })) };
    for (const next of [centerRowDevices(low, LIB, 0), packRow(low, LIB, 0).model]) expect([shape(next)[0], next.elements[0].y_mm]).toEqual(["63 122.5 474 0", 100]);
  });
  it("Select row takes it, a sweep only when all of it is inside", () => {
    expect(selectRow(m, LIB, { id: "K1", kind: "element" }).map((s) => s.kind)).toEqual(["element", "element", "rail"]);
    expect(marqueeSelect(m, LIB, 61, 90, 539, 190).map((s) => s.kind)).toEqual(["element", "element", "rail"]);
    expect(marqueeSelect(m, LIB, 120, 190, 61, 90).map((s) => s.kind), "touching").toEqual(["element", "element"]);
  });

  it("a wider plate, and a duct that moves", () => {
    const wide = resizePlateWithDucts(m, { width_mm: 700 })!;
    expect(shape(railsKeepEnds(m, wide, LIB))).toEqual(["63 122.5 574 0", "63 362.5 574 0"]);
    const moved = { ...m, ducts: m.ducts.map((d) => (d.id === "R" ? { ...d, x_mm: 520 } : d)) };
    expect(shape(railsKeepEnds(m, moved, LIB))).toEqual(["63 122.5 454 0", "63 362.5 454 0"]);
    expect(railsKeepEnds(m, { ...m, elements: [] }, LIB).rails, "nothing about ducts").toBe(m.rails);
  });
  it("an end that somebody put somewhere else stays there", () => {
    const short = { ...m, rails: [rail(63, 122.5, 300), rail(200, 362.5, 337, 0, "s")] }, moved = { ...short, ducts: short.ducts.map((d) => (d.id === "R" ? { ...d, x_mm: 520 } : d)) };
    expect(shape(railsKeepEnds(short, moved, LIB))).toEqual(["63 122.5 300 0", "200 362.5 317 0"]);
  });
  it("without ducts it follows the edge of the plate", () => {
    const bare = addRails(plate([TWO[0]], { ducts: [] }), LIB);
    expect(shape(railsKeepEnds(bare, resizePlate(bare, { width_mm: 500 }), LIB))).toEqual(["10 122.5 480 0"]);
  });
});

describe("its ends", () => {
  const m = addRails(plate([TWO[0], at("RCP", "plc", 400, 100)]), LIB), id = m.rails![0].id;

  it("dragged near to a part or a duct they stop where there is air, without Align where the mouse is", () => {
    expect(shape(dragRailEnds(m, LIB, id, { from: 63, to: 386 }, true))).toEqual(["63 122.5 327 0"]);
    expect(shape(dragRailEnds(m, LIB, id, { from: 63, to: 386 }, false))).toEqual(["63 122.5 323 0"]);
    expect(shape(dragRailEnds(m, LIB, id, { from: 66, to: 537 }, true)), "the other end stays").toEqual(["63 122.5 474 0"]);
    expect(shape(dragRailEnds(m, LIB, id, { from: 63, to: 20 }, true)), "never shorter than 10 mm").toEqual(["63 122.5 10 0"]);
  });

  it("Fit goes from duct to duct again, and does nothing where nothing is to do", () => {
    const short = dragRailEnds(m, LIB, id, { from: 63, to: 386 }, false);
    expect(shape(fitRail(short, LIB, id))).toEqual(["63 122.5 474 0"]);
    expect(fitRail(m, LIB, id)).toBe(m);
  });
});

describe("parts that don't sit on a rail", () => {
  const OFF: Library = { ...LIB, rcp: { lib_key: "rcp", source: "rect", name: "Receptacle", width_mm: 70, height_mm: 120, off_rail: true }, bar: { ...LIB.ground, lib_key: "bar", off_rail: false } };
  const K = [at("K1", "relay", 70, 100), at("K2", "relay", 90.1, 100)], rcp = (x: number, y = 80) => at("RCP", "rcp", x, y);
  const m = addRails(plate([...K, rcp(460)]), OFF);

  it("the rail stops 10 mm before it; what somebody said counts more than the category", () => {
    expect(shape(m)).toEqual(["63 122.5 387 0"]);
    expect([sitsOnRail(OFF.rcp), sitsOnRail(OFF.ground), sitsOnRail(OFF.bar), sitsOnRail(OFF.relay)]).toEqual([false, false, true, true]);
    expect(rowsWithoutRail(plate([rcp(460)]), OFF)).toBe(0);
  });

  it("is it moved, added or deleted, the end goes along", () => {
    const then = (next: LayoutModel) => shape(railsKeepEnds(m, next, OFF));
    expect(then(moveEntity(m, "element", "RCP", 400, 80))).toEqual(["63 122.5 327 0"]);
    expect(then(moveEntity(m, "element", "RCP", 400, 600)), "in another row").toEqual(["63 122.5 474 0"]);
    expect(then(deleteEntity(m, "element", "RCP"))).toEqual(["63 122.5 474 0"]);
    const full = addRails(plate(K), OFF);
    expect(shape(railsKeepEnds(full, { ...full, elements: [...K, rcp(460)] }, OFF))).toEqual(["63 122.5 387 0"]);
    const mine = { ...full, rails: [rail(63, 122.5, 300)] };
    expect(shape(railsKeepEnds(mine, { ...mine, elements: [...K, rcp(460)] }, OFF)), "an end that somebody chose").toEqual(["63 122.5 300 0"]);
  });

  it("in the middle: the rail stays, the list says it, and Fit makes two of it", () => {
    const far = at("K3", "relay", 400, 100), one = addRails(plate([...K, far]), OFF), both = { ...one, elements: [...one.elements, rcp(200)] }, next = railsKeepEnds(one, both, OFF);
    expect(shape(next)).toEqual(["63 122.5 474 0"]);
    expect(railIssues(next, OFF).map((i) => [i.code, i.message])).toEqual([["RAIL_UNDER_PART", 'a DIN rail goes under "RCP", which doesn\'t sit on one. Select the rail and press "Fit"']]);
    const two = fitRail(next, OFF, next.rails![0].id);
    expect([shape(two), railIssues(two, OFF)]).toEqual([["63 122.5 127 0", "280 122.5 257 0"], []]);
    expect(shape(railsKeepEnds(two, deleteEntity(two, "element", "RCP"), OFF)), "without it both stay as they are").toEqual(shape(two));
  });

  it("the first part behind it brings a rail of its own, but not in an old row that has none", () => {
    const more = { ...m, elements: [...K, { ...rcp(200) }, at("K3", "relay", 400, 100)], rails: [rail(63, 122.5, 127)] };
    expect(shape(railsGoAlong({ ...more, elements: more.elements.slice(0, 3) }, more, OFF, ["K3"]))).toEqual(["63 122.5 127 0", "280 122.5 257 0"]);
    const old = { ...more, rails: undefined };
    expect(railsGoAlong({ ...old, elements: old.elements.slice(0, 3) }, old, OFF, ["K3"])).toBe(old);
  });

  it("ticked later: the rail is shorter at once, and one whose only part it was is gone; unticked it is as before", () => {
    const before = { ...OFF, rcp: { ...OFF.rcp, off_rail: undefined } }, full = addRails(plate([...K, rcp(460), at("RCP2", "rcp", 70, 320)]), before);
    expect(shape(full)).toEqual(["63 122.5 474 0", "63 362.5 474 0"]);
    const ticked = railsWithParts(full, before, OFF);
    expect(shape(ticked)).toEqual(["63 122.5 387 0"]);
    expect(shape(railsWithParts(ticked, OFF, before))).toEqual(["63 122.5 474 0"]);
    const none = plate(K);
    expect(railsWithParts(none, before, OFF)).toBe(none);
  });
});

describe("a part that is dragged near to a rail", () => {
  it("stands on its middle", () => {
    const m = addRails(plate([TWO[0], { ...TWO[1], y_mm: 112 }]), LIB);
    expect(snapToRail({ ...m, rails: [m.rails![0]] }, LIB, "K2")).toEqual({ x: 90.1, y: 100, upright: false, at: 140 });
    expect(snapToRail(plate(TWO), LIB, "K1")).toBeNull();
  });
  it("on an upright one it closes up to the part above", () => {
    const m = plate([at("K1", "relay", 300, 300, 90), at("K2", "relay", 308, 324, 90)], { rails: [rail(322.5, 283, 194, 90)] });
    expect(snapToRail(m, LIB, "K2")).toEqual({ x: 300, y: 320.1, upright: true, at: 340 });
    expect(snapToRail({ ...m, elements: [{ ...m.elements[0], y_mm: 287 }] }, LIB, "K1")).toMatchObject({ x: 300, y: 283 });
  });
});

describe("a row and an upright rail in it", () => {
  const stack = [0, 1, 2].map((i) => at(`K${i}`, "relay", 300, 290 + i * 20.1, 90)), m = addRails(plate([...stack, at("P", "plc", 70, 340)]), LIB);
  it("Pack, Centre and the check for a full row leave it alone", () => {
    expect(shape(m), "the flat one stops before it").toEqual(["322.5 283 194 90", "63 362.5 249.5 0"]);
    for (const next of [packRow(m, LIB, 1).model, centerRowDevices(m, LIB, 1)]) expect(next.elements.slice(0, 3)).toEqual(m.elements.slice(0, 3));
    expect(validate(m, LIB).filter((i) => i.code === "ROW_OVERFLOW")).toEqual([]);
  });
});

describe("a set that stands upright", () => {
  it("one below the other on one line, its caps too, whichever way it is turned", () => {
    for (const rot_deg of [90, 270]) {
      const run = groupLayout(set({ count: 3, rot_deg, cap_start_key: "cover", cap_end_key: "cover" }), LIB)!;
      expect(run.pieces.map((p) => [p.kind, p.index, p.x_mm, p.y_mm, p.w, p.h])).toEqual([
        ["cap_start", undefined, rot_deg === 90 ? 101 : 105, 400, 44, 2], ["member", 0, 100, 402.1, 50, 5], ["member", 1, 100, 407.2, 50, 5], ["member", 2, 100, 412.3, 50, 5], ["cap_end", undefined, rot_deg === 90 ? 101 : 105, 417.4, 44, 2],
      ]);
      expect([run.railX, run.bbox, run.totalW]).toEqual([125, { x: 100, y: 400, w: 50, h: 19.4 }, 50]);
    }
  });
  it("its tags stand beside it, like those of the parts on an upright rail", () => {
    const m = plate([at("K1", "relay", 300, 300, 90), at("K2", "relay", 400, 300, 90)], { groups: [set({ rot_deg: 90 })], rails: [rail(322.5, 283, 194, 90)] });
    expect([...tagsBeside(m, LIB)]).toEqual(["g", "K1"]);
  });
});

describe("what people see of a rail", () => {
  const pathOf = (m: LayoutModel) => railLines(m, LIB).map((l) => l.path).join(" ");
  it("four long lines, two ends, and a slot every 30 mm", () => {
    const path = pathOf(plate([], { rails: [rail(100, 200, 90)] }));
    expect(path.match(/M[^M]+/g)!.map((p) => p.trim())).toEqual([
      "M100 200 L190 200", "M100 205 L190 205", "M100 230 L190 230", "M100 235 L190 235", "M100 200 L100 235", "M190 200 L190 235",
      ...[115, 145, 175].map((c) => `M${c - 2.5} 215 L${c + 2.5} 215 A2.5 2.5 0 0 1 ${c + 2.5} 220 L${c - 2.5} 220 A2.5 2.5 0 0 1 ${c - 2.5} 215 Z`),
    ]);
    expect(pathOf(plate([], { rails: [rail(200, 100, 90, 90)] })).match(/M[^M]+/g)!.slice(0, 2).map((p) => p.trim())).toEqual(["M200 100 L200 190", "M205 100 L205 190"]);
  });
  it("nothing of it where a part stands, not even between two parts that touch, and what a low part leaves free", () => {
    const m = plate([at("K1", "relay", 100, 177.5), at("K2", "relay", 120.1, 177.5)], { rails: [rail(90, 200, 100)] });
    expect(pathOf(m)).toContain("M90 200 L100 200 M140.1 200 L190 200");
    expect(pathOf(m), "no line begins there").not.toMatch(/M1[0-3]\d/);
    const low = pathOf(plate([at("K1", "low", 100, 207.5)], { rails: [rail(90, 200, 60)] }));
    expect(low).toContain("M90 200 L150 200 M90 205 L150 205 M90 230 L150 230");
  });
  it("one that is hidden has no lines, and one without a length is a mistake", () => {
    expect(railLines(plate([at("P", "plc", 100, 180)], { rails: [rail(110, 200, 40)] }), LIB)).toEqual([]);
    const bad = plate([], { rails: [rail(100, 200, 0)] });
    expect([railLines(bad, LIB), validate(bad, LIB).map((i) => [i.code, i.level])]).toEqual([[], [["BAD_RAIL_SIZE", "error"]]]);
  });
  it("a damaged file can't stop the app", () => {
    expect(pathOf(plate([], { rails: [rail(0, 0, 1e12)] })).length).toBeLessThan(200_000);
    expect(unreadable({ ...plate(), rails: [{ id: "r", x_mm: 1 }] })).toMatch(/damaged/);
    expect(unreadable({ ...plate(), rails: [rail(1, 1, 5)] })).toBeNull();
  });
});

describe("what is wrong with a rail", () => {
  const says = (m: LayoutModel) => railIssues(m, LIB).map((i) => i.message);
  it("too short for a part, under a duct, on another one", () => {
    const m = plate(TWO.slice(0, 2));
    expect(says(addRails(m, LIB))).toEqual([]);
    expect(says({ ...m, rails: [rail(63, 122.5, 37)] })).toEqual(['"K2" stands only partly on its DIN rail']);
    expect(says({ ...m, rails: [rail(63, 122.5, 500)] })).toEqual(["DIN rail at X 63, Y 122.5 and the wire duct at X 540, Y 0 are in each other's way"]);
    expect(says({ ...m, rails: [rail(63, 122.5, 300), rail(300, 130, 200, 0, "s")] })).toEqual(["DIN rail at X 63, Y 122.5 lies on another rail"]);
  });
});
