import { describe, it, expect } from "vitest";
import { fileStem } from "./filename";

describe("fileStem", () => {
  it.each([
    ["RTU FLOOR TYPE 4", "RTU_FLOOR_TYPE_4"],
    ["ตู้ควบคุมปั๊มน้ำ ที่สถานี 1", "ตู้ควบคุมปั๊มน้ำ_ที่สถานี_1"], // vowels and tone marks are letters too
    ['a/b\\c:d*e?"f"<g>|h', "a_b_c_d_e_f_g_h"],
    ["../../etc", "etc"],
    [" .. ", "layout"],
    ["", "layout"],
  ])("%j → %s", (name, stem) => expect(fileStem(name)).toBe(stem));

  it("uses the given fallback and stays short enough for Windows", () => {
    expect(fileStem("///", "part_1")).toBe("part_1");
    expect(fileStem("x".repeat(500))).toHaveLength(120);
  });
});
