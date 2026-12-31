import { describe, it, expect } from "vitest";
import { composePageSvg, composeBomPagesSvg } from "./page";
import { newModel } from "../model/factory";
import { needsPdfFont } from "../export/pdfText";

describe("page SVG font", () => {
  it("is Arial, the house font; the PDF export asks for the bundled font only when a text needs it", () => {
    for (const [name, needed] of [["แบบแปลนตู้ RTU - type 2", true], ["RTU FLOOR TYPE 4", false]] as const) {
      const pages = [composePageSvg(newModel(name), {}, "A3").svg, ...composeBomPagesSvg(newModel(name), {}, "A3").svgs];
      for (const svg of pages) {
        expect(svg).toContain(`font-family="Arial, Helvetica, sans-serif"`);
        expect(svg).toContain(`>${name}</text>`);
        expect(needsPdfFont(svg)).toBe(needed);
      }
    }
  });
});

describe("the scale on the sheet", () => {
  it("the drawing is as big as the paper allows, so the cell says NOT TO SCALE", () => {
    for (const [paper, k] of [["A3", 1], ["A4", 297 / 420]] as const) {
      const { svg } = composePageSvg(newModel("T", "tall_floor"), {}, paper); // 700 x 1500 mm
      const [, em] = /font-size="([\d.]+)"[^>]*>NOT TO SCALE</.exec(svg)!;
      expect("NOT TO SCALE".length * 0.68 * Number(em)).toBeLessThan(30.36 * k); // it fits the cell
      expect(svg).not.toMatch(/>1:\d/);
    }
    const [, scale] = /scale\(([\d.]+)\)/.exec(composePageSvg(newModel("T", "tall_floor"), {}, "A3").svg)!;
    expect(1 / Number(scale)).toBeCloseTo((1500 + 30) / 243.66, 3); // the plate and its width under it
  });
});
