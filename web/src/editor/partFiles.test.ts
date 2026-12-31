import { describe, expect, it } from "vitest";
import type { UploadResult } from "../service/dxfClient";
import { DRAWN_IN, next, NO_UPLOAD, notAdded, onlyDxf, queue, sizeIn, stop } from "./partFiles";

const file = (name: string) => new File([], name);
const [a, b, c] = ["a.dxf", "b.dxf", "c.dxf"].map(file);

describe("part files", () => {
  it("shows the size for each unit the drawing may be in", () => {
    const inch = { width_mm: 1.42, height_mm: 3.54 };
    expect(DRAWN_IN.map(([unit, mm]) => `${unit}: ${sizeIn(inch, mm)}`)).toEqual([
      "mm: 1.42 × 3.54 mm", "inches: 36.07 × 89.92 mm", "cm: 14.2 × 35.4 mm", "m: 1420 × 3540 mm",
    ]);
    expect(sizeIn({ width_mm: 70.2, height_mm: 103.29 }, 1)).toBe("70.2 × 103.3 mm");
  });

  it("takes every .dxf, however it is written, and says what happens to the others", () => {
    const { dxf, problems } = onlyDxf([{ name: "a.dxf" }, { name: "B.DXF" }, { name: "relay.dwg" }, { name: "photo.png" }]);
    expect(dxf.map((f) => f.name)).toEqual(["a.dxf", "B.DXF"]);
    expect(problems).toEqual([
      '"relay.dwg" was not added. A .dwg can\'t be read. Save it as DXF in your CAD program and use that file.',
      '"photo.png" was not added. Only .dxf files can be used here.',
    ]);
  });

  it("comes one after the other", () => {
    const like = { band: 8, manufacturer: "", shared: false };
    expect(queue(NO_UPLOAD, [a], [], like).like).toEqual(like);
    expect(queue({ ...NO_UPLOAD, now: { file: a }, of: 1 }, [b], [], like).like, "the one that is open has its own").toBeUndefined();
    let u = queue(NO_UPLOAD, [a, b], ["x"]);
    expect(u).toMatchObject({ now: { file: a }, rest: [b], of: 2, problems: ["x"] });
    u = next({ ...u, like: { band: 3, manufacturer: "IDEC", shared: true } });
    expect(u).toMatchObject({ now: { file: b }, rest: [], of: 2, like: { band: 3 } });
    expect(next(u)).toEqual({ ...NO_UPLOAD, problems: ["x"] });
    expect(queue(NO_UPLOAD, [], ["y"])).toEqual({ ...NO_UPLOAD, problems: ["y"] });
  });

  it("puts files that come later behind the others, the open one stays as it is", () => {
    const now = { file: a, result: {} as UploadResult };
    const u = queue({ ...NO_UPLOAD, now, rest: [b], of: 2, problems: ["x"] }, [c], ["y"]);
    expect(u).toMatchObject({ rest: [b, c], of: 3, problems: ["x", "y"] });
    expect(u.now).toBe(now);
  });

  it("names every file that is left out; one that somebody cancels needs no message", () => {
    const u = queue(NO_UPLOAD, [a, b], []);
    expect(stop(u).problems).toEqual(['"a.dxf", "b.dxf" were not added.']);
    expect(stop(u, "No answer.").problems).toEqual(['"a.dxf", "b.dxf" were not added. No answer.']);
    expect(stop(next(u))).toEqual(NO_UPLOAD);
    expect(stop(next(u), "No answer.").problems).toEqual(['"b.dxf" was not added. No answer.']);
  });

  it("one was, several were", () => {
    expect(notAdded([{ name: "a.dxf" }])).toBe('"a.dxf" was not added.');
    expect(notAdded([{ name: "a.dxf" }, { name: "b.dxf" }])).toBe('"a.dxf", "b.dxf" were not added.');
  });
});
