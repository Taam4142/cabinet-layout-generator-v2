import { describe, expect, it } from "vitest";
import { mirrorLine, readLines } from "./cabinetLines";
import { circle, rect, roundRect } from "./cabinetSymbols";
import { glassOf, holeOf, holesIn } from "./doorHoles";
import type { DoorKind, DoorPart } from "./types";

const BODY = { width_mm: 600, height_mm: 901, depth_mm: 250 }, DOOR = rect(0, 0, 600, 901);
const glass = (d: string, body = BODY) => glassOf(readLines(d), body);
/** A frame with round corners as four straight lines, and nothing at the corners. */
const pieces = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x} ${y + r}L${x} ${y + h - r}M${x + w} ${y + h - r}L${x + w} ${y + r}M${x + r} ${y}L${x + w - r} ${y}M${x + r} ${y + h}L${x + w - r} ${y + h}`;

describe("the glass of the front door", () => {
  it("is the innermost large frame with round corners, in one line or in pieces", () => {
    const box = { x: 100, y: 120, w: 400, h: 600 };
    expect(glass(DOOR + roundRect(80, 100, 440, 640, 60) + roundRect(100, 120, 400, 600, 40))).toEqual(box);
    expect(glass(DOOR + pieces(100, 120, 400, 600, 40) + pieces(80, 100, 440, 640, 60))).toEqual(box);
  });

  it("isn't found where there is none", () => {
    expect(glass(DOOR)).toBeNull();
    expect(glass(roundRect(0, 0, 600, 901, 20)), "the cabinet itself").toBeNull();
    for (const [x, y, w, h] of [[2, 40, 596, 700], [2, 40, 500, 700], [98, 40, 500, 700], [100, 2, 400, 600], [100, 299, 400, 600]]) expect(glass(roundRect(x, y, w, h, 20)), "as far as the edge of the cabinet").toBeNull();
    expect(glass(roundRect(4, 4, 592, 893, 20))).not.toBeNull();
    expect(glass(DOOR + rect(100, 120, 400, 600)), "sharp corners: a door behind it, or a plate").toBeNull();
    for (const x of [10, 310]) expect(glass(DOOR + roundRect(x, 120, 280, 600, 20)), "all of it at one side").toBeNull();
    expect(glass(DOOR + roundRect(210, 120, 180, 600, 40)), "too narrow").toBeNull();
    expect(glass(DOOR + roundRect(100, 120, 400, 170, 40)), "too low").toBeNull();
  });

  it("isn't made of lines that don't belong together", () => {
    const [left, right, top] = pieces(100, 120, 400, 600, 40).split(/(?=M)/);
    expect(glass(left + right + top), "no line below").toBeNull();
    expect(glass(pieces(100, 120, 400, 600, 40).replace("L500 160", "L500 260")), "one side is shorter").toBeNull();
    expect(glass(pieces(100, 120, 400, 600, 40).replace("M140 720", "M240 720")), "the line below is shorter").toBeNull();
    expect(glass(`M100 160L100 680M500 680L500 160M180 120L420 120M180 720L420 720`), "the corners aren't round").toBeNull();
  });
});

describe("the holes in a door", () => {
  const holes = (d: string, hole: Parameters<typeof holesIn>[1]) => holesIn(readLines(d), hole), HMI = { w: 259, h: 201 };

  it("are four sides as far from each other as the part needs", () => {
    expect(holes(DOOR + rect(170, 300, 259, 201), HMI)).toEqual([{ x: 170, y: 300, w: 259, h: 201 }]);
    expect(holes(DOOR + rect(170, 300, 258.8, 201.1), HMI), "a drawing out of a PDF isn't exact").toHaveLength(1);
    expect(holes(DOOR + rect(170, 300, 259, 203), HMI)).toEqual([]);
    expect(holes(DOOR + rect(170, 300, 262, 201), HMI)).toEqual([]);
    expect(holes(mirrorLine(rect(170, 300, 259, 201), 600), HMI), "a door that opens the other way").toEqual([{ x: 171, y: 300, w: 259, h: 201 }]);
  });

  it("can be drawn in pieces with gaps, or with two lines", () => {
    const side = (x: number) => `M${x} 700L${x} 740M${x} 745L${x} 792`, flat = (y: number) => `M200 ${y}L245 ${y}M247 ${y}L292 ${y}`;
    expect(holes(side(200) + side(292) + flat(700) + flat(792) + rect(203, 703, 86, 86), { w: 92, h: 92 })).toEqual([{ x: 200, y: 700, w: 92, h: 92 }]);
  });

  it("have all four sides, and most of each", () => {
    const [w, h] = [92, 92], left = "M200 700L200 792", right = "M292 700L292 792", top = "M200 700L292 700", below = "M200 792L292 792";
    expect(holes(left + right + top + below, { w, h })).toHaveLength(1);
    for (const three of [right + top + below, left + top + below, left + right + below, left + right + top]) expect(holes(three, { w, h })).toEqual([]);
    const elsewhere = { left: "M200 100L200 192", right: "M292 100L292 192", top: "M20 700L112 700", below: "M20 792L112 792" };
    expect(holes(elsewhere.left + right + top + below, { w, h }), "a line further up").toEqual([]);
    expect(holes(left + elsewhere.right + top + below, { w, h })).toEqual([]);
    expect(holes(left + right + elsewhere.top + below, { w, h }), "a line beside it").toEqual([]);
    expect(holes(left + right + top + elsewhere.below, { w, h })).toEqual([]);
    expect(holes(left + right + top + "M200 792L250 792", { w, h }), "half of a side").toEqual([]);
    expect(holes(left + right + top + "M200 792L250 792M205 792L252 792M200 792L240 792", { w, h }), "the same half three times").toEqual([]);
    expect(holes(left + right + top + "M100 792L400 792", { w, h }), "a longer line is a side, too").toHaveLength(1);
    expect(holes(left + right + top + "M292 792L400 792", { w, h }), "beside it").toEqual([]);
  });

  it("are round for lamps, buttons and selectors", () => {
    expect(holes(DOOR + circle(300, 400, 11.4) + circle(340, 400, 30) + circle(380, 400, 5), { round: 22.5 })).toEqual([{ x: 288.6, y: 388.6, w: expect.closeTo(22.8, 5), h: expect.closeTo(22.8, 5) }]);
    expect(holes(circle(300, 400, 11) + circle(300, 400, 11), { round: 22.5 }), "drawn twice").toHaveLength(2);
    expect(holes(circle(50, 90, 13.5) + circle(50, 90, 11) + circle(50, 90, 5) + circle(50.5, 810, 11) + circle(50, 810, 5), { round: 22.5 }), "locks").toEqual([]);
    expect(holes(rect(0, 0, 600, 800) + circle(300, 400, 11), { round: 22.5 }), "in the middle of the door").toHaveLength(1);
    const ring = Array.from({ length: 25 }, (_, i) => `${(300 + 11.4 * Math.cos((i * Math.PI) / 12)).toFixed(2)} ${(400 + 11.4 * Math.sin((i * Math.PI) / 12)).toFixed(2)}`);
    expect(holes(`M${ring.join("L")}`, { round: 22.5 }), "in short straight lines").toHaveLength(1);
    expect(holes(`M${ring.slice(0, 20).join("L")}`, { round: 22.5 }), "a ring that isn't closed").toEqual([]);
    expect(holes("M67 104.2A23 23 0 0 1 90 81.2", { round: 22.5 }), "the round corner of a frame").toEqual([]);
    expect(holes(rect(300, 400, 22, 22) + roundRect(400, 400, 22, 22, 4), { round: 22.5 }), "a square").toEqual([]);
    expect(holes("M311.25 400L305.62 409.74L294.38 409.74L288.75 400L294.38 390.26L305.62 390.26Z", { round: 22.5 }), "a nut").toEqual([]);
    for (const long of ["M300 400L322 400L311 440Z", "M300 400L340 400L320 422Z"]) expect(holes(long, { round: 22.5 })).toEqual([]);
  });

  it("are known for what is in the list, and for the usual ones", () => {
    const part = (kind: DoorKind, more: Partial<DoorPart> = {}): DoorPart => ({ id: "p", kind, on: "front", x_mm: 0, y_mm: 0, width_mm: 96, height_mm: 96, tag: "", text: "", ...more });
    expect(holeOf(part("hmi", { brand: "Samkoon", model: "SK-102QS" }))).toEqual(HMI);
    expect(holeOf(part("hmi", { brand: "Somebody", model: "X" }))).toBeNull();
    expect(holeOf(part("meter"))).toEqual({ w: 92, h: 92 });
    expect(holeOf(part("meter", { width_mm: 72, height_mm: 48 }))).toEqual({ w: 68, h: 44 });
    for (const kind of ["lamp", "button", "selector"] as const) expect(holeOf(part(kind))).toEqual({ round: 22.5 });
    for (const kind of ["plate", "own"] as const) expect(holeOf(part(kind))).toBeNull();
    expect(holesIn(readLines(DOOR), null)).toEqual([]);
  });
});
