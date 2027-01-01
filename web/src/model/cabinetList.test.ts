import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { lookFor, seriesIn } from "./cabinetList";
import type { Cabinet } from "./types";

const cabinet = (brand: string, model: string, w: number, h: number, d: number): Cabinet => {
  const c = exampleCabinet();
  return { ...c, brand, series: model.replace(/-.*/, ""), model, width_mm: w, height_mm: h, depth_mm: d,
    geometry: { ...c.geometry, panel: { ...c.geometry.panel, width_mm: w - 50, height_mm: h - 95 } } };
};
const all = [
  cabinet("ACME", "EX-13", 800, 1200, 300), cabinet("Bolt", "B-2", 300, 450, 150), cabinet("ACME", "EX-7", 450, 600, 250),
  cabinet("ACME", "EA-7", 450, 600, 250), cabinet("acme", "ex-10", 630, 750, 250),
];
const names = (cs: Cabinet[]) => cs.map((c) => c.model).join(" ");

it("by brand and series, and 7 comes before 13", () => {
  expect(seriesIn(all).map((s) => [s.brand, s.series, names(s.cabinets)])).toEqual([
    ["ACME", "EA", "EA-7"], ["ACME", "EX", "EX-7 ex-10 EX-13"], ["Bolt", "B", "B-2"],
  ]);
  expect(seriesIn([])).toEqual([]);
});

describe("the search looks at the name and at all sizes", () => {
  it.each([
    ["", "EX-13 B-2 EX-7 EA-7 ex-10"], ["ex13", "EX-13"], ["acme 7", "EX-13 EX-7 EA-7 ex-10"], ["bolt", "B-2"],
    ["800", "EX-13"], ["800x1200", "EX-13"], ["800 × 1200 × 300", "EX-13"], ["ex 600", "EX-7"], ["800 mm", "EX-13"],
    ["750", "EX-13 ex-10"], // the panel of the one, the height of the other
    ["12", "EX-13"], ["200", ""], ["2000", ""], ["800 450", ""], ["other", ""], ["๘๐๐", "EX-13"], ["Wall 800", "EX-13"], ["floor", ""],
  ])("%s", (typed, found) => expect(names(lookFor(typed, all))).toBe(found));
});
