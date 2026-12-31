import { describe, it, expect } from "vitest";
import { newCustomPart, sizeUnconfirmed, unconfirmedKeys, withCustomSize, withSizeConfirmed } from "./confirm";
import { newModel } from "./factory";
import { addElement, addSet } from "./edit";
import { validate } from "./validate";
import { buildBom } from "./bom";
import { contentHeight, renderToSvg, NOTE_MARGIN_MM, UNCONFIRMED_NOTE } from "../render/toSvg";
import { PLATE_DIMS_BELOW_MM, PLATE_DIMS_LEFT_MM } from "./plateDims";
import type { Library, RectLibItem } from "./types";

const known: RectLibItem = { lib_key: "known", source: "rect", name: "Relay", width_mm: 15, height_mm: 80 };

describe("a custom part's size", () => {
  it("is not confirmed until both numbers are typed", () => {
    let p = newCustomPart("c");
    expect(sizeUnconfirmed(p)).toBe(true);
    p = withCustomSize(p, { width_mm: 90 });
    expect(sizeUnconfirmed(p)).toBe(true); // the height is still our 60, not the engineer's
    p = withCustomSize(p, { height_mm: 7 }); // …typing "70"
    p = withCustomSize(p, { height_mm: 70 });
    expect(p).toMatchObject({ width_mm: 90, height_mm: 70 });
    expect(sizeUnconfirmed(p)).toBe(false);
  });

  it("can be confirmed by ticking (a part that really is 60 wide) and marked as an estimate again", () => {
    const ticked = withSizeConfirmed(newCustomPart("c"), true);
    expect(sizeUnconfirmed(ticked)).toBe(false);
    expect(sizeUnconfirmed(JSON.parse(JSON.stringify(ticked)))).toBe(false); // …also after save + open
    const estimate = withSizeConfirmed({ ...ticked, width_mm: 90, height_mm: 70 }, false);
    expect(sizeUnconfirmed(withCustomSize(estimate, { width_mm: 95 }))).toBe(true); // a better guess is still a guess
  });

  it("older custom parts were never asked: only a still-default 60 × 60 box is flagged", () => {
    const old = { ...newCustomPart("c"), confirm: false };
    expect(sizeUnconfirmed(old)).toBe(true);
    expect(sizeUnconfirmed({ ...old, width_mm: 90, height_mm: 70 })).toBe(false);
    expect(sizeUnconfirmed(withCustomSize(old, { width_mm: 90 }))).toBe(true);
    expect(sizeUnconfirmed(known)).toBe(false);
    expect(sizeUnconfirmed(undefined)).toBe(false);
  });
});

describe("a drawing with an unconfirmed size", () => {
  const library: Library = { known, est: newCustomPart("est"), spare: newCustomPart("spare") };
  const clean = addElement(newModel("T"), "known", library, 200, 200).model;
  const loose = addElement(clean, "est", library, 300, 200).model;
  const inSet = addSet(clean, "known", 3, { cap_end_key: "est" }).model;

  it("shows it dashed, says what the dashes mean, and lists the part — loose or in a set", () => {
    for (const m of [loose, inSet]) {
      expect([...unconfirmedKeys(m, library)]).toEqual(["est"]);
      const svg = renderToSvg(m, library);
      expect(svg.match(/stroke-dasharray="8 5"/g)).toHaveLength(1);
      expect(svg).toContain(`>${UNCONFIRMED_NOTE}</text>`);
      const high = m.plate.height_mm + PLATE_DIMS_BELOW_MM + NOTE_MARGIN_MM; // room for the width of the plate, and for the line
      expect(contentHeight(m, library)).toBe(high);
      expect(svg).toContain(`viewBox="0 0 ${m.plate.width_mm + PLATE_DIMS_LEFT_MM} ${high}"`);
      expect(validate(m, library).filter((i) => i.code === "SIZE_UNCONFIRMED").map((i) => i.message))
        .toEqual([`"Custom part": the size 60 × 60 mm is not confirmed`]);
      expect(buildBom(m, library).rows.filter((r) => r.confirm).map((r) => r.key)).toEqual(["est"]);
    }
  });

  it("a drawing without one is unchanged, also when the library holds an unplaced one", () => {
    const svg = renderToSvg(clean, library);
    expect(svg).not.toContain("dasharray");
    expect(svg).not.toContain("DASHED");
    expect(contentHeight(clean, library)).toBe(clean.plate.height_mm + PLATE_DIMS_BELOW_MM);
  });
});
