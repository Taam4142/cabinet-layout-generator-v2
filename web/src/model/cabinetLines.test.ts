import { describe, expect, it } from "vitest";
import { mirrorLine, readLine, readLines } from "./cabinetLines";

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
