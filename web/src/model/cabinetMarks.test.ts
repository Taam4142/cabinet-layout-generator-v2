import { describe, expect, it } from "vitest";
import { across, at, circle, drawing, FRONT, fromPdf, INSIDE, line, nuts, outline, SIDE, title, upright, wall, type Shape } from "./cabinetDrawing.example";
import { findCabinet, type CabinetDrawing, type Marks } from "./cabinetFinder";
import { readLine } from "./cabinetLines";
import { edgeTo, lineAt, nutsAfter, onLines, outlineAt, turnLines, withBody, type Place } from "./cabinetMarks";
import type { Box } from "./geometry";
import type { CabinetView } from "./types";

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const p = (x: number, y: number) => ({ x, y });
const viewOf = (d: CabinetDrawing, name: CabinetView, marks: Marks = {}) => findCabinet(d, marks).views.find((v) => v.view === name)!;
const place = (d: CabinetDrawing): Place => { const view = viewOf(d, "inner"); return { drawing: d, view, lines: view.lines.map(readLine) }; };
const inside = (more: Shape, dimensions: CabinetDrawing["dimensions"] = []) =>
  drawing([...at(0, 0, FRONT), ...at(1000, 0, outline(0, 0, 600, 900), more), ...at(2000, 0, SIDE)], { texts: wall().texts, dimensions });

describe("the line under the mouse", () => {
  const lines = [...line(0, 0, 100, 0), ...line(0, 10, 100, 60), ...circle(300, 300, 50)].map(readLine);
  it.each([
    [50, 2, 0], [50, 33, 1], [50, 20, null], [-4, 0, 0], [-6, 0, null],
    [300, 251, 2], [300, 300, null], // on the bend, and in the middle of the circle
  ])("%i, %i", (x, y, which) => expect(lineAt(lines, p(x, y), 5)?.d ?? null).toBe(which === null ? null : lines[which].d));

  it("the nearest one of several", () => {
    const two = [...line(0, 0, 100, 0), ...line(0, 6, 100, 6)].map(readLine);
    expect([lineAt(two, p(50, 2), 9)?.d, lineAt(two, p(50, 4), 9)?.d]).toEqual(two.map((l) => l.d));
  });
});

describe("an edge of the cabinet jumps to the line under the mouse", () => {
  const body = box(100, 200, 500, 900);
  const lines = [...line(130, 200, 130, 1100), ...line(560, 200, 560, 1100), ...line(100, 240, 600, 240), ...line(100, 1060, 600, 1060),
    ...line(300, 300, 400, 500), ...line(350, 700, 350, 705)].map(readLine);
  it.each([
    ["left", 131, 700, box(130, 200, 470, 900)], ["right", 559, 700, box(100, 200, 460, 900)],
    ["top", 300, 242, box(100, 240, 500, 860)], ["foot", 300, 1059, box(100, 200, 500, 860)],
    ["a sloping line is no edge", 350, 400, null], ["a tiny line is none", 350, 702, null], ["nothing there", 200, 700, null],
  ])("%s", (_what, x, y, want) => expect(edgeTo(lines, body, p(x, y), 5)).toEqual(want));

  it("from a side with its door to the depth without it", () => {
    const door = [...outline(0, 0, 250, 900), ...line(30, 0, 30, 900)], d = drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 0, door)], { texts: wall().texts });
    const side = viewOf(d, "right"), without = edgeTo(side.lines.map(readLine), side.body, p(2032, 500), 5)!;
    const marks = withBody({}, side, without);
    expect([findCabinet(d).size!.d, findCabinet(d, marks).size!.d]).toEqual([250, 220]);
    // the next click takes the place of this one, and an edge in another view comes beside it
    const back = withBody(marks, viewOf(d, "right", marks), side.body);
    expect([back.bodies, findCabinet(d, back).size!.d]).toEqual([[side.body], 250]);
    expect(withBody(marks, viewOf(d, "front"), box(0, 0, 590, 900)).bodies).toHaveLength(2);
  });
});

describe("the panel", () => {
  const bent = [...outline(25, 50, 550, 800), ...outline(27, 52, 546, 796)], panel = box(1025, 50, 550, 800);

  it("a click anywhere in it takes its outline, of a bent edge the outer line", () => {
    for (const [x, y] of [[1300, 450], [1040, 60], [1560, 840]]) expect(outlineAt(place(inside(bent)), p(x, y))).toEqual(panel);
    expect(outlineAt(place(fromPdf()), p(3400 / 15, 1000 / 15))!.w * 15).toBeCloseTo(700, 0);
  });

  it.each([["the gap beside it", 1010], ["outside of the cabinet", 900]])("a click into %s takes nothing", (_what, x) =>
    expect(outlineAt(place(inside(bent)), p(x, 450))).toBeNull());

  it("the maker's dimension counts more than the lines", () => {
    // only the inner line of the bent edge is long enough to be seen; the maker measured to the outer one
    const d = inside(outline(30, 55, 540, 790), [across(1025, 1575, 40), upright(50, 850, 1015), upright(50, 65, 1015)]);
    expect(outlineAt(place(d), p(1300, 450))).toEqual(panel);
    expect(onLines(place(d), box(1034, 62, 530, 780), 12)).toEqual(panel); // and not the 15 mm down to the nut
  });

  it("a box by hand jumps to the lines beside it, and stays where there are none", () => {
    expect(onLines(place(inside(bent)), box(1019, 57, 560, 788), 10)).toEqual(panel);
    expect(onLines(place(inside(bent)), box(1100, 200, 300, 400), 10)).toEqual(box(1100, 200, 300, 400));
    expect(onLines(place(inside(bent)), box(1019, 200, 560, 400), 10)).toEqual(box(1025, 200, 550, 400));
    expect(onLines(place(wall()), box(1022, 57, 5, 788), 10)).toEqual(box(1022, 57, 5, 788)); // both sides on the same line: no
  });
});

describe("nuts", () => {
  const d = inside([...outline(25, 50, 550, 800), ...nuts([45, 555], [65, 835]), ...circle(300, 450, 20)]);
  const { lines, view: { body } } = place(d), four = findCabinet(d).panel!.nuts, click = (x: number, y: number) => nutsAfter(four, lines, body, 1, p(x, y));

  it("a click takes one off or adds one, also a bigger one", () => {
    expect(click(1045, 65)).toEqual(four.filter((n) => n.x !== 1045 || n.y !== 65));
    expect(click(1300, 450)).toEqual([...four, { x: 1300, y: 450, d: 40 }]);
  });
  it("beside of anything round nothing happens", () => expect(click(1200, 450)).toBeNull());
});

describe("lines", () => {
  const over = line(-80, 300, 0, 300)[0], far = line(700, 1200, 800, 1200)[0], louvre = Array.from({ length: 40 }, (_, i) => line(240, 60 + i, 330, 60 + i)).flat();
  const d = wall([over, far, ...louvre]);
  const click = (marks: Marks, ...picked: string[]) => turnLines(marks, picked.map(readLine), findCabinet(d, marks).views);
  const on = (marks: Marks, l: string) => viewOf(d, "front", marks).lines.includes(l);

  it("one click takes a line out, the next one puts it back", () => {
    const out = click({}, over), back = click(out, over);
    expect([on({}, over), on(out, over), on(back, over)]).toEqual([true, false, true]);
    expect([...click(back, over).lines!]).toEqual([[over, false]]);
  });

  it("what the app left out comes in: it took the louvre for a logo", () => {
    expect(on({}, louvre[0])).toBe(false);
    const all = click({}, ...louvre);
    expect(louvre.every((l) => on(all, l))).toBe(true);
    expect([...click(all, ...louvre).lines!.values()]).toEqual(louvre.map(() => false));
  });

  it("one outside of all views goes out at once: it can only be in the way", () => {
    expect([...click({}, far).lines!]).toEqual([[far, false]]);
    expect([...click(click({}, far), far).lines!]).toEqual([[far, true]]);
  });

  it("the other marks stay", () => expect(click({ turned: true, panel: box(0, 0, 1, 1) }, over)).toMatchObject({ turned: true, panel: box(0, 0, 1, 1) }));
});

it("the titles of the example are where its views are", () => { // the tests above count on it
  expect(wall().texts).toEqual([title("Front view", 300, 960), title("Inside view", 1300, 960), title("Side view", 2125, 960)]);
});
