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
