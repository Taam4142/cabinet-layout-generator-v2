import { describe, expect, it } from "vitest";
import { across, at, circle, drawing, FRONT, fromPdf, INSIDE, line, nuts, outline, SIDE, title, upright, wall, type Shape } from "./cabinetDrawing.example";
import { findCabinet, type CabinetDrawing, type Marks } from "./cabinetFinder";
import { readLine } from "./cabinetLines";
import { edgeTo, lineAt, mark, nutsAfter, onLines, outlineAt, toMark, turnLines, turnSides, withBody, without, type Place, type Tool } from "./cabinetMarks";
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

  it("between the panel and a frame round it is nothing", () => {
    const framed = place(inside([...outline(10, 10, 580, 880), ...bent]));
    expect([outlineAt(framed, p(1018, 450)), outlineAt(framed, p(1300, 30)), outlineAt(framed, p(1300, 450))]).toEqual([null, null, panel]);
  });

  it("the cabinet itself is no panel, also under its roof", () => {
    for (const more of [[], outline(0, 0, 600, 40), circle(300, 60, 12)]) expect(outlineAt(place(inside(more)), p(1300, 450))).toBeNull();
  });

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

  it("a finger reaches further, but never from the panel to the edge of the cabinet", () => {
    const whole = across(1000, 1600, 20), high = upright(0, 900, 1590), drawn = box(1060, 60, 480, 780);
    expect(onLines(place(inside([], [whole, high])), drawn, 70)).toEqual(drawn); // no line, and only the maker's dimension of the cabinet
    expect(onLines(place(inside(bent, [whole, high, across(1000, 1575, 30)])), drawn, 70)).toEqual(panel);
    expect(onLines(place(inside(bent)), box(1005, 5, 590, 890), 70)).toEqual(panel); // nearer to the cabinet, but that can't be meant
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

describe("one tool after the other", () => {
  const untitled = drawing(wall().lines), noInside = wall([], wall().texts.filter((t) => t.text !== "Inside view"));
  const twoSides = drawing([...at(500, 0, wall().lines), ...at(100, 0, SIDE)]);
  const scene = (d: CabinetDrawing, marks: Marks = {}) => ({ drawing: d, lines: d.lines.map(readLine), marks, found: findCabinet(d, marks) });
  /** What the marks are after it, or what it says. */
  const after = (d: CabinetDrawing, tool: Tool, where: Box | ReturnType<typeof p>, marks: Marks = {}) => mark(tool, where, scene(d, marks), 10);
  const names = (d: CabinetDrawing, marks: Marks) => findCabinet(d, marks).views.map((v) => v.view).sort().join(" ");

  it("a box round the view that the app didn't find, then a click into the panel", () => {
    expect(names(noInside, {})).toBe("front right");
    const marks = after(noInside, "inner", box(990, -10, 620, 920)) as Marks;
    expect(names(noInside, marks)).toBe("front inner right");
    expect(after(noInside, "panel", p(1300, 450), marks)).toEqual({ ...marks, panel: box(1025, 50, 550, 800) });
  });

  it("a side is the right or the left one by its place, else the one that was said", () => {
    const at = (tool: Tool) => Object.keys((after(untitled, tool, box(1990, -10, 270, 920)) as Marks).views!);
    expect([at("side"), at("left")]).toEqual([["right"], ["left"]]);
    expect(Object.keys((after(twoSides, "side", box(90, -10, 270, 920)) as Marks).views!)).toEqual(["left"]);
  });

  it("the other marks stay", () => {
    const before: Marks = { real: { w: 600 }, views: { door2: null } };
    expect(after(wall(), "front", box(-10, -10, 620, 920), before)).toEqual({ ...before, views: { door2: null, front: box(-10, -10, 620, 920) } });
  });

  it("an edge, a nut and a line", () => {
    expect((after(wall(), "edges", p(1003, 300)) as Marks).bodies).toEqual([box(1000, 0, 600, 900)]);
    const shorter = wall(line(0, 60, 600, 60));
    expect((after(shorter, "edges", p(300, 57)) as Marks).bodies).toEqual([box(0, 60, 600, 840)]);
    expect((after(wall(), "nuts", p(1045, 65)) as Marks).nuts).toHaveLength(3);
    expect((after(wall(), "lines", p(600, 100)) as Marks).lines!.size).toBe(1);
    const all = after(wall(), "lines", box(1990, -10, 270, 920)) as Marks;
    expect(names(wall(), all)).toBe("front inner"); // the whole side is out
  });

  it.each<[string, CabinetDrawing, Tool, Box | ReturnType<typeof p>, RegExp]>([
    ["a click instead of a box", wall(), "inner", p(1300, 450), /drag to the other corner/], ["a box round nothing", wall(), "inner", box(3000, 0, 50, 50), /nothing in this box/],
    ["the panel before the inside", noInside, "panel", p(1300, 450), /^Mark the inside view first/], ["the panel in the wrong view", wall(), "panel", p(300, 450), /not in the inside view/],
    ["a click beside the panel", wall(), "panel", p(1010, 450), /Draw a box along the edges/],
    ["a nut before the panel", noInside, "nuts", p(1300, 450), /^Mark the panel first/], ["no nut", wall(), "nuts", p(1300, 450), /nothing round/], ["the lock on the front", wall(), "nuts", p(40, 100), /nothing round/],
    ["a screw beside the panel", wall(at(1000, 0, nuts([12], [450]))), "nuts", p(1012, 450), /nothing round/],
    ["an edge in the empty space", wall(), "edges", p(800, 450), /no view here/], ["an edge in the middle", wall(), "edges", p(300, 450), /no straight line/],
    ["no line", wall(), "lines", p(300, 450), /no line here/], ["a box with half a line", wall(), "lines", box(590, 400, 20, 20), /completely in this box/],
  ])("%s: says why it means nothing", (_what, d, tool, where, says) => expect(after(d, tool, where)).toMatch(says));

  it("a cabinet without a view of the inside: the panel is shown on the front", () => {
    const none = without("inner", scene(noInside));
    expect(after(noInside, "panel", box(25, 50, 550, 800), none)).toEqual({ ...none, panel: box(25, 50, 550, 800) });
    expect(after(noInside, "panel", p(1300, 450), none)).toMatch(/not in the front view/);
  });

  it("there is none in this file: the app doesn't take the same drawing for the other side", () => {
    expect(names(wall(), without("right", scene(wall())))).toBe("front inner");
    expect(names(wall(), without("side", scene(wall())))).toBe("front inner");
    expect([names(twoSides, {}), names(twoSides, without("right", scene(twoSides)))]).toEqual(["front inner left right", "front inner left"]);
  });

  it("what is next: view after view, then the panel", () => {
    const next = (d: CabinetDrawing, marks: Marks = {}) => toMark(scene(d, marks));
    expect([next(wall()), next(noInside), next(noInside, without("inner", scene(noInside)))]).toEqual([null, "inner", null]);
    expect([next(drawing(line(0, 0, 9, 0))), next(wall(), { views: { front: null } }), next(wall(), { views: { left: null, right: null } })]).toEqual(["front", null, null]);
    const marks = after(noInside, "inner", box(-10, -10, 620, 920)) as Marks; // the wrong one: the front has no panel
    expect(next(noInside, marks)).toBe("front");
    const noPanel = drawing([...at(0, 0, FRONT), ...at(1000, 0, FRONT), ...at(2000, 0, SIDE)], { texts: wall().texts });
    expect(next(noPanel)).toBe("panel");
  });

  it("the side view shows the other side, found or marked, and back again", () => {
    const marked = after(untitled, "side", box(1990, -10, 270, 920)) as Marks;
    for (const marks of [{}, marked]) {
      expect(names(untitled, turnSides(marks))).toBe("front inner left");
      expect(names(untitled, turnSides(turnSides(marks)))).toBe("front inner right");
    }
  });
});

it("the titles of the example are where its views are", () => { // the tests above count on it
  expect(wall().texts).toEqual([title("Front view", 300, 960), title("Inside view", 1300, 960), title("Side view", 2125, 960)]);
});
