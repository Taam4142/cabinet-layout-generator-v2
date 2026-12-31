import { describe, it, expect } from "vitest";
import { refusal } from "./numberRule";

describe("which numbers a field takes", () => {
  it("a size must be more than 0", () => {
    expect(refusal(0, { above: 0 })).toMatch(/more than 0/);
    expect(refusal(-5, { above: 0 })).toMatch(/more than 0/);
    expect(refusal(0.1, { above: 0 })).toBeNull();
  });

  it("a gap may be 0, not less", () => {
    expect(refusal(0, { min: 0 })).toBeNull();
    expect(refusal(-0.1, { min: 0 })).toMatch(/0 or more/);
  });

  it("a count is whole, and is not rounded in silence", () => {
    expect(refusal(12, { min: 1, whole: true })).toBeNull();
    expect(refusal(12.5, { min: 1, whole: true })).toMatch(/whole/);
    expect(refusal(0, { min: 1, whole: true })).toMatch(/1 or more/);
  });

  it("a place may be anything, also off the plate", () => {
    expect(refusal(-20, {})).toBeNull();
  });

  it("not more than the highest one", () => {
    expect([797, 797.1, -5].map((v) => refusal(v, { max: 797 }))).toEqual([null, "This must be 797 or less.", null]);
    expect(refusal(20, { min: 28, max: 797 })).toBe("This must be 28 or more.");
  });
});
