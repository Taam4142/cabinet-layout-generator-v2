import { describe, expect, it } from "vitest";
import { finds } from "./finds";

describe("what people type finds what is written", () => {
  it.each(["RTU-07", "rtu07", "rtu 07", "RTU_07", "07 pump", "station", "pumpstation", "  rtu  ", "", "-"])("%j", (typed) => {
    expect(finds(typed, "RTU-07 Pump Station")).toBe(true);
  });

  it.each(["RTU-08", "pump house", "7070"])("not %j", (typed) => {
    expect(finds(typed, "RTU-07 Pump Station")).toBe(false);
  });

  it("the words may be in different texts, one word may not", () => {
    expect(finds("rtu anna", "RTU-07", "Anna K.")).toBe(true);
    expect(finds("07anna", "RTU-07", "Anna K.")).toBe(false);
    expect(finds("ben", "RTU-07", null)).toBe(false);
  });

  it("Thai, with its vowel signs, and full-width letters", () => {
    expect(finds("ปั๊มน้ำ 3", "ตู้ควบคุมปั๊มน้ำ สถานี 3")).toBe(true);
    expect(finds("ปัมนา", "ตู้ควบคุมปั๊มน้ำ สถานี 3")).toBe(false);
    expect(finds("ＲＴＵ", "RTU-07")).toBe(true);
  });
});
