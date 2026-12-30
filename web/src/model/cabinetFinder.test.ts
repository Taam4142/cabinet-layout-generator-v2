import { describe, expect, it } from "vitest";
import { cabinetDamage, readPictures } from "./cabinet";
import example from "./cabinetDrawing.example.json";
import { exampleCabinet } from "./cabinet.example";
import { drawnCabinet, findCabinet, kindOf, type CabinetDrawing } from "./cabinetFinder";
import { boxOf, moveLine, readLine } from "./cabinetLines";

/* Invented drawings. A shape is a list of lines, drawn from its own top left corner. */

type Shape = string[];
const at = (x: number, y: number, ...shapes: Shape[]): Shape => shapes.flat().map((d) => moveLine(d, { x: -x, y: -y }, 1));
const line = (x1: number, y1: number, x2: number, y2: number): Shape => [`M${x1} ${y1}L${x2} ${y2}`];
const outline = (x: number, y: number, w: number, h: number): Shape => [`M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`];
/** What a PDF that was turned into CAD has: each edge in pieces. */
const loose = (x: number, y: number, w: number, h: number): Shape => [
  ...line(x, y, x + w, y), ...line(x, y + h, x + w, y + h),
  ...[x, x + w].flatMap((e) => [...line(e, y, e, y + 0.4 * h), ...line(e, y + 0.4 * h + 8, e, y + h)]),
];
const circle = (x: number, y: number, r: number): Shape => {
  const to = (px: number, py: number) => `A${r} ${r} 0 0 0 ${px} ${py}`;
  return [`M${x + r} ${y}${to(x, y - r)}${to(x - r, y)}${to(x, y + r)}${to(x + r, y)}Z`];
};
const nut = (x: number, y: number): Shape => [...circle(x, y, 8), ...circle(x, y, 4), ...outline(x - 5, y - 5, 10, 10)];
const nuts = (xs: number[], ys: number[]): Shape => xs.flatMap((x) => ys.flatMap((y) => nut(x, y)));

const drawing = (lines: Shape, more: Partial<CabinetDrawing> = {}): CabinetDrawing =>
  ({ units: "mm", lines, texts: [], dimensions: [], unread: 0, ...more });
const title = (text: string, x: number, y: number) => ({ text, x, y });
const across = (x1: number, x2: number, y: number, says = Math.abs(x2 - x1)) => ({ axis: "x" as const, x1, y1: y, x2, y2: y, says });
const upright = (y1: number, y2: number, x: number, says = Math.abs(y2 - y1)) => ({ axis: "y" as const, x1: x, y1, x2: x, y2, says });

const sizes = (d: CabinetDrawing, k = 1) => Object.fromEntries(findCabinet(d).views.map(({ view, body }) =>
  [view, `${Math.round(body.w * k)} × ${Math.round(body.h * k)}`]));
const panelOf = (d: CabinetDrawing, k = 1) => {
  const p = findCabinet(d).panel;
  return p && { x: Math.round(p.box.x * k), y: Math.round(p.box.y * k), w: Math.round(p.box.w * k), h: Math.round(p.box.h * k), nuts: p.nuts.length };
};

/** A wall cabinet: 600 × 900 × 250, the panel 550 × 800, views 400 apart, titles 60 under them. */
const FRONT = [...outline(0, 0, 600, 900), ...circle(40, 100, 13)], SIDE = outline(0, 0, 250, 900);
const INSIDE = [...outline(0, 0, 600, 900), ...outline(25, 50, 550, 800), ...nuts([45, 555], [65, 835])];
const wall = (more: Shape = [], texts = [title("Front view", 300, 960), title("Inside view", 1300, 960), title("Side view", 2125, 960)]) =>
  drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 0, SIDE), ...more], { texts });

describe("the invented cabinet EX-06, as the service reads it out of its DXF (service/test_cabinet.py)", () => {
  const found = findCabinet(example as CabinetDrawing), done = drawnCabinet(found)!;

  it("is found again: body, views, panel and nuts", () => {
    const { body, views, panel, nuts: four } = exampleCabinet().geometry;
    // it is drawn 901 mm high, and the maker typed 900: the number counts, and the pictures stay as they are drawn
    expect(done.geometry).toEqual({ body: { ...body, height_mm: 900 }, views, panel, nuts: expect.arrayContaining(four) });
    expect(done.geometry.nuts).toHaveLength(4);
    expect(found.mm).toBe(1);
    expect(Object.fromEntries(found.views.map((v) => [v.view, v.title]))).toEqual(
      { front: "Front view", door2: "Front inner view-1", inner: "Front inner view-2", right: "Side view" });
  });

  it("can be stored: nothing is damaged, and the pictures are path data only", () => {
    expect(cabinetDamage({ drawing: { ...exampleCabinet(), geometry: done.geometry } })).toBeNull();
    expect(readPictures(done.pictures)).toEqual(done.pictures);
    expect(boxOf(done.pictures.front!.split(/(?=M)/).flatMap((d) => readLine(d).points))).toEqual({ x: -10, y: -20, w: 620, h: 921 });
  });

  it("the maker's logo and the line to a note stay out, a window that touches nothing stays in", () => {
    const front = found.views.find((v) => v.view === "front")!.lines;
    expect(found.logo).toHaveLength(33);
    expect(front.filter((d) => found.logo.includes(d))).toEqual([]);
    expect(front).toHaveLength(12); // 4 edges, the roof, the window, 2 × 3 lines of the locks
  });
});

describe("which view is which", () => {
  it.each([
    ["Front view", "front"], ["FRONT ELEVATION", "front"], ["Front", "front"],
    ["ด้านหน้า", "front"], ["รูปด้านหน้า", "front"],
    ["Front inner view-2", "inner"], ["INNER FRONT VIEW", "inner"], ["Inside view", "inner"],
    ["Front view (door open)", "inner"], ["FRONT VIEW WITHOUT DOOR", "inner"], ["ภายใน", "inner"],
    ["Side view", "side"], ["LEFT SIDE VIEW", "left"], ["Right view", "right"],
    ["ด้านข้าง", "side"], ["ด้านซ้าย", "left"], ["ด้านขวา", "right"],
    ["Rear view", "other"], ["TOP VIEW", "other"], ["Section A-A", "other"], ["DETAIL-C", "other"], ["View X", "other"],
    ["ด้านหลัง", "other"], ["รูปตัด A-A", "other"],
    ["Front door 2 mm steel", null], ["Side panel, removable", null], ["ACME CABINETS", null],
    ["See the front view for the place of all the locks", null],
  ])("%s", (text, kind) => expect(kindOf(text)).toBe(kind));

  it("by the titles under the views, or above them", () => {
    const want = { front: "600 × 900", inner: "600 × 900", right: "250 × 900" };
    expect(sizes(wall())).toEqual(want);
    const above = drawing([...at(0, 0, INSIDE), ...at(1000, 0, SIDE), ...at(2000, 0, FRONT)],
      { texts: [title("Inside view", 300, -60), title("Side view", 1125, -60), title("Front view", 2300, -60)] });
    expect(sizes(above)).toEqual({ front: "600 × 900", inner: "600 × 900", left: "250 × 900" });
    expect(findCabinet(above).views.map((v) => v.title)).toEqual(["Front view", "Inside view", "Side view"]);
  });

  it("a title over something much smaller finds no view", () => {
    const d = drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 600, outline(0, 0, 250, 300))], { texts: wall().texts });
    expect(Object.keys(sizes(d))).toEqual(["front", "inner"]);
  });

  it("two rows: a title belongs to the view above it, not to the one under it", () => {
    const d = drawing([...at(0, 0, FRONT), ...at(1000, 0, SIDE), ...at(0, 1000, INSIDE), ...at(1000, 1000, outline(0, 0, 600, 900))],
      { texts: [title("FRONT VIEW", 300, 950), title("SIDE VIEW", 1125, 950), title("INSIDE VIEW", 300, 1950), title("REAR VIEW", 1300, 1950)] });
    expect(findCabinet(d).views.map((v) => [v.view, v.body.x, v.body.y])).toEqual([["front", 0, 0], ["inner", 0, 1000], ["right", 1000, 0]]);
  });

  it("the frame of the sheet, the title block and something far away don't matter", () => {
    const d = wall([...outline(-500, -500, 3500, 2000), ...outline(2200, 1300, 800, 200), ...line(40000, 9000, 40001, 9000)]);
    expect(sizes(d)).toEqual({ front: "600 × 900", inner: "600 × 900", right: "250 × 900" });
  });

  it("a floor cabinet with two different sides, hooks, and a line from a note into the next view", () => {
    const hooks = (w: number) => [...outline(5, -50, w, 50)], body = (w: number) => outline(0, 0, w, 2100);
    const d = drawing([
      ...at(0, 0, body(600), outline(80, -50, 5, 50), outline(515, -50, 5, 50)),
      ...at(1200, 0, body(800), hooks(790)),
      ...at(2600, 0, body(800), hooks(790), outline(52, 47, 695, 1906), nuts([66, 733], [65, 1000, 1935])),
      ...at(4000, 0, body(600), outline(300, 40, 20, 2000), line(580, 200, 700, -200), line(700, -200, 1400, -200)),
      ...at(5200, 0, body(800), hooks(790)),
    ], { texts: [title("SIDE VIEW", 300, 2200), title("FRONT VIEW", 1600, 2200), title("INNER FRONT VIEW", 3000, 2200),
      title("SIDE VIEW", 4300, 2200), title("REAR VIEW", 5600, 2200)] });
    expect(sizes(d)).toEqual({ left: "600 × 2100", front: "800 × 2100", inner: "800 × 2100", right: "600 × 2100" });
    expect(panelOf(d)).toEqual({ x: 2652, y: 47, w: 695, h: 1906, nuts: 6 });
    const { left, right } = drawnCabinet(findCabinet(d))!.pictures;
    expect([left!.includes("L300 40"), right!.includes("-200")]).toEqual([false, false]);
  });

  it("no view of the inside: that stays empty, and there is nothing to store yet", () => {
    const found = findCabinet(drawing([...at(0, 0, FRONT), ...at(1000, 0, SIDE)],
      { texts: [title("Front view", 300, 960), title("Side view", 1125, 960)] }));
    expect(found.views.map((v) => v.view)).toEqual(["front", "right"]);
    expect([found.panel, drawnCabinet(found)]).toEqual([null, null]);
    expect(findCabinet({ ...wall(), texts: wall().texts.slice(0, 2) }).size).toEqual({ w: 600, h: 900, d: null }); // no side either
  });

  it("a line to a note takes nothing of a roof with it", () => {
    const roof = [...line(-30, 0, 630, 0), ...line(-30, -40, 630, -40), ...line(-30, -40, -30, 0), ...line(630, -40, 630, 0)];
    const d = wall([...roof, ...line(630, -40, 900, -200), ...line(900, -200, 940, -200)]);
    expect(findCabinet(d).views.find((v) => v.view === "front")!.box).toEqual({ x: -30, y: -40, w: 660, h: 940 });
  });

  it("the body is as wide as the maker says, not as wide as the outermost lines", () => {
    const front = [...outline(-4, 0, 608, 900), ...outline(0, 2, 600, 896)], texts = wall().texts.slice(0, 2);
    const two = (second: Shape, more = {}) => drawing([...at(0, 0, front), ...at(1000, 0, second)], { texts, ...more });
    expect(sizes(two(INSIDE)).front).toBe("600 × 900"); // the inside is 600 wide too
    expect(sizes(two(front)).front).toBe("608 × 900");
    const said = findCabinet(two(front, { dimensions: [across(0, 600, 0)] }));
    expect(said.views.map((v) => [v.body.x, v.body.w])).toEqual([[0, 600], [1000, 600]]);
  });

  it("a size is what the maker wrote, in whatever view, and not what the line measures", () => {
    const found = findCabinet({ ...wall(), dimensions: [across(0, 600, 0), across(1000, 1600, 0), across(2000, 2250, 0, 240), upright(0, 900, 1600, 890)] });
    expect(found.size).toEqual({ w: 600, h: 890, d: 240 });
    expect(found.views.map((v) => [v.body.w, v.body.h])).toEqual([[600, 900], [600, 900], [250, 900]]);
    expect(findCabinet(wall()).size).toEqual({ w: 600, h: 900, d: 250 });
    const one = findCabinet({ ...wall(), dimensions: [across(0, 600, 0, 602)] }); // the only one, and typed: no other scale
    expect([one.mm, one.size]).toEqual([1, { w: 602, h: 900, d: 250 }]);
  });

  it("views without a second edge across are as high as their lines go", () => {
    const comb = (x: number) => [...line(x, 0, x + 600, 0), ...[0, 300, 600].flatMap((i) => line(x + i, 0, x + i, 900))];
    expect(sizes(drawing([...comb(0), ...comb(1000)]))).toEqual({ front: "600 × 900", inner: "600 × 900" });
  });

  it("a door filled with thin lines, as they come out of a PDF, doesn't take for ever", () => {
    const fill = Array.from({ length: 4000 }, (_, i) => line(0, 20 + i * 0.21, 600, 21 + i * 0.21)).flat();
    expect(sizes(wall(fill))).toEqual({ front: "600 × 900", inner: "600 × 900", right: "250 × 900" });
  });

  it("nothing that looks like a cabinet: nothing is found", () => {
    const nothing = { views: [], size: null, panel: null, logo: [], mm: null };
    expect(findCabinet(drawing([]))).toEqual(nothing);
    expect(findCabinet(drawing([...circle(0, 0, 50), ...line(200, 0, 300, 80)]))).toEqual(nothing);
  });
});

describe("a PDF that was turned into CAD: 1:15, loose lines, no titles, no dimensions", () => {
  const k = 15, roof = loose(-70, 0, 940, 140), body = loose(0, 140, 800, 1860);
  const lines = [
    ...at(100, 0, roof, body),
    // the second door: four screws like a panel, and a dimension line that is only lines now
    ...at(1500, 0, roof, body, loose(40, 200, 720, 1700), nuts([60, 740], [240, 1860]),
      line(800, 200, 930, 200), line(800, 1900, 930, 1900), line(920, 200, 920, 1900)),
    ...at(3000, 0, roof, body, loose(50, 280, 700, 1500), loose(52, 282, 696, 1496), nuts([67, 733], [330, 680, 1030, 1380, 1730])),
    ...at(4500, 0, line(-75, 140, 250, 0), line(250, 0, 575, 140), loose(0, 0, 500, 2000)),
  ].map((d) => moveLine(d, { x: 0, y: 0 }, 1 / k));
  const d = drawing(lines);

  it("finds the views by their place, and says that it doesn't know the scale", () => {
    const found = findCabinet(d);
    expect(sizes(d, k)).toEqual({ front: "800 × 2000", door2: "800 × 2000", inner: "800 × 2000", right: "500 × 2000" });
    expect(found.views.every((v) => v.title === undefined)).toBe(true);
    expect([found.mm, drawnCabinet(found)]).toEqual([null, null]);
  });

  it("the panel is the one behind the second door, and its outer edge counts", () => {
    expect(panelOf(d, k)).toEqual({ x: 3050, y: 280, w: 700, h: 1500, nuts: 10 });
  });

  it("one real size from a person is enough for all of it", () => {
    const { geometry } = drawnCabinet({ ...findCabinet(d), mm: k })!;
    expect(Math.round(geometry.body.width_mm)).toBe(800);
    expect(Math.round(geometry.body.depth_mm)).toBe(500);
    expect(Math.round(geometry.views.front!.x_mm)).toBe(-70); // the roof
    expect(Math.round(geometry.panel.width_mm)).toBe(700);
  });
});

describe("how big one unit is", () => {
  const drawnIn = (scale: number, units: string, says?: (drawn: number) => number) => {
    const lines = wall().lines.map((d) => moveLine(d, { x: 0, y: 0 }, scale));
    const wrong = across(2000 * scale, 2250 * scale, 0, 1); // the number of a part instead of a length
    const dimensions = says ? [across(0, 600 * scale, 0, says(600 * scale)), upright(0, 900 * scale, 0, says(900 * scale)), wrong] : [];
    return findCabinet({ ...wall(), lines, texts: wall().texts.map((t) => ({ ...t, x: t.x * scale, y: t.y * scale })), units, dimensions });
  };
  it.each([
    ["mm", 1, "mm", undefined, 1], ["cm", 0.1, "cm", undefined, 10],
    ["drawn in inches, and nobody said so", 1 / 25.4, "mm", (v: number) => v * 25.4, 25.4],
    ["drawn 1:10, the dimensions know it", 0.1, "mm", (v: number) => v * 10, 10],
    ["says inches, but nobody builds a cabinet of 15 metres", 1, "inches", (v: number) => v, 1],
    ["drawn 1:10 and nothing says so", 0.1, "mm", undefined, null], ["no unit, real size", 1, "not given", undefined, 1],
  ] as const)("%s", (_what, scale, units, says, mm) => {
    const found = drawnIn(scale, units, says).mm;
    if (mm) expect(found).toBeCloseTo(mm, 6); else expect(found).toBeNull();
  });

  it("the size is in units of the drawing too, and a number that can't be a length doesn't count", () => {
    const { mm, size } = drawnIn(0.1, "mm", (v) => (v === 60 ? 598 : v * 10));
    expect([mm, size]).toEqual([10, { w: 59.8, h: 90, d: 25 }]);
  });
});

describe("the panel", () => {
  const inside = (more: Shape, dimensions: CabinetDrawing["dimensions"] = []) =>
    drawing([...at(0, 0, FRONT), ...at(1000, 0, outline(0, 0, 600, 900), more)], { texts: wall().texts.slice(0, 2), dimensions });

  it("the maker's dimension counts more than a line near it", () => {
    const d = inside([...outline(22, 47, 556, 806), ...nuts([45, 555], [65, 835])], [across(1025, 1575, 50), upright(50, 850, 1025)]);
    expect(panelOf(d)).toEqual({ x: 1025, y: 50, w: 550, h: 800, nuts: 4 });
  });

  it("a short line beside the edge isn't the edge", () => {
    const d = inside([...outline(25, 50, 550, 800), ...line(23, 60, 23, 400), ...line(577, 60, 577, 400), ...nuts([45, 555], [65, 835])]);
    expect(panelOf(d)).toMatchObject({ x: 1025, w: 550 });
  });

  it("a small plate with four nuts isn't the panel, and a bigger hole is no nut", () => {
    const small = [...outline(100, 300, 300, 200), ...nuts([115, 385], [315, 485])];
    const d = inside([...outline(25, 50, 550, 800), ...nuts([45, 555], [65, 835]), ...small, ...circle(45, 450, 12), ...circle(555, 450, 12)]);
    expect(panelOf(d)).toEqual({ x: 1025, y: 50, w: 550, h: 800, nuts: 4 });
  });

  it("without nuts, or with three, nobody knows which rectangle it is", () => {
    expect(panelOf(inside(outline(25, 50, 550, 800)))).toBeNull();
    expect(panelOf(inside([...outline(25, 50, 550, 800), ...nuts([45], [65, 835]), ...nut(555, 65)]))).toBeNull();
  });

  it("a plate full of holes doesn't take for ever", () => {
    const holes = Array.from({ length: 21 }, (_, i) => Array.from({ length: 31 }, (_, j) => circle(50 + i * 25, 75 + j * 25, 5))).flat(2);
    expect(panelOf(inside([...outline(25, 50, 550, 800), ...holes]))).toMatchObject({ x: 1025, y: 50, w: 550, h: 800 });
  });
});

describe("one line", () => {
  it("a bend reaches as far as its circle, in both directions", () => {
    expect(readLine(circle(50, 30, 20)[0]).box).toEqual({ x: 30, y: 10, w: 40, h: 40 });
    const box = (d: string) => Object.values(readLine(d).box).map((v) => +v.toFixed(6));
    expect(box("M10 10A10 10 0 0 1 20 0")).toEqual([10, 0, 10, 10]);
    expect(box("M10 0A10 10 0 0 1 10 14")).toEqual([10, 0, 2.858572, 14]); // bends to the right, over the furthest point
    expect(box("M10 0A10 10 0 0 0 10 14")).toEqual([7.141428, 0, 2.858572, 14]);
    expect(box("M0 0L5 0L5 5Z")).toEqual([0, 0, 5, 5]);
  });

  it("moves and gets bigger, with all its bends", () => {
    expect(moveLine("M10 20L30 20A5 5 0 0 1 35 25Z", { x: 10, y: 20 }, 2)).toBe("M0 0L40 0A10 10 0 0 1 50 10Z");
    expect(moveLine("M1.005 0L0 0.001", { x: 1.005, y: 0 }, 1)).toBe("M0 0L-1 0"); // never -0, never 0.30000000000000004
  });
});
