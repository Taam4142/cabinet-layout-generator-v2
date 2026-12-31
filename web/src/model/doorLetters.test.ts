import { describe, expect, it } from "vitest";
import { lettersUnder, plateLetters, type Labelled } from "./doorLetters";
import { ARIAL_CAP_PER_EM as CAP, widthEm } from "./sheet";

describe("the letters on a name plate", () => {
  const size = { w: 360, h: 82 };
  /** Where the capitals of a line begin and end, as a share of the height. */
  const spans = (text: string, s = size) => plateLetters(text, s).map((l) => [(l.y - l.em * CAP) / s.h, l.y / s.h]);

  it("stand as in the design: the first line large and bold", () => {
    const [a, b] = plateLetters("PUMP STATION 1\nCONTROL CABINET", size);
    expect(a).toMatchObject({ text: "PUMP STATION 1", bold: true });
    expect(b.bold).toBeUndefined();
    expect([a.em, b.em]).toEqual([expect.closeTo(28, 0), expect.closeTo(20, 0)]);
    expect(Math.max(Math.abs(a.y - 38.4), Math.abs(b.y - 65.6))).toBeLessThan(1.5); // there they are a little below the middle
  });

  it("are in the middle, with the same air above and below, whether there is one line or three", () => {
    for (const text of ["A", "A\nB", "A\nB\nC"]) {
      const s = spans(text), air = s.slice(1).map(([top], i) => top - s[i][1]);
      expect(s).toHaveLength(text.length / 2 + 0.5);
      expect(s[0][0]).toBeCloseTo(1 - s[s.length - 1][1], 5);
      for (const a of air) { expect(a).toBeGreaterThan(0.1); expect(a).toBeCloseTo(s[0][0] / 1.4, 5); }
    }
    expect(spans("A")[0][1] - spans("A")[0][0]).toBeCloseTo(0.34, 5);
  });

  it("leave out empty lines and what comes after the third", () => {
    expect(plateLetters("  A \n\n B\nC\nD", size).map((l) => l.text)).toEqual(["A", "B", "C"]);
    expect(plateLetters(" \n", size)).toEqual([]);
  });

  it("get smaller where a line is too long, and stay in the middle of their line", () => {
    const long = "A VERY LONG NAME OF A PUMP STATION WITH MANY WORDS", [a, b] = plateLetters(`${long}\n${long}`, size), [c] = plateLetters("A\nB", size);
    expect(widthEm(long) * 1.08 * a.em).toBeCloseTo(0.92 * size.w, 5); // bold ones are wider
    expect(widthEm(long) * b.em).toBeCloseTo(0.92 * size.w, 5);
    expect(a.y - (a.em * CAP) / 2).toBeCloseTo(c.y - (c.em * CAP) / 2, 5);
  });
});

describe("the letters under a part", () => {
  const lamp = (text: string, x: number, y = 400): Labelled => ({ text, box: { x: x - 14.5, y: y - 14.5, w: 29, h: 29 } });
  const under = (all: Labelled[], i = 0, mm = 8) => lettersUnder(all[i], all, 800, mm), em = (all: Labelled[], i = 0) => under(all, i)[0].em;

  it("are 2.8 mm high on the paper, 38 mm below the middle of a lamp at 1:8, as in the design", () => {
    expect(under([lamp("POWER", 400)])).toEqual([{ text: "POWER", em: expect.closeTo(22.4, 5), y: expect.closeTo(438, 0) }]);
    expect(under([lamp("POWER", 400)], 0, 15)[0]).toMatchObject({ em: expect.closeTo(42, 5), y: expect.closeTo(414.5 + 2.94 * 15, 0) });
    expect(under([lamp("", 400)])).toEqual([]);
  });

  it("are smaller when the next one is near, and the same in all of a row", () => {
    const row = [lamp("POWER", 300), lamp("RUN", 360), lamp("COMMUNICATION", 420)], one = em(row);
    expect(one).toBeLessThan(10);
    expect([em(row, 1), em(row, 2)]).toEqual([one, one]);
    expect(widthEm("COMMUNICATION") * one).toBeCloseTo(0.94 * 60, 5);
    expect(em([...row.slice(0, 2), lamp("COMMUNICATION", 420, 600)]), "another row").toBeGreaterThan(one * 1.5);
    expect(em([lamp("POWER", 400), lamp("COMMUNICATION", 300, 700), lamp("X", 340, 700)])).toBeCloseTo(22.4, 5);
  });

  it("take two lines before they get smaller, and only then", () => {
    expect(under([lamp("PUMP RUNNING", 300), lamp("X", 420)]).map((l) => l.text)).toEqual(["PUMP", "RUNNING"]);
    expect(under([lamp("PUMP RUNNING", 300), lamp("X", 620)]).map((l) => l.text)).toEqual(["PUMP RUNNING"]);
    const [a, b] = under([lamp("PUMP RUNNING", 300), lamp("X", 420)]);
    expect(b.y - a.y).toBeCloseTo(1.2 * a.em, 5);
    const row = [lamp("PUMP RUNNING", 200), lamp("X", 350)];
    expect(under(row).map((l) => l.text)).toEqual(["PUMP", "RUNNING"]);
    expect(under([...row, lamp("COMMUNICATIONFAILURE", 500)]).map((l) => l.text), "all are so small now that it fits into one line").toEqual(["PUMP RUNNING"]);
  });

  it("keep off what stands beside them, and off the edge of the door", () => {
    const large: Labelled = { text: "", box: { x: 340, y: 380, w: 200, h: 200 } };
    expect(widthEm("POWER FAILURE") * em([lamp("POWERFAILURE", 300), large])).toBeLessThan(2 * (340 - 300) + 10);
    expect(em([lamp("POWERFAILURE", 300), { ...large, box: { ...large.box, y: 440 } }]), "it begins below them").toBeCloseTo(22.4, 5);
    expect(em([lamp("POWERFAILURE", 300), { ...large, box: { ...large.box, y: 210 } }]), "it ends above them").toBeCloseTo(22.4, 5);
    expect(em([lamp("POWERFAILURE", 300), { text: "", box: { x: 250, y: 420, w: 200, h: 90 } }]), "right below them smaller ones don't help").toBeCloseTo(22.4, 5);
    expect(em([lamp("POWERFAILURE", 40)])).toBeLessThan(9);
    expect(em([lamp("POWERFAILURE", 760)])).toBeCloseTo(em([lamp("POWERFAILURE", 40)]), 5);
    expect(em([lamp("POWERFAILURE", 300), lamp("", 330)]), "one without a text doesn't need room").toBeCloseTo(22.4, 5);
  });

  it("never disappear: a part has at least its own width for them", () => {
    expect(em([lamp("OFF", 300), lamp("ON", 301)])).toBeCloseTo((0.94 * 29) / widthEm("OFF"), 5);
    expect(em([lamp("OFF", -50)])).toBeGreaterThan(5);
  });
});
