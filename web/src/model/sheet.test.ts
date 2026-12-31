import { describe, it, expect } from "vitest";
import { fitCell, sheetSpec, tooLong, widthEm, zoneCounts, SHEET } from "./sheet";
import cases from "./fitCell.cases.json";
import type { ProjectMeta } from "./types";

const P: ProjectMeta = {
  id: "p", name: "RTU-FLOOR-TYPE 4", panel_tag: "", rev: "A",
  title2: "CABINET LAYOUT", project_no: "EE-NEX2025010", drawing_no: "EE-NEX2025010-XX",
  sheet_no: "4 OF 26", date: "19-AUG-2025", rev_desc: "ISSUED FOR APPROVAL",
  by: "PS", chk: "SI", eng: "SI", appr: "", client: "", designer: "",
};

// A3 landscape (the house template's native size)
const spec = () => sheetSpec(420, 297, P, "1:10");

describe("zoneCounts", () => {
  it("is the template's fixed 10 × 6 grid", () => {
    expect(zoneCounts()).toEqual({ cols: 10, rows: 6 });
  });
});

describe("sheetSpec — measured 1:1 from Template.dxf", () => {
  it("inner frame and band sit at the measured template positions", () => {
    const s = spec();
    expect(s.inner.x).toBeCloseTo(4.99, 2);
    expect(s.inner.y).toBeCloseTo(4.83, 2);
    expect(s.inner.x + s.inner.w).toBeCloseTo(415.01, 2);
    // the inner frame bottom IS the band top; band runs to the paper edge
    expect(s.inner.y + s.inner.h).toBeCloseTo(297 - SHEET.band_mm, 2);
  });

  it("draw area keeps the ≥10mm pad inside the frame, above the band", () => {
    const s = spec();
    expect(s.drawArea.x - s.inner.x).toBeGreaterThanOrEqual(10);
    expect(s.drawArea.y - s.inner.y).toBeGreaterThanOrEqual(10);
    expect(s.inner.x + s.inner.w - (s.drawArea.x + s.drawArea.w)).toBeGreaterThanOrEqual(10);
    expect(s.inner.y + s.inner.h - (s.drawArea.y + s.drawArea.h)).toBeGreaterThanOrEqual(10);
  });

  it("prints every field where the template has it", () => {
    const texts = spec().texts.map((t) => t.text);
    for (const expected of [
      "RTU-FLOOR-TYPE 4", "CABINET LAYOUT",                       // TITLE lines
      "EE-NEX2025010", "EE-NEX2025010-XX", "4 OF 26", "A",        // bottom cells
      "1:10",                                                     // computed scale
      "19-AUG-2025", "ISSUED FOR APPROVAL", "PS", "SI",           // newest revision row (incl. initials)
      "SCALE", "PROJECT NO.", "DRAWING NO.", "SHEET", "REV.",     // cell labels
      "REFERENCE DRAWING NO.", "DESCRIPTION", "REMARK", "DESIGNER:", "CLIENT:", "TITLE:",
      "BY", "CHK", "ENG", "APPR",                                 // revision-table header columns
    ]) expect(texts, expected).toContain(expected);
  });

  it("zone numbers top only; letters on BOTH sides (like the template)", () => {
    const texts = spec().texts;
    expect(texts.filter((t) => t.text === "7")).toHaveLength(1);   // top only
    expect(texts.filter((t) => t.text === "F")).toHaveLength(2);   // left + right
    expect(texts.filter((t) => t.text === "10")).toHaveLength(1);
  });

  it("initials live IN the revision row (no separate initials block); empties dash", () => {
    const s = sheetSpec(420, 297, { id: "p", name: "X", panel_tag: "", rev: "A" }, "1:10");
    const texts = s.texts.map((t) => t.text);
    expect(texts).not.toContain("undefined");
    expect(texts.filter((t) => t === "-").length).toBeGreaterThanOrEqual(4); // BY/CHK/ENG/APPR dashes
  });

  it("measured CAP heights print true-size (SVG em = cap / 0.716)", () => {
    const s = spec();
    const cap = (txt: string) => s.texts.find((t) => t.text === txt)!.h * 0.716;
    expect(cap("SCALE")).toBeCloseTo(1.28, 2);        // labels
    expect(cap("EE-NEX2025010")).toBeCloseTo(2.13, 2); // bottom cell values
    expect(cap("7")).toBeCloseTo(2.56, 2);             // zone numbers
    expect(cap("RTU-FLOOR-TYPE 4")).toBeCloseTo(1.88, 2); // title
  });

  it("scales proportionally to A4 landscape", () => {
    const s = sheetSpec(297, 210, P, "1:10");
    expect(s.inner.x).toBeCloseTo(4.99 * 297 / 420, 2);
    expect(s.inner.y + s.inner.h).toBeCloseTo(210 - SHEET.band_mm * 210 / 297, 1);
  });

  it("all geometry stays on the page", () => {
    const s = spec();
    for (const l of s.lines) {
      for (const v of [l.x1, l.x2]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(420); }
      for (const v of [l.y1, l.y2]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(297); }
    }
  });
});

describe("long texts in the title block", () => {
  const LONG = "PROVINCIAL WATERWORKS AUTHORITY, REGION 10 (NAKHON SAWAN), WATER DISTRIBUTION IMPROVEMENT PHASE 2";
  const cap = (h: number) => h * 0.716;

  it.each(cases)("$text: the same in the DXF (service/test_build.py reads these cases too)", ({ text, width, h, two, lines, fits }) => {
    const fit = fitCell(text, width, h, two);
    expect(fit.lines).toEqual(lines);
    expect(fit.h).toBeCloseTo(fits, 4);
  });

  it("no field runs over the lines of its cell, and every word is printed", () => {
    const p: ProjectMeta = { ...P, name: LONG, title2: "", rev: LONG, date: LONG, rev_desc: LONG, by: LONG, chk: LONG, eng: LONG, appr: LONG,
      client: LONG, designer: LONG, project_no: LONG, drawing_no: LONG, sheet_no: LONG };
    const s = sheetSpec(420, 297, p, "NOT TO SCALE");
    const inBand = s.texts.filter((t) => t.y > 270 && LONG.includes(t.text) && t.text.length > 10);
    for (const t of inBand) {
      const w = widthEm(t.text) * t.h, from = t.anchor === "middle" ? t.x - w / 2 : t.x;
      const edges = s.lines.filter((l) => l.x1 === l.x2 && l.y1 < t.y && t.y < l.y2).map((l) => l.x1).sort((a, b) => a - b);
      const cell = edges.filter((x) => x <= t.x).pop()!, next = edges.find((x) => x > t.x)!;
      expect(from, `${t.text} at ${t.y}`).toBeGreaterThan(cell);
      expect(from + w, `${t.text} at ${t.y}`).toBeLessThan(next);
    }
    expect(inBand.map((t) => t.text).join(" ").match(/PROVINCIAL/g)).toHaveLength(14); // 13 fields, the revision twice
    expect(inBand.map((t) => t.text).join(" ").match(/PHASE 2/g)).toHaveLength(14);
  });

  it("two lines where there is room: client, designer, and the name when there is no second title line", () => {
    const at = (p: Partial<ProjectMeta>, first: string) => {
      const texts = sheetSpec(420, 297, { ...P, ...p }, "1:10").texts;
      return texts.filter((t) => t.text && first.includes(t.text) && t.text.length > 10);
    };
    const NAME = "RTU-07 PUMP STATION NORTH, OUTDOOR CABINET WITH SUN ROOF";
    expect(at({ client: NAME }, NAME)).toHaveLength(2);
    expect(cap(at({ client: NAME }, NAME)[0].h)).toBeCloseTo(1.65, 2); // full size
    expect(at({ name: NAME, title2: "" }, NAME).map((t) => t.y)).toEqual([283.5, 286.5]);
    const beside = at({ name: NAME }, NAME); // "CABINET LAYOUT" has the second line
    expect(beside).toHaveLength(1);
    expect(cap(beside[0].h)).toBeLessThan(1.88);
  });

  it("a short text stays exactly where and as big as it was", () => {
    const s = spec();
    expect(s.texts.find((t) => t.text === "19-AUG-2025")).toMatchObject({ y: 292.01, h: 1.02 / 0.716 });
    expect(s.texts.find((t) => t.text === "RTU-FLOOR-TYPE 4")).toMatchObject({ y: 282.94, h: 1.88 / 0.716 });
  });

  it("names the fields that get too small to read, each once", () => {
    expect(tooLong(P)).toEqual([]);
    expect(tooLong({ ...P, by: "NATCHANON", rev: "A - FOR APPROVAL" }).map((c) => c.name)).toEqual(["Rev", "By"]);
    expect(tooLong({ ...P, by: "NATCHANON" })[0].mm).toBeCloseTo(0.56, 2);
  });
});

describe("the REMARK cell", () => {
  const remark = (text: string, w = 420, h = 297) => {
    const before = new Set(sheetSpec(w, h, P, "1:8").texts.map((t) => t.text));
    return sheetSpec(w, h, P, "1:8", text).texts.filter((t) => !before.has(t.text));
  };

  it("holds one line on the sheet with the cabinet, and is empty on all others", () => {
    expect(remark("CABINET DRAWING: ACME EX-13")).toEqual([{ x: expect.closeTo(111.99, 2), y: 279, text: "CABINET DRAWING: ACME EX-13", h: expect.closeTo(2.8, 1), anchor: "start" }]);
    expect(remark("")).toEqual([]);
  });

  it("a long one gets two lines, then smaller letters, and never leaves the cell", () => {
    const words = "CABINET DRAWING: " + "VERY LONG NAME OF A MAKER ".repeat(4) + "EX-13 / 600 X 900 X 250";
    for (const text of ["CABINET DRAWING: A MAKER WITH A LONG NAME EX-13-SPECIAL", words]) for (const [w, h] of [[420, 297], [297, 210]]) {
      const k = w / 420, lines = remark(text, w, h);
      expect(lines.map((t) => t.text).join(" ")).toBe(text.trim());
      expect(lines).toHaveLength(2);
      expect(lines[1].y - lines[0].y).toBeGreaterThan(1.2 * lines[0].h);
      if (text !== words) expect(lines[0].h / k).toBeCloseTo(2.79, 2); // two lines, so the letters keep their size
      for (const t of lines) {
        expect(t.x + widthEm(t.text) * t.h).toBeLessThan(187.09 * k);
        expect(t.y).toBeLessThan(297 * k);
      }
    }
  });
});
