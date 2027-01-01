import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { widthEm } from "./sheet";
import {
  addSaved, addSize, addSteel, boxesOf, cleanLine, columnsOf, firstBox, fromSaved, hasThai, isTooLong, linesAfter, lostBySaving, MOST_LINES, pasteLines, ROWS, scaled, setLine, specBlock, specIssues, SPEC_MM, toSaved, withLines,
} from "./specLines";
import type { Cabinet, LayoutCabinet } from "./types";

/** An invented cabinet of this size, and so thick is its steel. */
const cabinet = (w = 800, h = 1200, d = 300, steel_mm: number | undefined = 1.4): Cabinet => {
  const { steel_mm: _, ...geometry } = exampleCabinet().geometry;
  return { ...exampleCabinet(), width_mm: w, height_mm: h, depth_mm: d, geometry: { ...geometry, ...(steel_mm && { steel_mm }) } };
};
const of = (lines?: string[], drawing = cabinet()): LayoutCabinet => ({ drawing, ...(lines && { lines }) });
const TEN = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);

describe("one box is one line", () => {
  it("the app writes the \"- \", so one that somebody typed is taken off", () => {
    expect(["- สี RAL 7032", "-สี RAL 7032", "– สี  RAL 7032 ", "• สี RAL 7032", " -- สี RAL 7032", "- - สี RAL 7032", "สี RAL 7032"].map(cleanLine)).toEqual(Array(7).fill("สี RAL 7032"));
    expect(["", " ", "-", " - ", "RAL-7032", "a\tb"].map(cleanLine)).toEqual(["", "", "", "", "RAL-7032", "a b"]);
  });

  it("a minus belongs to its number", () => {
    expect(["-10 °C", "- -10 °C", "- 10 mm", "-10 to +50 °C"].map(cleanLine)).toEqual(["-10 °C", "-10 °C", "10 mm", "-10 to +50 °C"]);
  });

  it("the first five stand left, the others right. An empty box leaves no gap", () => {
    expect(columnsOf(of(["a", "", "b", " - ", "", "", "c"]))).toEqual([["- a", "- b"], ["- c"]]);
    expect(columnsOf(of(["", "", "", "", "", "c"]))).toEqual([["- c"]]);
    expect([columnsOf(of()), columnsOf(of(["", " "])), columnsOf({})]).toEqual([[], [], []]);
    expect(columnsOf(of([...TEN, "eleven"])).map((c) => c.length)).toEqual([ROWS, ROWS]);
  });

  it("nothing is left in the project when all of them are empty", () => {
    expect(setLine(of(), 2, "b").lines).toEqual(["", "", "b"]);
    expect(setLine(of(["a", "", "b"]), 2, "")).toEqual(of(["a"]));
    expect("lines" in setLine(of(["a"]), 0, "")).toBe(false);
    expect("lines" in withLines(of(TEN), [])).toBe(false);
    expect(boxesOf(of(["a"]))).toEqual(["a", ...Array(MOST_LINES - 1).fill("")]);
    expect(setLine(of(["a"]), 1, " - b ").lines).toEqual(["a", " - b "]); // as somebody types it
  });
});

describe("where they stand", () => {
  it("below each other, with all columns beginning at the top", () => {
    const { w, h, texts } = specBlock([["- a", "- b", "- c"], ["- d"]], { em: 10, row: 15, gap: 20, most: 999 })!, wide = (t: string) => widthEm(t) * 10;
    expect(texts.map((t) => [t.text, t.x, +(t.y - texts[0].y).toFixed(6), t.em])).toEqual([["- a", 0, 0, 10], ["- b", 0, 15, 10], ["- c", 0, 30, 10], ["- d", expect.closeTo(wide("- a") + 20, 6), 0, 10]]);
    expect(w).toBeCloseTo(wide("- a") + 20 + wide("- d"), 6);
    expect([texts[0].y, h]).toEqual([9.6, expect.closeTo(30 + 13, 6)]); // with room for the marks of Thai letters, above and below
  });

  it("a column is as wide as its longest line", () => {
    const { w, texts } = specBlock([["- a", "- a longer one"], ["- d"]], { em: 1, row: 2, gap: 3, most: 99 })!;
    expect([texts[2].x, w]).toEqual([expect.closeTo(widthEm("- a longer one") + 3, 6), expect.closeTo(widthEm("- a longer one") + 3 + widthEm("- d"), 6)]);
  });

  it("none at all: nothing", () => expect([specBlock([], SPEC_MM), specBlock(columnsOf(of(["", ""])), SPEC_MM)]).toEqual([null, null]));

  it("one that is too long gets smaller letters, and only that one", () => {
    const long = "สี ".repeat(60), [a, b] = specBlock(columnsOf(of([long, "short"])), SPEC_MM)!.texts;
    expect(widthEm(a.text) * a.em).toBeCloseTo(SPEC_MM.most, 6);
    expect([a.em < SPEC_MM.em, b.em]).toEqual([true, SPEC_MM.em]);
    expect([isTooLong(long), isTooLong("short"), isTooLong("")]).toEqual([true, false, false]);
    const most = Math.floor((SPEC_MM.most / SPEC_MM.em - widthEm("- ")) / widthEm("a")); // so many letters just fit
    expect([most, most + 1].map((n) => isTooLong("a".repeat(n)))).toEqual([false, true]);
  });

  it("on a smaller sheet all of it is smaller", () => expect(scaled(SPEC_MM, 0.5)).toEqual({ em: 2.1, row: 3.2, gap: 6, most: 92 }));
  it("one Thai letter is enough for all of them", () => expect([["- a"], ["- สี"]].map((c) => hasThai([["- b"], c]))).toEqual([false, true]));
});

describe("the size and the steel are those of the cabinet", () => {
  it("one press writes them into the first empty box", () => {
    expect(addSize(of()).lines).toEqual(["ขนาด 800 × 1200 × 300 mm."]);
    expect(addSteel(addSize(of(["a", "", "", "d"]))).lines).toEqual(["a", "ขนาด 800 × 1200 × 300 mm.", "เหล็กหนา 1.4 mm.", "d"]);
    expect(addSize(of(["a", " - ", "c"])).lines).toEqual(["a", "ขนาด 800 × 1200 × 300 mm.", "c"]); // a "-" alone is no text
  });

  it("the same cabinet: they are there already, or all ten boxes are full", () => {
    for (const lines of [["ขนาด 800 × 1200 × 300 mm."], ["ตู้ 800x1200x300"], ["(800 X 1200 X 300)"], ["800*1200*300 mm"], TEN]) { const c = of(lines); expect(addSize(c), lines[0]).toBe(c); }
    for (const lines of [["1800 × 1200 × 300"], ["800 × 1200 × 3000"], ["800 × 1200 × 300.5"], ["800 × 1200"], ["0.800 × 1200 × 300"]]) expect(addSize(of(lines)).lines, lines[0]).toHaveLength(2);
    for (const lines of [["เหล็กหนา 2 mm."], ["เหล็ก หนา X mm"], TEN]) { const c = of(lines); expect(addSteel(c)).toBe(c); }
  });

  it("nobody knows how thick the steel is: an X, and the list says it", () => {
    const c = addSteel(of(undefined, cabinet(800, 2000, 500, 0)));
    expect(c.lines).toEqual(["เหล็กหนา X mm."]);
    expect(specIssues(c)).toEqual(['the spec line "เหล็กหนา X mm." still has an X in it. Type the number']);
    expect(specIssues(of(["- แผ่นเพลทหนา X.X มม.", "RAX mm", "800 X 1200 X 300 mm", "MAX 5 mm", "X-ray", "หนาX mm"]))).toEqual(
      ["แผ่นเพลทหนา X.X มม.", "หนาX mm"].map((t) => `the spec line "${t}" still has an X in it. Type the number`));
    expect(specIssues(of())).toEqual([]);
  });

  it("another cabinet: only these two change, and all the rest stays as somebody typed it", () => {
    const before = cabinet(), now = { ...of(["ขนาด 800 x 1200 X 300 mm.", "เหล็กหนา 1.4 มม.", "พัดลม 120 × 120 × 38", "แผ่นเพลทหนา 1.4 mm.", "RAL 7032 1200", "x 800 × 1200 × 300, 800*1200*300"]), drawing: cabinet(900, 1400, 400, 1.2) };
    expect(linesAfter(now, before).lines).toEqual(["ขนาด 900 x 1400 X 400 mm.", "เหล็กหนา 1.2 มม.", "พัดลม 120 × 120 × 38", "แผ่นเพลทหนา 1.4 mm.", "RAL 7032 1200", "x 900 × 1400 × 400, 900*1400*400"]);
    expect(linesAfter({ drawing: cabinet() }, before)).toEqual({ drawing: cabinet() });
  });

  it("the steel of the next one isn't known: an X. Known again: its number, also for an X that somebody typed", () => {
    const none = cabinet(800, 2000, 500, 0);
    expect(linesAfter({ ...of(["เหล็กหนา 1.4 mm.", "เหล็กหนา 2 mm."]), drawing: none }, cabinet()).lines).toEqual(["เหล็กหนา X mm.", "เหล็กหนา 2 mm."]);
    expect(linesAfter(of(["เหล็กหนา X mm.", "เหล็กหนา X.X มม."]), none).lines).toEqual(["เหล็กหนา 1.4 mm.", "เหล็กหนา 1.4 มม."]);
  });
});

describe("lines that the team saved for a series", () => {
  const mine = of(["- สี RAL 7032 ", "ขนาด 800 × 1200 × 300 mm.", "", "เหล็กหนา 1.4 mm.", "", "พัดลม 120 × 120 × 38"]), saved = toSaved(mine);

  it("have marks for the size and the steel, each line in its box", () => {
    expect(saved).toEqual(["สี RAL 7032", "ขนาด {W} × {H} × {D} mm.", "", "เหล็กหนา {T} mm.", "", "พัดลม 120 × 120 × 38"]);
    expect([toSaved(of()), toSaved(of(["เหล็กหนา X mm."], cabinet(1, 1, 1, 0)))]).toEqual([[], ["เหล็กหนา {T} mm."]]);
  });

  it("are right for another size", () => {
    expect(fromSaved(saved, cabinet(450, 600, 250, 1.2))).toEqual(["สี RAL 7032", "ขนาด 450 × 600 × 250 mm.", "", "เหล็กหนา 1.2 mm.", "", "พัดลม 120 × 120 × 38"]);
    expect(addSaved(of(undefined, cabinet(450, 600, 250, 0)), saved).lines).toEqual(["สี RAL 7032", "ขนาด 450 × 600 × 250 mm.", "", "เหล็กหนา X mm.", "", "พัดลม 120 × 120 × 38"]);
    expect(addSaved(mine, saved)).toBe(mine); // here they all are
  });

  it("go into empty boxes only: into their own, else the next one of the column, else any", () => {
    expect(addSaved(of(["typed", "", "c"]), ["A", "", "", "D"]).lines).toEqual(["typed", "A", "c", "D"]);
    expect(addSaved(of(["", "", "", "", "typed"]), ["", "", "", "", "E"]).lines).toEqual(["E", "", "", "", "typed"]);
    expect(addSaved(of(["1", "2", "3", "4", "5"]), ["A"]).lines).toEqual(["1", "2", "3", "4", "5", "A"]);
    expect(addSaved(of(["", "", "", "", "", "6", "7", "8", "9", "10"]), ["", "", "", "", "", "F", "G"]).lines).toEqual(["F", "G", "", "", "", "6", "7", "8", "9", "10"]);
    expect(addSaved(of(["", "", "typed"]), ["", "", "C"]).lines).toEqual(["", "", "typed", "C"]); // the next one, not the first one
    expect(addSaved(of(["1", "2", "3", "4", "", "", "7", "8", "9", "10"]), [...Array(9).fill(""), "J"]).lines).toEqual(["1", "2", "3", "4", "", "J", "7", "8", "9", "10"]); // in its own column
    expect(addSaved(of([" - "]), ["- A"]).lines).toEqual(["A"]);
    const full = of(TEN);
    expect(addSaved(full, ["A"])).toBe(full);
    expect(addSaved(of(TEN.slice(0, 9)), ["A", "B"]).lines).toEqual([...TEN.slice(0, 9), "A"]); // one box was left
  });

  it("more than ten, from a newer version: only as many as there are boxes", () => {
    expect(addSaved(of(), [...TEN, "eleven"]).lines).toEqual(TEN);
    expect(lostBySaving(of(TEN), [...TEN, "eleven"])).toEqual([]);
  });

  it("never come twice, however somebody writes them", () => {
    expect(addSaved(of(["- ral 7032", "ขนาด 800x1200x300 mm"]), ["RAL 7032", "ขนาด {W} × {H} × {D} mm.", "RAL 7032.", "new", "new"]).lines).toEqual(["- ral 7032", "ขนาด 800x1200x300 mm", "", "new"]);
    expect(addSaved(of(["1.4"]), ["14"]).lines).toEqual(["1.4", "14"]);
  });

  it("saving others in their place: which ones would be gone", () => {
    expect(lostBySaving(mine, saved)).toEqual([]);
    expect(lostBySaving(of(["สี RAL 7032", "new"]), saved)).toEqual(["ขนาด 800 × 1200 × 300 mm.", "เหล็กหนา 1.4 mm.", "พัดลม 120 × 120 × 38"]);
    expect([lostBySaving(of(), []), lostBySaving(of(TEN), ["", "line 1", "a"])]).toEqual([[], ["a"]]);
  });
});

describe("several lines at once from somewhere else", () => {
  it("the first one goes into this box, the others into the empty ones after it", () => {
    expect(pasteLines(of(["a", "", "c"]), 1, "b", ["- x", " ", "y"])).toEqual({ cabinet: of(["a", "b", "c", "x", "y"]), last: 4, left: 0 });
    expect(pasteLines(of(), 0, "only", [])).toEqual({ cabinet: of(["only"]), last: 0, left: 0 });
  });

  it("says how many had no room", () => {
    expect(pasteLines(of(TEN), 8, "line 9", ["x", "y"])).toEqual({ cabinet: of(TEN), last: 8, left: 2 });
    expect(pasteLines(of(), 8, "9", ["10", "11"])).toMatchObject({ last: 9, left: 1 });
  });
});

it("whoever opens them types where a number is missing, else in the first empty box", () => {
  expect([of(), of(["a", " - ", "c"]), of(["a", "", "เหล็กหนา X mm."]), of(TEN)].map(firstBox)).toEqual([0, 1, 2, 0]);
});

it("more lines than this app can print: a newer version made them", () => {
  expect(specIssues(of([...TEN, "", "twelve", "thirteen"]))).toEqual(["there are 2 more spec lines than this app can print. Open the project with a newer version"]);
  expect(specIssues(of([...TEN, "", " "]))).toEqual([]);
});
