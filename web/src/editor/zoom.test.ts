import { describe, expect, it } from "vitest";
import { MAX_ZOOM, MIN_ZOOM, clampZoom, sharpness } from "./zoom";

describe("clampZoom", () => {
  it("keeps the zoom between its limits", () => {
    expect([clampZoom(0.001), clampZoom(1), clampZoom(99)]).toEqual([MIN_ZOOM, 1, MAX_ZOOM]);
  });
});

describe("sharpness", () => {
  it("never has fewer pixels than the screen shows, and never many more", () => {
    for (let z = MIN_ZOOM; z < 2 * MAX_ZOOM; z *= 1.07) {
      expect(sharpness(z)).toBeGreaterThan(z * 0.999);
      expect(sharpness(z)).toBeLessThan(z * 1.42);
    }
  });

  it("stays the same for a small zoom, so that no new picture is needed", () => {
    expect(new Set([1.01, 1.1, 1.2, 1.3, 1.4].map(sharpness)).size).toBe(1);
    expect(sharpness(1)).toBe(1);
    expect(sharpness(2)).toBe(2);
    expect(sharpness(sharpness(1.7))).toBe(sharpness(1.7));
  });
});
