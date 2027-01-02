import { describe, expect, it } from "vitest";
import { cutOut, piecesInWords, planInWords, spareMm } from "./cutting";

const n = (lengths: number[], unit = 2000) => cutOut(lengths, unit).units.length;
const times = (many: number, mm: number): number[] => Array<number>(many).fill(mm);
const sum = (mm: number[]) => mm.reduce((a, b) => a + b, 0);

describe("how many to buy", () => {
  it("two pieces need 20 mm more, and three or more 50 mm, in each one that is cut", () => {
    expect([1, 2, 3, 9].map(spareMm)).toEqual([0, 20, 50, 50]);
    expect([n([990, 990]), n([990, 991])]).toEqual([1, 2]);
    expect([n([650, 650, 650]), n([650, 650, 651])]).toEqual([1, 2]);
    expect(n([2000]), "nothing to cut").toBe(1);
    expect(n([2000, 2000])).toBe(2);
  });

  it("no piece is made of two short ones", () => {
    expect(n(times(6, 574), 1000), "3444 mm, but only one of them comes out of 1 m").toBe(6);
    expect(n(times(5, 1500))).toBe(5);
    expect(n(times(8, 580))).toBe(3);
  });

  it("nine pieces, 5570 mm together: three are enough only with 35 mm left in two of them", () => {
    expect(n([700, 700, 240, ...times(6, 655)])).toBe(4);
    expect(n([500, 400, 400, 300, 300, 200, 150])).toBe(2);
  });

  it("finds a way that taking the first one with room doesn't", () => {
    // 900 + 700 first, and then the last 500 has no room: 900 + 540 + 500 and 700 + 700 + 500 is better
    const lengths = [900, 700, 700, 540, 500, 500];
    expect(cutOut(lengths, 2000).units.map(sum)).toHaveLength(2);
  });

  it("every piece is there once, and there is always enough left", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i += 1) {
      const lengths = Array.from({ length: 1 + Math.floor(random() * 14) }, () => 60 + Math.round(random() * 1900)), { units, pieces } = cutOut(lengths, 2000);
      expect(units.flat().sort((a, b) => a - b)).toEqual([...lengths].sort((a, b) => a - b));
      expect(units.every((u) => sum(u) + spareMm(u.length) <= 2000)).toBe(true);
      expect(pieces).toHaveLength(lengths.length);
    }
  });

  it("longer than one unit: whole ones and a rest, and it says so", () => {
    const cut = cutOut([4400, 1500], 2000);
    expect([cut.units, cut.tooLong]).toEqual([[[2000], [2000], [1500, 400]], [4400]]);
    expect(cutOut([2000.004], 2000).tooLong, "rounding").toEqual([]);
  });

  it("what isn't a length is left out, and a damaged file doesn't stop the app", () => {
    expect(cutOut([0, -5, NaN, Infinity], 2000).units).toEqual([]);
    expect(n([1e300])).toBeLessThan(2000);
    expect(n(times(3000, 1234.5))).toBe(3000);
    expect(n(Array.from({ length: 55 }, (_, i) => 300 + i * 17)), "many different ones").toBeGreaterThan(20);
  });
});

describe("in words", () => {
  it("the same ones together", () => {
    const cut = cutOut([700, 655, 240, 655, 700, ...times(4, 655)], 2000);
    expect(piecesInWords(cut)).toBe("2 × 700 · 6 × 655 · 240 mm");
    expect(planInWords(cut, 2000)).toEqual(["1) 2 × 700 + 240, 360 mm left", "2–4) 2 × 655, 690 mm left"]);
    expect(planInWords(cutOut(times(6, 574), 1000), 1000)).toEqual(["1–6) 574, 426 mm left"]);
    expect(planInWords(cutOut(times(6, 480), 2000), 2000)).toEqual(["1) 4 × 480, 80 mm left", "2) 2 × 480, 1040 mm left"]);
    expect(planInWords(cutOut([2000, 1499.67], 2000), 2000)).toEqual(["1) 2000, nothing left", "2) 1499.7, 500.3 mm left"]);
  });
});
