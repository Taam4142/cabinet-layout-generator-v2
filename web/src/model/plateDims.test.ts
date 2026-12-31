import { describe, expect, it } from "vitest";
import { composePageSvg } from "../render/page";
import { contentHeight, contentLeft, contentWidth, NOTE_AT_MM, renderPlateBody, renderToSvg } from "../render/toSvg";
import { newCustomPart } from "./confirm";
import { addDuct, addElement, updateDuct } from "./edit";
import { newModel } from "./factory";
import { resizePlate } from "./plate";
import { dimSize, plateDims, PLATE_DIMS_BELOW_MM, PLATE_DIMS_LEFT_MM } from "./plateDims";
import { rowDims } from "./rows";
import type { LayoutModel, Library } from "./types";

const plate = (width_mm: number, height_mm: number): LayoutModel => ({ ...resizePlate(newModel("T"), { width_mm, height_mm }), ducts: [] });
const LIB: Library = { box: newCustomPart("box") };
/** 540 × 1040 with one row of 200 mm, 100 mm from the top. */
const withRow = (m = plate(540, 1040)) => [60, 300].reduce((all, y_mm) => { const d = addDuct(all, "horizontal"); return updateDuct(d.model, d.id, { y_mm, width_mm: 40 }); }, m);

describe("the size of the plate", () => {
  const [height, width] = plateDims(plate(540, 1040));

  it("its height at the left, its width below, each between two thin lines that start at the plate", () => {
    expect([height.value, width.value]).toEqual([1040, 540]);
    expect(height.lines).toEqual([{ x1: 0, y1: 0, x2: -28, y2: 0 }, { x1: 0, y1: 1040, x2: -28, y2: 1040 }, { x1: -24, y1: 0, x2: -24, y2: 1040 }]);
    expect(width.lines).toEqual([{ x1: 0, y1: 1040, x2: 0, y2: 1068 }, { x1: 540, y1: 1040, x2: 540, y2: 1068 }, { x1: 0, y1: 1064, x2: 540, y2: 1064 }]);
  });

  it("arrows at both ends point outwards; the numbers are in the middle, the height reads from bottom to top", () => {
    expect(height.tips).toEqual([{ x: -24, y: 0, dx: 0, dy: 1 }, { x: -24, y: 1040, dx: 0, dy: -1 }]);
    expect(width.tips).toEqual([{ x: 0, y: 1064, dx: 1, dy: 0 }, { x: 540, y: 1064, dx: -1, dy: 0 }]);
    expect([height.text, width.text]).toEqual([{ x: -28, y: 520, turn: -90 }, { x: 270, y: 1060, turn: 0 }]);
  });

  it("everything is inside of the room that is kept for it, letters of 16 mm too", () => {
    expect(-28 - 16).toBeGreaterThan(-PLATE_DIMS_LEFT_MM);
    expect(28).toBeLessThan(PLATE_DIMS_BELOW_MM);
    expect(1060 - 16).toBeGreaterThan(1040); // DXF letters are 16 mm high, and don't touch the plate
  });

  it("a plate with a wrong size has none: it is in the list of mistakes", () => {
    for (const [w, h] of [[0, 1500], [700, 0], [-5, 1500], [0, 0]]) {
      expect(plateDims(plate(w, h))).toEqual([]);
      expect(composePageSvg(plate(w, h), {}, "A3").svg).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("on the drawings", () => {
  /** The two numbers with where they stand, out of an SVG. */
  const sizes = (svg: string) => [...svg.matchAll(/<g data-id="plate" data-layer="TEXT">.*?<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)" text-anchor="middle"( transform="rotate\(-90 [-\d. ]+\)")?>([\d.]+)</g)].map((m) => [m[5], !!m[4], Number(m[3])]);

  it("SVG, PDF and PNG have both, with one or two decimals only when somebody typed them", () => {
    for (const paper of ["A3", "A4"] as const) expect(sizes(composePageSvg(plate(540, 1040), {}, paper).svg)).toEqual([["1040", true, 16], ["540", false, 16]]);
    expect(sizes(renderToSvg(plate(540.5, 1040.25), {}))).toEqual([["1040.25", true, 16], ["540.5", false, 16]]);
    expect(sizes(renderToSvg(plate(540.3333, 1040.001), {})).map(([text]) => text)).toEqual(["1040", "540.33"]);
  });

  it("every arrow is 7 mm long and 4 mm wide, its tip is where the measure ends", () => {
    const arrows = [...renderToSvg(withRow(), {}).matchAll(/<path d="M([-\d. ]+) L([-\d. ]+) L([-\d. ]+) Z" fill="#333"/g)].map((a) => a.slice(1).map((p) => p.split(" ").map(Number)));
    const shapes = arrows.map(([[x, y], a, b]) => ({ tip: [x, y], back: [(a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y], wide: Math.hypot(a[0] - b[0], a[1] - b[1]) }));
    expect(shapes).toEqual([
      { tip: [580, 100], back: [0, 7], wide: 4 }, { tip: [580, 300], back: [0, -7], wide: 4 }, // the row
      { tip: [-24, 0], back: [0, 7], wide: 4 }, { tip: [-24, 1040], back: [0, -7], wide: 4 }, // the height
      { tip: [0, 1064], back: [7, 0], wide: 4 }, { tip: [540, 1064], back: [-7, 0], wide: 4 }, // the width
    ]);
  });

  it("the drawing has room for them, and starts at 0", () => {
    const rows = withRow();
    expect([contentWidth(plate(540, 1040)), contentWidth(rows), contentHeight(rows, {})]).toEqual([46 + 540, 46 + 540 + 90, 1040 + 30]);
    const svg = renderToSvg(rows, {});
    expect(svg).toContain(`viewBox="0 0 676 1070"`);
    expect(svg).toContain(`<g transform="translate(46 0)"><rect x="0" y="0" width="540" height="1040"`);
    const [, x, y, k] = /<g transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)">/.exec(composePageSvg(rows, {}, "A3").svg)!.map(Number);
    expect(x - 46 * k + (676 * k) / 2).toBeCloseTo(210, 1); // all of it in the middle of the paper
    expect(y + (1070 * k) / 2).toBeCloseTo((14.83 + 258.49) / 2, 1);
  });

  it("the note about dashes is under the width, not on it", () => {
    const m = addElement(plate(540, 1040), "box", LIB, 100, 100).model, svg = renderToSvg(m, LIB);
    const [, y, em] = /<text x="0" y="([\d.]+)" font-size="([\d.]+)" data-layer="TEXT">DASHED/.exec(svg)!.map(Number);
    expect(y - em * 0.716).toBeGreaterThan(1040 + 28);
    expect(y).toBeLessThan(contentHeight(m, LIB));
    expect(NOTE_AT_MM).toBe(45);
  });

  it("not on the sheet that shows the cabinet: there the cabinet has its own sizes", () => {
    expect(renderPlateBody(plate(540, 1040), {}, { margins: false })).not.toContain(`data-id="plate"`);
  });
});

describe("on a sheet with an exact scale", () => {
  it("larger than 1:5 everything beside the plate is as large on the paper as at 1:5, and smaller scales are as before", () => {
    expect([2, 5, 8, 20].map(dimSize)).toEqual([0.4, 1, 1, 1]);
    const [height] = plateDims(plate(400, 460), dimSize(2));
    expect([height.lines[2].x1, height.text.x]).toEqual([-9.6, expect.closeTo(-11.2, 9)]);
    expect([contentLeft(2), contentLeft(5), contentLeft()]).toEqual([expect.closeTo(18.4, 9), 46, 46]);
    const svg = renderToSvg(plate(400, 460), {}, { n: 2 });
    expect(svg).toContain(`viewBox="0 0 418.4 472"`);
    expect(svg).toMatch(/font-size="6.4" text-anchor="middle">400</);
  });

  it("that is true for the row heights and the note too, and nothing moves on the plate", () => {
    const m = addElement(withRow(), "box", LIB, 100, 200).model, [five, two] = [5, 2].map((n) => renderToSvg(m, LIB, { n }));
    /** Everything beside the plate: where it is, seen from the edge of the plate, and how large. */
    const beside = (svg: string) => [...svg.slice(svg.indexOf(`<g data-layer="TEXT"><line`)).matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"/g)].map((t) => t.slice(1).map(Number));
    const [row, height, width, note] = beside(five), [row2, height2, width2, note2] = beside(two);
    expect([row, height, width, note]).toEqual([[592, expect.closeTo(205.73, 2), 16], [-28, 520, 16], [270, 1060, 16], [0, expect.closeTo(1090.73, 2), 16]]);
    expect([row2, height2, width2, note2]).toEqual([[560.8, expect.closeTo(202.29, 2), 6.4], [-11.2, 520, 6.4], [270, 1048, 6.4], [0, expect.closeTo(1060.29, 2), 6.4]]);
    expect(two).toContain(`viewBox="0 0 594.4 1064"`); // 18.4 + 540 + 36, and 1040 + 12 + 12
    expect(two).toContain(`<g transform="translate(18.4 0)">`);
    expect(rowDims(m, 0.4)[0]).toMatchObject({ plateRightX: 540, dimX: 556, extEndX: 559.2, textX: 560.8, topY: 100, bottomY: 300 });
    const onPlate = (svg: string) => svg.slice(svg.indexOf(`<rect x="0" y="0"`), svg.indexOf(`<g data-layer="TEXT"><line`)).replace(/(stroke-width|stroke-dasharray)="[^"]*"/g, "");
    expect(onPlate(two)).toBe(onPlate(five));
  });
});
