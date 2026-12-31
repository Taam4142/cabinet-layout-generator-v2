import { describe, expect, it } from "vitest";
import { areaOf, cutOut, mirrorLine, readLine, readLines } from "./cabinetLines";
import { circle, rect } from "./cabinetSymbols";

describe("a line in a mirror", () => {
  it("counts from the other side, and a bend goes round the other way", () => {
    expect(mirrorLine("M10 5L30 5L30 20Z", 100)).toBe("M90 5L70 5L70 20Z");
    expect(mirrorLine("M50 0A20 20 0 0 1 70 20", 100)).toBe("M50 0A20 20 0 0 0 30 20");
    expect(mirrorLine("M-3 1L3 1", 0)).toBe("M3 1L-3 1"); // at 0: what sticks out at the left does so at the right
    expect(mirrorLine("M0 0L0 5", 0)).toBe("M0 0L0 5"); // never "-0"
  });

  it("a bend stays a bend with the same size, wherever it is", () => {
    const d = "M63.5 87.04A13.5 13.5 0 0 0 50 73.54A13.5 13.5 0 0 0 36.5 87.04A13.5 13.5 0 0 0 50 100.54A13.5 13.5 0 0 0 63.5 87.04Z", { box, points } = readLine(mirrorLine(d, 800));
    expect(box).toEqual({ x: expect.closeTo(736.5, 2), y: expect.closeTo(73.54, 2), w: expect.closeTo(27, 2), h: expect.closeTo(27, 2) });
    for (const p of points) expect(Math.hypot(p.x - 750, p.y - 87.04)).toBeCloseTo(13.5, 2);
  });

  it("a bend with the radius 0, as real drawings have: nothing after it is lost", () => {
    const d = "M169 1117A69 69 0 0 1 100 1048A0 0 0 0 0 100 1048ZM100 100A100 100 0 0 1 200 200L262.5 300", back = mirrorLine(mirrorLine(d, 800), 800);
    expect(mirrorLine(d, 800)).toBe("M631 1117A69 69 0 0 0 700 1048A0 0 0 0 1 700 1048ZM700 100A100 100 0 0 0 600 200L537.5 300");
    expect(back).toBe(d);
    expect(readLines(mirrorLine(d, 800))).toHaveLength(2);
  });

  it("only what this app writes can be read", () => {
    expect(readLines("M0 0L5 0M1 1L2 2").map((l) => l.d)).toEqual(["M0 0L5 0", "M1 1L2 2"]);
    expect([readLines("M0 0H600V901H0Z"), readLines("m0 0l5 0"), readLines("")]).toEqual([[], [], []]);
  });
});

describe("what a drawing covers", () => {
  const area = (d: string) => areaOf(readLines(d));
  /** Is this place in the area? */
  const holds = (d: string, x: number, y: number) => {
    const p = readLine(area(d)).points;
    return p.slice(1).filter((b, i) => (p[i].y > y) !== (b.y > y) && x < p[i].x + ((y - p[i].y) / (b.y - p[i].y)) * (b.x - p[i].x)).length % 2 === 1;
  };

  it("a plain box is its outline, whatever is drawn in it", () => {
    expect(area(rect(0, 0, 600, 900))).toBe("M0 0L0 900L600 900L600 0Z");
    expect(area(rect(0, 0, 600, 900) + rect(100, 100, 50, 50) + "M300 5L300 800" + circle(400, 400, 20))).toBe("M0 0L0 900L600 900L600 0Z");
    expect(area("M0 0L600 0M600 900L0 900M0 0L0 900M600 0L600 900")).toBe("M0 0L0 900L600 900L600 0Z"); // four loose lines
  });

  it("a roof that sticks out ends where it ends", () => {
    expect(area(rect(-10, -20, 620, 20) + rect(0, 0, 600, 900))).toBe("M-10 -20L-10 0L0 0L0 900L600 900L600 0L610 0L610 -20Z");
    const light = rect(0, 0, 600, 900) + rect(-60, 200, 60, 97.3);
    expect(area(light)).toBe("M0 0L0 200L-60 200L-60 297.3L0 297.3L0 900L600 900L600 0Z");
  });

  it("follows a slanted edge and a bend", () => {
    const gable = "M0 100L300 0L600 100L600 900L0 900Z";
    for (const [x, y, is] of [[300, 2, true], [150, 48, false], [150, 52, true], [450, 48, false], [450, 52, true], [10, 95, false], [599, 105, true], [601, 500, false]] as const) expect([x, y, holds(gable, x, y)]).toEqual([x, y, is]);
    for (const angle of [0.1, 0.9, 2, 3.3, 4.4, 5.9]) for (const [r, is] of [[96, true], [101, false]] as const) expect(holds(circle(200, 200, 100), 200 + r * Math.cos(angle), 200 + r * Math.sin(angle))).toBe(is);
  });

  it("without lines, or with lines that can't be read, there is none", () => {
    expect([area(""), area("M0 0H600V901H0Z"), area("M0 0L600 0")]).toEqual(["", "", ""]);
  });

  it("two things with nothing between them: one area, and only numbers in it", () => {
    expect(area(rect(0, 0, 100, 100) + rect(20, 300, 50, 100))).toBe("M0 0L0 100L20 300L20 400L70 400L70 300L100 100L100 0Z");
  });
});

describe("lines behind the panel", () => {
  const box = { x: 20, y: 20, w: 60, h: 40 }; // to 80, 60

  it("what is in it is gone, and a line over its edge ends there", () => {
    expect(cutOut("M0 30L100 30", box)).toBe("M0 30L20 30M80 30L100 30");
    expect(cutOut("M50 0L50 30", box)).toBe("M50 0L50 20");
    expect(cutOut("M50 30L50 100", box)).toBe("M50 60L50 100");
    expect(cutOut("M30 30L70 30L70 50ZM25 25L30 25", box)).toBe("");
    expect(cutOut("M0 0L100 80", box)).toBe("M0 0L25 20M75 60L100 80"); // a slanted one
  });

  it("the corners of a line stay in it, and it goes on where it comes out again", () => {
    expect(cutOut("M0 10L50 10L50 50L0 50", box)).toBe("M0 10L50 10L50 20M20 50L0 50");
    expect(cutOut("M0 30L10 30L10 40L30 40L30 10L0 10Z", box)).toBe("M0 30L10 30L10 40L20 40M30 20L30 10L0 10L0 30");
    expect(cutOut("M50 50L50 0L0 0L0 50Z", box)).toBe("M50 20L50 0L0 0L0 50L20 50");
    expect(cutOut("M0 30L20 30L80 30L90 30", box)).toBe("M0 30L20 30M80 30L90 30"); // corners exactly on the edge
  });

  it("what is beside it, around it or on its edge stays as it is", () => {
    for (const d of ["M0 0L100 0L100 80L0 80Z", "M20 20L80 20L80 60L20 60Z", "M0 20L100 20", "M80 0L80 90", "M5 5A9 9 0 0 1 14 14L14 30", "M0 60L30 100"]) expect(cutOut(d, box)).toBe(d);
    expect(cutOut("M0 0L5 0M30 30L31 30M90 0L95 0", box)).toBe("M0 0L5 0M90 0L95 0");
  });

  it("a bend ends exactly on the edge, and is still a part of the same circle", () => {
    const circle = "M30 40A20 20 0 0 1 10 60A20 20 0 0 1 -10 40A20 20 0 0 1 10 20A20 20 0 0 1 30 40Z"; // around 10, 40
    expect(cutOut(circle, box)).toBe("M20 57.32A20 20 0 0 1 10 60A20 20 0 0 1 -10 40A20 20 0 0 1 10 20A20 20 0 0 1 20 22.68");
    expect(cutOut("M10 20A20 20 0 0 1 30 40", box)).toBe("M10 20A20 20 0 0 1 20 22.68");
    expect(cutOut("M30 40A20 20 0 0 0 10 20", box)).toBe("M20 22.68A20 20 0 0 0 10 20"); // the other way round
    expect(cutOut("M50 10A20 20 0 0 1 70 30A20 20 0 0 1 50 50", box)).toBe("M50 10A20 20 0 0 1 67.32 20"); // over the upper edge
    expect(cutOut("M10 40A40 40 0 0 1 90 40", { x: 40, y: -10, w: 20, h: 20 })).toBe("M10 40A40 40 0 0 1 40 1.27M60 1.27A40 40 0 0 1 90 40"); // in and out again
  });

  it("a bend with the radius 0 costs nothing, and a picture that can't be read stays", () => {
    expect(cutOut("M0 30L10 30A0 0 0 0 0 10 30L30 30", box)).toBe("M0 30L10 30L20 30");
    expect(cutOut("M30 30A0 0 0 0 0 30 30L90 30", box)).toBe("M80 30L90 30");
    expect(cutOut("M0 30A0 0 0 0 0 0 30L90 30", box)).toBe("M0 30L20 30M80 30L90 30");
    expect(cutOut("M0 0H600V901H0Z", box)).toBe("M0 0H600V901H0Z");
    expect(cutOut("", box)).toBe("");
  });
});
