import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { readLines } from "./cabinetLines";
import { bothViews, isSide, sideAreas, withSides } from "./cabinetSides";
import { circle, rect } from "./cabinetSymbols";
import type { CabinetGeometry, Rect } from "./types";

const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`;
const box = (x_mm: number, y_mm: number, width_mm: number, height_mm: number): Rect => ({ x_mm, y_mm, width_mm, height_mm });
const geometry = (w: number, h: number, views: CabinetGeometry["views"] = {}): CabinetGeometry => ({ ...exampleCabinet().geometry, body: { width_mm: 600, height_mm: h, depth_mm: w }, views });

/** An invented right side, 320 deep and 1000 high, as somebody sees it: a door of 18 mm, a roof of 40, and through the sheet the
 *  panel near the back, a second door with its frame, and a base. */
const DOOR = rect(0, 42, 18, 956), WALL = line(24, 42, 24, 999) + line(318, 1, 318, 1000) + line(320, 1, 320, 1000);
const ROOF = line(0, 40, 250, 40) + line(0, 0, 320, 0), BASE = line(26, 970, 316, 970) + line(24, 1000, 320, 1000);
const INSIDE = line(300, 60, 300, 975) + line(60, 90, 60, 920) + line(100, 90, 100, 920) + line(60, 500, 300, 500) + circle(200, 300, 30);
const SIDE = DOOR + WALL + ROOF + BASE + INSIDE;
const near = (b: { x: number; y: number; w: number; h: number }) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, expect.closeTo(v, 1)]));

describe("the room on a side", () => {
  const of = (right: string, w = 320, h = 1000) => sideAreas(geometry(w, h), { right }).right;

  it("is behind the door, below the roof and above the base; what people see through the sheet doesn't count", () => {
    expect(of(SIDE)).toEqual(near({ x: 24, y: 42, w: 294, h: 928 }));
    expect(of(DOOR + WALL + INSIDE)).toEqual(near({ x: 24, y: 42, w: 294, h: 957 })); // without a base down to its edge
  });

  it("a plain box: all behind the door, or all of it", () => {
    expect(of(rect(0, 2, 15, 596) + rect(20, 0, 230, 600), 250, 600)).toEqual(near({ x: 20, y: 0, w: 230, h: 600 }));
    expect(of(rect(0, 0, 250, 600), 250, 600)).toEqual(near({ x: 0, y: 0, w: 250, h: 600 }));
  });

  it("a door in front of the cabinet, a door at the back, and a base below the sides", () => {
    expect(of(rect(-30, 10, 22, 980) + rect(0, 0, 320, 1000))).toEqual(near({ x: 0, y: 0, w: 320, h: 1000 }));
    expect(of(line(-400, 0, -400, 1000) + line(800, 0, 800, 1000) + rect(0, 0, 320, 1000)), "a pole beside it").toEqual(near({ x: 0, y: 0, w: 320, h: 1000 }));
    const both = rect(0, 20, 20, 880) + line(26, 20, 26, 900) + line(294, 20, 294, 900) + rect(300, 20, 20, 880) + rect(60, 900, 200, 100);
    expect(of(both)).toEqual(near({ x: 26, y: 20, w: 268, h: 880 }));
  });

  it("a cover plate in the side is its edge, when it is nearly as large", () => {
    const plate = line(20, 30, 300, 30) + line(20, 965, 300, 965);
    expect(of(rect(0, 0, 320, 1000) + plate)).toEqual(near({ x: 0, y: 30, w: 320, h: 935 }));
    expect(of(rect(0, 0, 320, 1000) + line(20, 30, 200, 30))).toEqual(near({ x: 0, y: 0, w: 320, h: 1000 })); // only a part of it
    expect(of(rect(0, 0, 320, 1000) + line(0, 300, 320, 300))).toEqual(near({ x: 0, y: 0, w: 320, h: 1000 })); // a line in the middle
  });

  it("one edge begins lower than the other one: as far as both reach", () => {
    expect(of(line(20, 0, 20, 1000) + line(310, 30, 310, 985))).toEqual(near({ x: 20, y: 30, w: 290, h: 955 }));
    expect(of(line(20, 30, 20, 985) + line(310, 0, 310, 1000))).toEqual(near({ x: 20, y: 30, w: 290, h: 955 }));
  });

  it("without upright lines, or only with short ones, without a picture, or with one that can't be read: all of it", () => {
    for (const d of [line(0, 0, 320, 0) + line(0, 1000, 320, 1000), line(100, 400, 100, 700), "", "M0 0H320V1000H0Z"]) expect(of(d)).toEqual({ x: 0, y: 0, w: 320, h: 1000 });
    expect(sideAreas(geometry(320, 1000), {})).toEqual({ left: { x: 0, y: 0, w: 320, h: 1000 }, right: { x: 0, y: 0, w: 320, h: 1000 } });
  });

  it("the other side is its mirror image, if the maker didn't draw it", () => {
    const { left, right } = sideAreas(geometry(320, 1000), { right: SIDE });
    expect(left).toEqual(near({ x: 2, y: right.y, w: right.w, h: right.h }));
    expect(sideAreas(geometry(320, 1000), { left: SIDE }).right).toEqual(left);
    const own = sideAreas(geometry(320, 1000), { right: SIDE, left: rect(0, 0, 320, 1000) });
    expect([own.left.w, own.right]).toEqual([320, right]);
  });
});

describe("both sides", () => {
  it("the one that the maker didn't draw reaches as far, on the other side", () => {
    const g = geometry(300, 900, { front: box(0, 0, 600, 900), right: box(-25, -5, 330, 905) });
    expect(bothViews(g)).toEqual({ ...g.views, left: box(-5, -5, 330, 905) });
    expect(bothViews(geometry(300, 900, { left: box(0, 0, 342.3, 900) })).right).toEqual(box(-42.3, 0, 342.3, 900));
    const two = geometry(300, 900, { left: box(0, 0, 300, 900), right: box(-25, 0, 325, 900) });
    expect(bothViews(two)).toEqual(two.views);
    expect(bothViews(geometry(300, 900, {}))).toEqual({});
  });

  it("its lines are turned only when somebody needs that side", () => {
    const pictures = { front: rect(0, 0, 600, 900), right: rect(0, 0, 300, 900) + line(-25, 100, 0, 100) }, g = geometry(300, 900);
    expect(withSides(pictures, g, [])).toEqual(pictures);
    expect(withSides(pictures, g, ["right"])).toEqual(pictures);
    const both = withSides(pictures, g, ["left"]);
    expect([both.front, both.right]).toEqual([pictures.front, pictures.right]);
    expect(readLines(both.left!)[1].points).toEqual([{ x: 325, y: 100 }, { x: 300, y: 100 }]);
    expect(withSides({ right: "M0 0H250V901H0Z" }, g, ["left", "right"])).toEqual({ right: "M0 0H250V901H0Z" }); // can't be read
    expect(withSides({}, g, ["left", "right"])).toEqual({});
  });

  it("only two of the views are sides", () => {
    expect((["front", "door2", "inner", "left", "right"] as const).filter(isSide)).toEqual(["left", "right"]);
  });
});
