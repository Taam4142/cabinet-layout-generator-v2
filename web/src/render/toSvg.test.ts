import { describe, it, expect } from "vitest";
import { fitFontSize, renderToSvg } from "./toSvg";
import { newModel } from "../model/factory";
import { addDuct, addElement, addLabel, updateDuct, updateElement, updateLabel } from "../model/edit";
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

describe("text position — the same on screen, in the PDF and in the DXF", () => {
  const lib: Library = {
    box: { lib_key: "box", source: "rect", name: "ACME-9", width_mm: 60, height_mm: 40, custom: true } as RectLibItem,
    lbl: { lib_key: "lbl", source: "rect", name: "", width_mm: 8, height_mm: 35, label_plate: true } as RectLibItem,
  };
  /** y and font size of the <text> holding exactly this text */
  const textAt = (svg: string, text: string) => {
    const m = new RegExp(`<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>${text}</text>`).exec(svg)!;
    return { x: +m[1], y: +m[2], h: +m[3], rest: m[4] };
  };

  it("centred text is centred by its numbers (the PDF writer ignores dominant-baseline)", () => {
    let m = newModel("T");
    for (const y of [100, 400]) { const d = addDuct(m, "horizontal"); m = updateDuct(d.model, d.id, { y_mm: y, width_mm: 40 }); }
    m = addElement(m, "box", lib, 200, 200).model;
    const l = addElement(m, "lbl", lib, 300, 200); m = updateElement(l.model, l.id, { tag: "AC-L" });
    const svg = renderToSvg(m, lib);
    expect(svg).not.toMatch(/(dominant|alignment)-baseline/);
    // the middle of the capitals = baseline minus half of Arial's cap height (0.716 em)
    const middle = (t: string) => { const a = textAt(svg, t); return a.y - 0.358 * a.h; };
    expect(middle("ACME-9")).toBeCloseTo(200 + 20);            // custom part 60x40 at y 200
    expect(middle("WIRE DUCT 40X60 MM")).toBeCloseTo(100 + 20); // first row duct
    expect(middle("260")).toBeCloseTo((140 + 400) / 2);        // row dimension
    expect(middle("AC-L")).toBeCloseTo(200 + 17.5);            // turned about its own centre
  });

  // SAME numbers as service/test_build.py: a label's dx/dy is its top-left corner
  it("a free label prints where it was put, and turns about that corner", () => {
    const e = addElement(newModel("T"), "box", lib, 200, 200);
    const l = addLabel(e.model, "element", e.id);
    const at = (rot: RotDeg) => textAt(renderToSvg(updateLabel(l.model, l.id, { text: "24VDC", dx_mm: 5, dy_mm: 46, rot_deg: rot }), lib), "24VDC");
    const host = l.model.elements[0];
    expect(at(0)).toMatchObject({ x: host.x_mm + 5, h: 10 });
    expect(at(0).y).toBeCloseTo(host.y_mm + 46 + 8.79);
    expect(at(0).rest).not.toContain("transform");
    expect(at(0).rest).not.toContain("text-anchor");           // starts at the corner, not centred on it
    expect(at(90).rest).toContain(`rotate(90 ${host.x_mm + 5} ${host.y_mm + 46})`);
  });
});

describe("names out of a file", () => {
  it("an id is a text in the drawing, whatever is in it", () => {
    const id = `"><meta http-equiv="refresh"/>`, model = newModel("T");
    const at = { x_mm: 1, y_mm: 1 };
    model.elements = [{ id, lib_key: "gone", tag: "A", ...at, rot_deg: 0, gap_before_mm: 0, clearance_to_duct_mm: 0, group_id: null, locked: false }];
    model.ducts = [{ id, ...at, length_mm: 50, width_mm: 40, label_h_mm: 60, rot_deg: 0 }];
    model.labels = [{ id, text: id, anchor: `element:${id}`, dx_mm: 0, dy_mm: 0, rot_deg: 0 }];
    const lib = { gone: { lib_key: "gone", source: "rect", name: id, width_mm: 9, height_mm: 9 } as RectLibItem };
    const svg = renderToSvg(model, lib);
    expect(svg).not.toContain("<meta");
    expect(svg.match(/data-id="&quot;&gt;&lt;meta/g)!.length).toBeGreaterThanOrEqual(3);
    expect(renderToSvg({ ...model, elements: model.elements.map((e) => ({ ...e, id: 7 as unknown as string })) }, lib)).toContain(`data-id="7"`); // a file can have anything
  });
});

it("the text of a short duct stays on it, that of a long one is as ever", () => {
  const em = (length_mm: number) => { const m = newModel("T"); m.ducts = [{ id: "d", x_mm: 0, y_mm: 0, length_mm, width_mm: 60, label_h_mm: 60, rot_deg: 90 }]; return Number(/font-size="([\d.]+)"[^>]*>WIRE DUCT 60X60 MM/.exec(renderToSvg(m, {}))![1]); };
  expect([em(1500), em(420)]).toEqual([36, 36]);
  expect(em(200) * 0.62 * "WIRE DUCT 60X60 MM".length).toBeCloseTo(192);
});
