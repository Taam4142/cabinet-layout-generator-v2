import { describe, expect, it } from "vitest";
import { cabinetDamage, readPictures } from "./cabinet";
import example from "./cabinetDrawing.example.json";
import { exampleCabinet } from "./cabinet.example";
import {
  across, at, circle, drawing, FRONT, fromPdf, INSIDE, line, nut, nuts, outline, PDF_SCALE, SIDE, title, upright, wall, type Shape,
} from "./cabinetDrawing.example";
import { drawnCabinet, findCabinet, kindOf, type CabinetDrawing, type Marks } from "./cabinetFinder";
import { boxOf, linesOutside, mainPart, moveLine, readLine } from "./cabinetLines";
import type { Box } from "./geometry";

const sizes = (d: CabinetDrawing, k = 1) => Object.fromEntries(findCabinet(d).views.map(({ view, body }) =>
  [view, `${Math.round(body.w * k)} × ${Math.round(body.h * k)}`]));
const panelOf = (d: CabinetDrawing, k = 1) => {
  const p = findCabinet(d).panel;
  return p && { x: Math.round(p.box.x * k), y: Math.round(p.box.y * k), w: Math.round(p.box.w * k), h: Math.round(p.box.h * k), nuts: p.nuts.length };
};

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
  const k = PDF_SCALE, d = fromPdf();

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
    const small = [...outline(150, 300, 300, 320), ...nuts([165, 435], [315, 605])];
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

describe("the part of a drawing to look at", () => {
  const box = (x: number, y: number, w = 10, h = 10) => ({ x, y, w, h }), sheet = [box(0, 0, 500, 300), box(20, 20), box(400, 200)];

  it("a line that somebody forgot far away isn't in it, on every side", () => {
    for (const lost of [box(2000, 100), box(-1100, 0), box(30, 5000), box(30, -1100), box(2000, 5000)]) expect(mainPart([lost, ...sheet])).toEqual(box(0, 0, 500, 300));
    expect(mainPart([...sheet, box(2000, 0), box(-6000, 0)])).toEqual(box(0, 0, 500, 300));
  });

  it("what is near stays, and so does the one of two pieces that has more lines", () => {
    expect(mainPart([...sheet, box(1400, 0)])).toEqual(box(0, 0, 1410, 300)); // the side view, and the one before it is missing
    expect(mainPart([box(0, 0), ...sheet.map((b) => ({ ...b, x: b.x + 9000 }))])).toEqual(box(9000, 0, 500, 300));
    expect(mainPart([box(3, 4)])).toEqual(box(3, 4));
  });

  it("the invented cabinet: the frame of its sheet", () => expect(mainPart((example as CabinetDrawing).lines.map((l) => readLine(l).box))).toMatchObject({ x: 0, w: 5000 }));
});

describe("what a person shows by hand", () => {
  const boxes = (d: CabinetDrawing) => Object.fromEntries(findCabinet(d).views.map((v) => [v.view, v.box]));
  const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
  const names = (d: CabinetDrawing, marks: Marks) => findCabinet(d, marks).views.map((v) => v.view).sort().join(" ");

  it.each([["CAD", wall()], ["the example", example as CabinetDrawing], ["PDF", fromPdf()]])("%s: showing what was found changes nothing", (_what, d) => {
    const found = findCabinet(d), { views, panel } = found;
    const all: Marks = { views: boxes(d), bodies: views.map((v) => v.body), panel: panel!.box, nuts: panel!.nuts };
    for (const marks of [{ views: boxes(d) }, all]) {
      const again = findCabinet(d, marks);
      expect(again.views).toHaveLength(views.length);
      for (const v of views) expect(again.views).toContainEqual({ ...v, lines: expect.arrayContaining(v.lines) });
      expect({ ...again, views }).toEqual(found);
    }
  });

  it("a view that the app didn't find, and with it the panel", () => {
    const d = wall([], [title("Front view", 300, 960), title("Detail A", 1300, 960), title("Side view", 2125, 960)]);
    expect([names(d, {}), findCabinet(d).panel]).toEqual(["front right", null]);
    const found = findCabinet(d, { views: { inner: box(950, -30, 700, 950) } }); // drawn loosely round it
    expect(found.views.find((v) => v.view === "inner")).toMatchObject({ title: "Detail A", box: box(1000, 0, 600, 900), body: box(1000, 0, 600, 900) });
    expect(found.panel).toMatchObject({ box: box(1025, 50, 550, 800), nuts: { length: 4 } });
  });

  it("all views, when the app finds none", () => {
    const d = drawing([...at(0, 0, FRONT), ...at(700, 1500, INSIDE), ...at(2000, 300, SIDE)]);
    expect(findCabinet(d).views).toEqual([]);
    const found = findCabinet(d, { views: { inner: box(650, 1450, 700, 1000), left: box(1950, 250, 350, 1000), front: box(-50, -50, 700, 1000) } });
    expect(found).toMatchObject({ size: { w: 600, h: 900, d: 250 }, mm: 1, panel: { box: box(725, 1550, 550, 800) } });
    expect(Object.keys(drawnCabinet(found)!.pictures).sort()).toEqual(["front", "inner", "left"]);
  });

  it("only the side is there so far: nothing breaks, and nothing can be stored yet", () => {
    const d = drawing([...at(0, 0, SIDE), ...at(700, 1500, INSIDE)]), found = findCabinet(d, { views: { right: box(-10, -10, 270, 920) } });
    expect(found).toMatchObject({ size: { w: null, h: 900, d: 250 }, panel: null });
    expect([drawnCabinet(found), findCabinet(d, { views: { right: box(-90, -90, 20, 20) } }).views]).toEqual([null, []]); // a box round nothing
  });

  it("two views that a line joins: with one shown, the app finds the other; without the line, both", () => {
    const joined = line(600, 450, 1000, 450), d = wall(joined, [title("Front view", 300, 960), title("Side view", 2125, 960)]);
    expect(sizes(d).front).toBe("1600 × 900");
    const inner = box(995, -5, 610, 910), right = { mm: 1, size: { w: 600, h: 900, d: 250 }, panel: { box: box(1025, 50, 550, 800) } };
    expect(findCabinet(d, { views: { inner } })).toMatchObject(right);
    expect(findCabinet({ ...d, texts: wall().texts }, { lines: new Map([[joined[0], false]]) })).toMatchObject(right);
  });

  it("the app took the wrong one: the right one is shown, and the wrong one is used for nothing", () => {
    const d = drawing([...at(0, 0, outline(0, 0, 600, 900)), ...at(1000, 0, FRONT), ...at(2000, 0, INSIDE), ...at(3000, 0, SIDE)]);
    const where = (marks: Marks) => Object.fromEntries(findCabinet(d, marks).views.map((v) => [v.view, v.box.x]));
    expect(where({})).toEqual({ front: 0, door2: 1000, inner: 2000, right: 3000 }); // the first one is the back, and nobody can know that
    expect(where({ views: { front: box(990, -10, 620, 920) } })).toEqual({ front: 1000, inner: 2000, right: 3000 });
    expect(where({ views: { door2: null } })).toEqual({ front: 0, inner: 2000, right: 3000 });
    expect(where({ views: { front: null, inner: box(1990, -10, 620, 920), door2: null } })).toEqual({ inner: 2000, right: 3000 });
  });

  it("no side in the file: a person says how deep it is; no view of the inside: the panel has its place on the front", () => {
    const d = wall([], [title("Front view", 300, 960), title("Rear view", 1300, 960), title("Side view", 2125, 960)]);
    const marks: Marks = { views: { inner: null, left: null, right: null }, panel: box(30, 60, 540, 790) }, found = findCabinet(d, marks);
    expect(found).toMatchObject({ size: { w: 600, h: 900, d: null }, panel: { box: marks.panel, nuts: [] } });
    expect(drawnCabinet(found)).toBeNull();
    const { geometry, pictures } = drawnCabinet(findCabinet(d, { ...marks, real: { d: 210 } }))!;
    expect(geometry).toMatchObject({ body: { depth_mm: 210 }, panel: { x_mm: 30, y_mm: 60, width_mm: 540, height_mm: 790 } });
    expect([Object.keys(geometry.views), Object.keys(pictures)]).toEqual([["front"], ["front"]]);
    expect(findCabinet(d, { ...marks, panel: box(5000, 0, 540, 790) }).panel).toBeNull(); // it lies nowhere
  });

  it("the edges of the cabinet: the side shows the door too", () => {
    const found = findCabinet(wall()), side = found.views.find((v) => v.view === "right")!.body;
    const shown = findCabinet(wall(), { bodies: [{ ...side, x: side.x + 30, w: side.w - 30 }] });
    expect(shown.size).toEqual({ w: 600, h: 900, d: 220 });
    expect(shown.views.map((v) => v.body.w)).toEqual([600, 600, 220]);
    expect(drawnCabinet(shown)!.geometry.views.right).toEqual({ x_mm: -30, y_mm: 0, width_mm: 250, height_mm: 900 }); // the door sticks out
  });

  it("an edge in one view: the others are as high, if they have a line there, and what the maker wrote still counts", () => {
    const d = drawing([...at(0, 0, FRONT, line(0, 40, 600, 40)), ...at(1000, 0, INSIDE, line(0, 40, 600, 40)), ...at(2000, 0, SIDE)], { texts: wall().texts });
    const lower = { bodies: [box(0, 40, 600, 860)] };
    expect(findCabinet(d, lower).views.map((v) => v.body.h)).toEqual([860, 860, 900]);
    expect(findCabinet(d, lower).size).toMatchObject({ h: 860 });
    expect(findCabinet({ ...d, dimensions: [upright(40, 900, 0, 857)] }, lower).size).toMatchObject({ h: 857 });
  });

  it("a line that doesn't belong there, and one that does", () => {
    const over = line(-80, 300, 0, 300), d = wall(over), front = (marks: Marks) => findCabinet(d, marks).views.find((v) => v.view === "front")!;
    expect([front({}).box.x, front({ lines: new Map([[over[0], false]]) }).box.x]).toEqual([-80, 0]);
    // the louvre looks like a logo: many small lines, wider than high, near the top
    const louvre = Array.from({ length: 40 }, (_, i) => line(240, 60 + i, 330, 60 + i)).flat(), e = wall(louvre);
    expect(findCabinet(e).logo).toHaveLength(40);
    const back = findCabinet(e, { lines: new Map(louvre.map((l) => [l, true])) });
    expect([back.logo, back.views.find((v) => v.view === "front")!.lines.filter((l) => louvre.includes(l)).length]).toEqual([[], 40]);
  });

  it("a line to a note can be put back too", () => {
    const [lamp] = line(600, 100, 800, 100), d = wall([lamp]), has = (marks: Marks) => findCabinet(d, marks).views.find((v) => v.view === "front")!.lines.includes(lamp);
    expect([has({}), has({ lines: new Map([[lamp, true]]) })]).toEqual([false, true]);
  });

  it("the side shows the other side", () => {
    expect([names(wall(), {}), names(wall(), { turned: true })]).toEqual(["front inner right", "front inner left"]);
    const said = wall([], [title("Front view", 300, 960), title("Inside view", 1300, 960), title("LEFT SIDE VIEW", 2125, 960)]);
    expect([names(said, {}), names(said, { turned: true })]).toEqual(["front inner left", "front inner right"]);
  });

  it("there is no front view in this file: the other views stay", () => {
    expect(findCabinet(wall(), { views: { front: null } }).views.map((v) => v.view).sort()).toEqual(["inner", "right"]);
    expect(findCabinet(wall(), { views: { front: null, inner: null, door2: null, left: null, right: null } }).views).toEqual([]);
  });

  describe("sizes that somebody typed", () => {
    const real = (d: CabinetDrawing, r: Marks["real"], more: Marks = {}) => findCabinet(d, { ...more, real: r });
    const mm = ({ size, mm: k }: ReturnType<typeof findCabinet>) => [size!.w, size!.h, size!.d].map((v) => v && Math.round(v * k! * 10) / 10);

    it("one of them gives the scale when the file doesn't know it, and it is exactly that size", () => {
      const found = real(fromPdf(), { w: 800 });
      expect([found.mm, drawnCabinet(found)!.geometry.body.width_mm, mm(found).map(Math.round as never)]).toEqual([PDF_SCALE, 800, [800, 2000, 500]]);
      expect(real(fromPdf(), { d: 500.1 }).mm).toBe(15); // 15.004 is 15, but 15.2 is another scale
      expect(real(fromPdf(), { h: 2027 }).mm).toBeCloseTo(15.2, 2);
    });

    it("the frame jumps to two lines that are so far apart: 220 deep is the side without its door", () => {
      const door = [...outline(0, 0, 250, 900), ...line(30, 0, 30, 900)], d = drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 0, door)], { texts: wall().texts });
      const found = real(d, { d: 220 });
      expect([mm(found), found.views.find((v) => v.view === "right")!.body]).toEqual([[600, 900, 220], box(2030, 0, 220, 900)]);
      // a socket in the middle is 220 wide too, and even more exactly: the cabinet ends at the back
      const socket = real({ ...d, lines: [...d.lines, ...at(2000, 0, outline(10, 0, 220.5, 900))] }, { d: 220.5 });
      expect(socket.views.find((v) => v.view === "right")!.body).toEqual(box(2030, 0, 220, 900));
      // no such lines: the number counts, and the frame stays where it is
      const other = real(d, { d: 240 });
      expect([mm(other), other.views.find((v) => v.view === "right")!.body.w]).toEqual([[600, 900, 240], 250]);
      // and where somebody showed the edges, they stay too
      const shown = real(d, { d: 220 }, { bodies: [box(2000, 0, 250, 900)] });
      expect([mm(shown), shown.views.find((v) => v.view === "right")!.body.w]).toEqual([[600, 900, 220], 250]);
    });

    it("far from what is drawn: then the drawing is made smaller, if no dimension of the maker says how big it is", () => {
      expect(mm(real(wall(), { h: 1800 }))).toEqual([1200, 1800, 500]);
      expect(mm(real(wall(), { w: 1200, h: 1800, d: 480 }))).toEqual([1200, 1800, 480]);
      expect(mm(real({ ...wall(), dimensions: [across(0, 600, 0)] }, { h: 1800 }))).toEqual([600, 1800, 250]);
      expect(mm(real(wall(), { w: 620 }))).toEqual([620, 900, 250]); // not far
      // two lines that happen to be 225 apart don't make three sizes right that are all four times too small
      expect(mm(real(wall(line(0, 225, 600, 225)), { w: 150, h: 225, d: 62.5 }))).toEqual([150, 225, 62.5]);
    });

    it("a side that isn't in the file: only the number, never the scale", () => {
      const d = wall([], wall().texts.slice(0, 2));
      expect(real(d, { d: 500 })).toMatchObject({ mm: 1, size: { w: 600, h: 900, d: 500 } });
      expect(real(fromPdf(), { d: 400 }, { views: { left: null, right: null } })).toMatchObject({ mm: null, size: { d: null } });
    });
  });

  it("the panel, with the nuts that are in it, and nuts by hand", () => {
    const loosely = box(1022, 48, 556, 806), found = findCabinet(wall(), { panel: loosely });
    expect([found.panel!.box, found.panel!.nuts.length]).toEqual([loosely, 4]);
    const three = found.panel!.nuts.slice(1);
    expect(findCabinet(wall(), { panel: loosely, nuts: three }).panel).toEqual({ box: loosely, nuts: three });
    expect(findCabinet(wall(), { nuts: [] }).panel).toEqual({ box: box(1025, 50, 550, 800), nuts: [] });
    expect(findCabinet(wall(), { panel: box(1100, 100, 400, 600) }).panel!.nuts).toEqual([]); // none in there
    expect(findCabinet(wall(), { panel: box(100, 100, 400, 600) }).panel!.box.x).toBe(1025); // that is the front: the app looks itself
  });
});

describe("the lines outside of a box", () => {
  const box = { x: 100, y: 200, w: 500, h: 300 };
  it("the ones that are completely inside, or on its edge, are gone; all others stay whole", () => {
    const edge = "M100 200L600 200L600 500L100 500Z", inside = "M150 250L151 251", over = "M90 250L110 250", beside = "M0 0L50 50", around = "M0 0L900 0L900 900Z";
    expect(linesOutside([edge, over, inside, beside, around].join(""), box)).toBe([over, beside, around].join(""));
  });
  it("a bend counts as far as it reaches", () => {
    expect(linesOutside("M150 200A50 50 0 0 1 200 250", box)).toBe(""); // stays below the edge
    expect(linesOutside("M150 210A50 50 0 0 1 250 210", box)).toBe("M150 210A50 50 0 0 1 250 210"); // goes over it in the middle
  });
  it("half a mm doesn't count: a drawing out of a PDF isn't exact", () => {
    expect(linesOutside("M99.6 199.6L600.4 500.4", box)).toBe("");
    for (const d of ["M99.4 300L200 300", "M200 199.4L200 300", "M300 300L600.6 300", "M300 300L300 500.6"]) expect(linesOutside(d, box)).toBe(d);
  });
  it("a picture that this app didn't write stays as it is, and so does an empty one", () => {
    for (const d of ["M110 210h20v20h-20z", "m110 210 L 120 220", "M110 210H120", ""]) expect(linesOutside(d, box)).toBe(d);
  });
});
