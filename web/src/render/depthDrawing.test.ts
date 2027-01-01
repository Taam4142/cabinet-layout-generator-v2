import { describe, expect, it } from "vitest";
import { exampleCabinet } from "../model/cabinet.example";
import { depthOf } from "../model/depth";
import { addDuct, addElement, updateDuct, updateElement } from "../model/edit";
import { newModel } from "../model/factory";
import type { InCabinet } from "../model/cabinetPanel";
import type { DoorPart, LayoutCabinet, LayoutModel, Library } from "../model/types";
import { depthPicture, nearOnPlate } from "./depthDrawing";

/** The invented cabinet, 250 deep. The front of its plate, 550 × 800 at 25, 50, is 230 behind the door. */
const INSIDE = { front: 0, door2: null, plate: 230 }, AREAS = { left: { x: 0, y: 0, w: 230, h: 901 }, right: { x: 20, y: 0, w: 230, h: 901 } };
const LIB: Library = { psu: { lib_key: "psu", source: "rect", name: "PSU", width_mm: 40, height_mm: 120, depth_mm: 125 }, low: { lib_key: "low", source: "rect", name: "Low", width_mm: 40, height_mm: 120, depth_mm: 115 } };
/** Without a second door. */
const plain = () => { const c = exampleCabinet(), { door2: _, ...views } = c.geometry.views; return { ...c, geometry: { ...c.geometry, views } }; };
const door = (id: string, x_mm: number, depth_mm?: number, y_mm = 300): DoorPart => ({ id, kind: "button", on: "front", x_mm, y_mm, width_mm: 30, height_mm: 30, tag: id, text: "", ...(depth_mm && { depth_mm }) });
const layout = (cabinet: Omit<LayoutCabinet, "drawing"> = {}, at: [number, number][] = []): InCabinet => {
  const m = newModel("T", "tall_floor", exampleCabinet());
  return at.reduce<LayoutModel>((now, [x, y], i) => { const { model, id } = addElement(now, "psu", LIB, x, y); return updateElement(model, id, { x_mm: x, y_mm: y, tag: `PS${i + 1}` }); },
    { ...m, plate: { ...m.plate, width_mm: 550, height_mm: 800 }, ducts: [], cabinet: { drawing: plain(), ...cabinet } }) as InCabinet;
};
const check = (m: LayoutModel) => depthOf(m, LIB, INSIDE, AREAS);
const side = (m: InCabinet, of: "left" | "right" = "right") => depthPicture(check(m), INSIDE, m, of);
const place = (b: { x: number; y: number; w: number; h: number; room: string }) => [b.room, b.x, b.y, b.w, b.h];

describe("the boxes in the side views", () => {
  it("seen from the right the front is at the left, seen from the left at the right", () => {
    const m = layout({ parts: [door("PB1", 295, 40)] }, [[250, 200]]);
    expect(side(m).boxes.map(place)).toEqual([["free", 105, 250, 125, 120], ["free", 0, 285, 40, 30]]);
    expect(side(m, "left").boxes.map(place)).toEqual([["free", 20, 250, 125, 120], ["free", 210, 285, 40, 30]]);
    expect([side(m).plate, side(m, "left").plate]).toEqual([{ x: 230, y: 50, w: 2, h: 800 }, { x: 18, y: 50, w: 2, h: 800 }]);
  });

  it("how much air there is: always between the nearest two, and at everything that is too near", () => {
    const one = layout({ parts: [door("PB1", 295, 40)] }, [[250, 200]]);
    expect([side(one).lines, side(one, "left").lines[0]]).toEqual([[{ y: 300, x1: 40, x2: 105, text: "65 mm", room: "free" }], { y: 300, x1: 145, x2: 210, text: "65 mm", room: "free" }]);
    const three = layout({ parts: [door("PB1", 295, 90), door("PB2", 340, 85, 340), door("PB3", 100, 20)] }, [[250, 200], [295, 200]]);
    expect(side(three).lines.map((l) => [l.text, l.room])).toEqual([["15 mm", "tight"], ["20 mm", "tight"]]);
  });

  it("nothing on the doors: the closed door is the nearest", () => {
    expect(side(layout({}, [[250, 200]])).lines).toEqual([{ y: 310, x1: 0, x2: 105, text: "105 mm", room: "free" }]);
  });

  it("of several behind one thing the nearest counts, or the nearest that isn't in its way", () => {
    const of = (depth: number) => {
      const m = layout({ parts: [{ ...door("HMI1", 320, depth), width_mm: 200 }] }, [[300, 200]]), { model, id } = addElement(m, "low", LIB, 250, 200), low = updateElement(model, id, { x_mm: 250, y_mm: 200 });
      return side({ ...low, elements: [...low.elements].reverse() } as InCabinet).lines.map((l) => l.text); // the low one is the first in the list
    };
    expect([of(80), of(110)]).toEqual([["25 mm"], ["5 mm"]]);
  });

  it("parts in a row are one box and one line, and the box says what it is", () => {
    const row = layout({ parts: [1, 2, 3].map((i) => door(`PB${i}`, 245 + 50 * i, 80)) }, [0, 1, 2, 3, 4].map((i) => [250 + 30 * i, 200]));
    const { boxes, lines } = side(row);
    expect(boxes.map((b) => [b.room, b.says])).toEqual([["tight", '"PS1", "PS2", "PS3", "PS4" and 1 more: 125 mm deep'], ["tight", '"PB1" on the front door, "PB2" on the front door, "PB3" on the front door: 80 mm deep']]);
    expect(lines).toHaveLength(1);
  });

  it("first the green ones, then yellow, then red: nothing hides what is wrong. An estimate is dashed", () => {
    const m = layout({ parts: [door("PB1", 295, 110), door("PB2", 105, 90, 700), door("PB3", 500)] }, [[250, 200], [80, 600]]);
    expect(side(m).boxes.map((b) => [b.room, b.guess])).toEqual([["free", true], ["tight", false], ["tight", false], ["hit", false], ["hit", false]]);
    expect(side(m).boxes[0].says).toBe('"PB3" on the front door: 60 mm deep (an estimate)');
    expect(side(m).lines.map((l) => l.text)).toEqual(["15 mm"]); // nothing between two that overlap
    expect(side(layout({ parts: [door("PB1", 295, 110)] }, [[250, 200]])).lines).toEqual([]); // and then no green one either
  });

  it("without the place of the plate: only what is on the doors", () => {
    const m = layout({ parts: [door("PB1", 295, 40)] }, [[250, 200]]), inside = { ...INSIDE, plate: null }, picture = depthPicture(depthOf(m, LIB, inside, AREAS), inside, m, "right");
    expect([picture.boxes.map(place), picture.lines, picture.plate]).toEqual([[["unknown", 0, 285, 40, 30]], [], null]);
  });
});

describe("a wire duct is long: only the piece in the way is coloured", () => {
  const duct = (m: InCabinet, d: { x_mm: number; y_mm: number; length_mm: number; rot_deg: number; label_h_mm?: number }) => { const { model, id } = addDuct(m, "horizontal"); return updateDuct(model, id, { width_mm: 40, label_h_mm: 60, ...d }) as InCabinet; };

  it("an upright one beside a fan", () => {
    const m = duct(layout({ fans: [{ side: "right", inch: 4, y_mm: 300 }] }), { x_mm: 510, y_mm: 0, length_mm: 800, rot_deg: 90 });
    expect(side(m).boxes.map(place)).toEqual([["free", 170, 50, 60, 800], ["hit", 75, 240, 120, 120], ["hit", 170, 240, 60, 120]]);
    expect(side(m).boxes[1].says).toBe("Fan 1: 38 mm deep (an estimate)"); // how far it reaches in, not how wide it is
    expect(side(m, "left").boxes.map(place)).toEqual([["free", 20, 50, 60, 800], ["hit", 20, 240, 60, 120]]); // the fan is on the other wall
    expect(nearOnPlate(check(m)).map(place)).toEqual([["hit", 535, 240, 40, 120]]);
    const top = duct(layout({ fans: [{ side: "right", inch: 4, y_mm: 60 }] }), { x_mm: 510, y_mm: 0, length_mm: 800, rot_deg: 90 });
    expect(nearOnPlate(check(top)).map(place)).toEqual([["hit", 535, 50, 40, 70]]); // the duct begins below the top of the fan
  });

  it("a flat one behind a part on the door", () => {
    const m = duct(layout({ parts: [door("PB1", 300, 150)] }), { x_mm: 0, y_mm: 235, length_mm: 550, rot_deg: 0 });
    expect(nearOnPlate(check(m)).map(place)).toEqual([["tight", 285, 285, 30, 40]]);
  });

  it("where there is enough room it stays as it is", () => {
    const m = duct(layout({ parts: [door("PB1", 100, 150), door("PB2", 100, 100, 600)] }), { x_mm: 55, y_mm: 0, length_mm: 800, rot_deg: 90 });
    expect(side(m).boxes.filter((b) => b.x === 170).map(place)).toEqual([["free", 170, 50, 60, 800], ["tight", 170, 285, 60, 30]]);
  });

  it("too near to the closed door: all of it", () => {
    const m = duct(layout(), { x_mm: 0, y_mm: 235, length_mm: 550, rot_deg: 0, label_h_mm: 210 });
    expect(nearOnPlate(check(m)).map(place)).toEqual([["tight", 25, 285, 550, 40]]);
  });
});

it("in the plate view: what is too near, where it stands", () => {
  const m = layout({ parts: [door("PB1", 295, 90)] }, [[250, 200], [0, 0]]);
  expect(nearOnPlate(check(m)).map((b) => [...place(b), b.says])).toEqual([["tight", 275, 250, 40, 120, '"PS1": 125 mm deep']]);
  expect(nearOnPlate(check(layout({}, [[0, 0]])))).toEqual([]);
});
