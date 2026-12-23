import { describe, it, expect } from "vitest";
import { fitFontSize, renderToSvg } from "./toSvg";
import { newModel } from "../model/factory";
import { addElement, updateElement } from "../model/edit";
import type { RectLibItem, Library, RotDeg } from "../model/types";

describe("fitFontSize", () => {
  it("clamps to a readable range and shrinks for longer text", () => {
    expect(fitFontSize("X", 60, 60)).toBeLessThanOrEqual(10);
    expect(fitFontSize("X", 60, 60)).toBeGreaterThanOrEqual(2.5);
    expect(fitFontSize("FC6A-D16R1CEE", 60, 60)).toBeLessThan(fitFontSize("AB", 60, 60));
    expect(fitFontSize("VERYLONGPARTNUMBER1234", 20, 20)).toBe(2.5); // floor, never overflow
  });
});

describe("renderToSvg — custom placeholder", () => {
  it("draws the part number centered inside a custom rect", () => {
    const lib: Library = {
      cp: { lib_key: "cp", source: "rect", name: "ACME-123", width_mm: 60, height_mm: 40, custom: true } as RectLibItem,
    };
    const { model } = addElement(newModel("T"), "cp", lib, 100, 100);
    const svg = renderToSvg(model, lib);
    expect(svg).toContain("ACME-123");
    expect(svg).toContain('text-anchor="middle"'); // centered, not the top-left tag
  });
});

/**
 * Which way things FACE. The DXF assembler has its own copy of this geometry, so
 * service/test_build.py asserts the SAME table against the real DXF — change one,
 * change the other. (Until 2026-12 a part turned 90°/270° came out upside down in the
 * DXF: size and position agreed, only the facing did not, and nothing checked it.)
 */
describe("facing — must match the DXF (service/test_build.py)", () => {
  const W = 70, H = 100, X = 200, Y = 300;
  // a part with one mark, 5 mm in from its top-left corner
  const mark = `<svg viewBox="0 0 ${W} ${H}"><circle cx="5" cy="5" r="2"/></svg>`;
  const lib: Library = {
    plc: { lib_key: "plc", source: "dxf", name: "PLC", width_mm: W, height_mm: H, block_ref: "b", svg_ref: mark },
    lbl: { lib_key: "lbl", source: "rect", name: "", width_mm: 8, height_mm: 35, label_plate: true } as RectLibItem,
  };
  const placed = (key: string, rot: RotDeg, tag = "") => {
    const { model, id } = addElement(newModel("T"), key, lib, X, Y);
    return renderToSvg(updateElement(model, id, { x_mm: X, y_mm: Y, rot_deg: rot, tag }), lib);
  };
  /** Apply an SVG transform list (translate/rotate/scale) to a point. */
  const apply = (list: string, x: number, y: number): [number, number] =>
    [...list.matchAll(/(\w+)\(([^)]*)\)/g)].reverse().reduce<[number, number]>(([px, py], [, op, args]) => {
      const [a, b] = args.split(" ").map(Number);
      if (op === "translate") return [px + a, py + b];
      if (op === "scale") return [px * a, py * b];
      const r = (a * Math.PI) / 180;
      return [px * Math.cos(r) - py * Math.sin(r), px * Math.sin(r) + py * Math.cos(r)];
    }, [x, y]);

  it.each([
    [0, "top-left", 5, 5],
    [90, "top-right", H - 5, 5],
    [180, "bottom-right", W - 5, H - 5],
    [270, "bottom-left", 5, W - 5],
  ] as [RotDeg, string, number, number][])("turned %i°, the top-left mark is at the %s", (rot, _corner, dx, dy) => {
    const t = /<use [^>]*transform="([^"]+)"/.exec(placed("plc", rot))![1];
    const [mx, my] = apply(t, 5, 5);
    expect(mx).toBeCloseTo(X + dx);
    expect(my).toBeCloseTo(Y + dy);
  });

  it("vertical text reads bottom-to-top: side ducts and marker plates", () => {
    const svg = placed("lbl", 0, "AC-L");
    const angleOf = (text: string) => Number(new RegExp(`rotate\\((-?\\d+) [^>]*>${text}`).exec(svg)?.[1]);
    expect(angleOf("AC-L")).toBe(-90);
    expect(angleOf("WIRE DUCT 60X60 MM")).toBe(-90);
  });

  it("a marker's text turns with its plate", () => {
    const angle = (rot: RotDeg) => Number(/rotate\((-?\d+) [^>]*>AC-L/.exec(placed("lbl", rot, "AC-L"))?.[1] ?? 0);
    expect(([0, 90, 180, 270] as RotDeg[]).map(angle)).toEqual([-90, 0, 90, 180]);
  });
});
