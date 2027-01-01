import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { findInside, insideOf } from "./cabinetDepth";
import { mirrorLine } from "./cabinetLines";
import { rect } from "./cabinetSymbols";
import type { CabinetGeometry } from "./types";

const line = (x: number, from: number, to: number) => `M${x} ${from}L${x} ${to}`;
/** 250 deep and 901 high, its plate from 50 to 850. The example has a second door. */
const geometry = (second = true): CabinetGeometry => { const { geometry: g } = exampleCabinet(); if (!second) delete g.views.door2; return g; };
const DOOR = rect(0, 10, 15, 880), BODY = line(22, 10, 891) + line(250, 1, 900), ROOF = rect(-25, 0, 275, 10), HINGE = rect(-7, 100, 7, 40);
const SECOND = rect(47, 45, 15, 810), FRAME = rect(67, 37, 30, 826), PLATE = line(236.8, 50, 850) + line(238.3, 52, 848);
const SIDE = DOOR + BODY + ROOF + HINGE + SECOND + FRAME + PLATE;

describe("doors and plate in the side view", () => {
  const of = (right: string, g = geometry()) => findInside(g, { right });

  it("all three, each at its front", () => expect(of(SIDE)).toEqual({ front: 0, door2: 47, plate: 236.8 }));

  it("the same in a picture of the left side", () => {
    expect(findInside(geometry(), { left: SIDE.match(/M[^M]+/g)!.map((d) => mirrorLine(d, 250)).join("") })).toEqual({ front: 0, door2: 47, plate: 236.8 });
  });

  it("a second door only where the cabinet has one", () => expect(of(SIDE, geometry(false))).toEqual({ front: 0, door2: null, plate: 236.8 }));

  it("a door in front of the cabinet is below 0, and then the edge of the cabinet isn't the second door", () => {
    const side = rect(-32, 10, 24, 880) + line(0, 5, 896) + line(0, 60, 840) + line(2, 5, 896) + rect(52, 30, 17, 830) + PLATE;
    expect(of(side)).toEqual({ front: -32, door2: 52, plate: 236.8 });
  });

  it("a long hinge in front of the door is none, and neither is a mast behind the cabinet the plate", () => {
    expect(of(line(-12, 100, 600) + SIDE).front).toBe(0);
    expect(of(DOOR + BODY + line(236.84, 53, 847) + line(300, 50, 850))).toMatchObject({ plate: 236.8 });
  });

  it("a rail right in front of the plate is not the second door", () => expect(of(DOOR + BODY + line(215, 100, 800) + PLATE).door2).toBeNull());

  it("a plate with bent edges is a little shorter than in the plate view; one that is much shorter is something else", () => {
    expect(of(DOOR + BODY + line(230, 57, 849)).plate).toBe(230);
    expect(of(DOOR + BODY + line(230, 70, 830)).plate).toBeNull();
    expect(of(DOOR + BODY + line(230, 200, 850)).plate).toBeNull();
    expect(of(DOOR + BODY + line(230, 50, 700)).plate).toBeNull();
  });

  it("the one that fits best, not a rail near it, and never a door", () => {
    expect(of(DOOR + BODY + line(180, 41, 859) + PLATE).plate).toBe(236.8);
    expect(of(rect(0, 50, 15, 800) + BODY).plate).toBeNull(); // the door of this one is as high as the plate
  });

  it("the plate isn't in the drawing: nobody knows where it is", () => {
    expect(of(DOOR + BODY + SECOND)).toEqual({ front: 0, door2: 47, plate: null });
    expect(of(DOOR + BODY)).toEqual({ front: 0, door2: null, plate: null });
  });

  it("no side view, or one that can't be read", () => {
    for (const pictures of [{}, { right: "" }, { right: "M0 0H250V901H0Z" }]) expect(findInside(geometry(), pictures)).toEqual({ front: 0, door2: null, plate: null });
  });
});

describe("what counts", () => {
  const found = { front: 0, door2: 47, plate: 236.8 }, drawing = exampleCabinet(), listed = { ...drawing, geometry: { ...drawing.geometry, plate_at_mm: 230 } };

  it("the project before the list of cabinets, and both before what the app found", () => {
    expect(insideOf({ drawing }, found)).toEqual(found);
    expect(insideOf({ drawing: listed }, found).plate).toBe(230);
    expect(insideOf({ drawing: listed, plate_at_mm: 200, door2_at_mm: 50 }, found)).toEqual({ front: 0, door2: 50, plate: 200 });
    expect(insideOf({ drawing, plate_at_mm: 237 }, { ...found, plate: null }).plate).toBe(237);
  });

  it("no second door, whatever was typed once", () => expect(insideOf({ drawing: { ...drawing, geometry: geometry(false) }, door2_at_mm: 50 }, found).door2).toBeNull());
});
