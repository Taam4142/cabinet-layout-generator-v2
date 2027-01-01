import { describe, expect, it } from "vitest";
import { exampleCabinet, examplePictures } from "../model/cabinet.example";
import { inCabinet, type InCabinet } from "../model/cabinetPanel";
import { newCustomPart } from "../model/confirm";
import { addDuct, addElement, addSet, updateDuct, updateElement } from "../model/edit";
import { newModel } from "../model/factory";
import { rect, roundRect } from "../model/cabinetSymbols";
import { resizePlateWithDucts } from "../model/plate";
import type { Cabinet, CabinetPictures, DoorPart, LayoutModel, Library } from "../model/types";
import { cabinetSvgs, composeCabinetPages } from "./cabinetPages";
import { composePageSvg } from "./page";
import { renderToSvg } from "./toSvg";

const PLC = { lib_key: "plc", source: "dxf" as const, name: "PLC", width_mm: 70, height_mm: 100, block_ref: "b",
  svg_ref: `<svg viewBox="0 0 7000 10000"><defs><style>.C1 {stroke: #ffffff; stroke-width: 25; fill: none;}</style></defs><path d="M0 0 L7000 10000" class="C1" /></svg>` };
const LIB: Library = { plc: PLC, box: newCustomPart("box") };

/** One row of 200 mm with a tagged part and a set, in the invented cabinet (600 × 901 × 250, its own panel 550 × 800, a second door). */
function layout(change: (c: Cabinet) => void = () => {}, more: Partial<LayoutModel> = {}, size = { width_mm: 550, height_mm: 800 }): InCabinet {
  const drawing = exampleCabinet();
  change(drawing);
  let m = newModel("Pump house", "tall_floor", exampleCabinet());
  for (const y_mm of [0, 240]) { const d = addDuct(m, "horizontal"); m = updateDuct(d.model, d.id, { x_mm: 60, y_mm, length_mm: 430, width_mm: 40 }); }
  const part = addElement(m, "plc", LIB, 100, 100);
  m = addSet(updateElement(part.model, part.id, { tag: "PLC01" }), "plc", 3, { tag_start: "B101", x_mm: 200, y_mm: 100 }).model;
  m = { ...(resizePlateWithDucts(m, size) ?? m), cabinet: { drawing }, ...more };
  if (!inCabinet(m)) throw new Error();
  return m;
}
const withBox = (m: InCabinet): InCabinet => ({ ...m, ...addElement(m, "box", LIB, 300, 600).model } as InCabinet);
const pages = (m = layout(), paper: "A3" | "A4" = "A3") => composeCabinetPages(m, LIB, examplePictures(), paper);
const texts = (svg: string) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((t) => t[1]);
const nuts = (svg: string) => [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="([\d.]+)"[^>]*data-layer="NUT"/g)].map((t) => t.slice(1).map(Number));
/** The numbers of the last `scale(…)`: the drawing itself. */
const scaleOf = (svg: string) => 1 / Number([...svg.matchAll(/scale\(([\d.]+)\)/g)][0][1]);

describe("the two sheets", () => {
  it("each has its own exact scale, and the SCALE cell says so", () => {
    const { svgs, scales } = pages();
    expect(scales).toEqual([8, 5]);
    svgs.forEach((svg, i) => {
      expect(texts(svg)).toContain(`1:${scales[i]}`);
      expect(texts(svg)).not.toContain("NOT TO SCALE");
      expect(scaleOf(svg)).toBeCloseTo(scales[i], 9);
    });
    expect(pages(layout(), "A4").scales).toEqual([10, 5]);
    expect(pages(layout((c) => { delete c.geometry.views.door2; })).scales).toEqual([5, 5]); // one view less
    expect(pages(layout(undefined, {}, { width_mm: 700, height_mm: 1500 })).scales).toEqual([8, 8]);
  });

  it("SHEET counts them; what somebody typed stays, on both", () => {
    const sheet = (sheet_no?: string) => pages(layout(undefined, { project: { ...newModel("Pump house").project, sheet_no } })).svgs.map((svg) => texts(svg).filter((t) => / OF /.test(t)));
    for (const empty of [undefined, "", "  "]) expect(sheet(empty)).toEqual([["1 OF 2"], ["2 OF 2"]]);
    expect(sheet("4 OF 26")).toEqual([["4 OF 26"], ["4 OF 26"]]);
  });

  it("REMARK names the cabinet, on the first sheet only", () => {
    const remark = (brand: string, model: string) => pages(layout((c) => { Object.assign(c, { brand, model }); })).svgs.map((svg) => texts(svg).filter((t) => t.startsWith("CABINET DRAWING")));
    expect(remark("Acme", "EX-06a")).toEqual([["CABINET DRAWING: ACME EX-06a"], []]);
    expect(remark("", "EX-06")).toEqual([["CABINET DRAWING: EX-06"], []]);
    expect(remark("A<b>&", "x")).toEqual([["CABINET DRAWING: A&lt;B&gt;&amp; x"], []]); // text, never markup
  });

  it("the cabinet has no part tags and no row heights, the panel has both", () => {
    const [cabinet, panel] = pages().svgs.map(texts);
    for (const t of ["PLC01", "B101", "200"]) { expect(cabinet).not.toContain(t); expect(panel).toContain(t); }
    expect(cabinet).toEqual(expect.arrayContaining(["FRONT VIEW", "INNER VIEW", "PLATE VIEW", "SIDE VIEW", "600", "901", "250", "WIRE DUCT 40X60 MM"]));
  });

  it("the second is the sheet that everybody knows, with its scale, its number and the nuts", () => {
    for (const paper of ["A3", "A4"] as const) {
      const m = layout(), { svgs, scales } = pages(m, paper), known = composePageSvg(m, LIB, paper).svg;
      const same = texts(svgs[1]).map((t) => (t === `1:${scales[1]}` ? "NOT TO SCALE" : t)).filter((t) => t !== "2 OF 2");
      expect(same.sort()).toEqual(texts(known).sort());
      const [, em] = /font-size="([\d.]+)"[^>]*>PLC01</.exec(svgs[1])!;
      expect((Number(em) * 0.716) / scales[1]).toBeCloseTo(0.8, 2); // the tags are as large on the paper
    }
  });

  it("the panel is in the middle, as large as the longer side allows", () => {
    for (const size of [{ width_mm: 550, height_mm: 800 }, { width_mm: 3000, height_mm: 400 }, { width_mm: 400, height_mm: 460 }]) {
      const m = layout(undefined, {}, size), { svgs, scales, pageW } = pages(m), [, x, y] = /<g transform="translate\(([\d.]+) ([\d.]+)\)/.exec(svgs[1])!.map(Number);
      const n = scales[1], dims = Math.min(1, n / 5), left = x - (46 * dims) / n, wide = (46 * dims + size.width_mm + 90 * dims) / n; // its height at the left, the row heights at the right
      expect(left + wide / 2).toBeCloseTo(pageW / 2, 1);
      expect(left).toBeGreaterThan(14.98 - 3); // 3 of the 10 mm of air inside the frame
      expect(y + (size.height_mm + 30 * dims) / n / 2).toBeCloseTo((14.83 + 258.49) / 2, 1); // its width below
    }
    expect(pages(layout(undefined, {}, { width_mm: 3000, height_mm: 400 })).scales[1]).toBe(8);
  });

  it("the size of the plate is beside it, and no plate gets a smaller scale for that", () => {
    const sheet = (width_mm: number, height_mm: number) => pages(layout(undefined, {}, { width_mm, height_mm }));
    const plates = [[400, 460], [450, 487], [750, 1105], [750, 1164], [1200, 1200], [550, 1218], [700, 1500], [495, 1906], [1095, 1906], [1600, 2400]];
    expect(plates.map(([w, h]) => sheet(w, h).scales[1])).toEqual([2, 2, 5, 5, 5, 5, 8, 8, 8, 10]);
    for (const [w, h] of plates) {
      const { svgs, scales, pageH } = sheet(w, h), n = scales[1], [, , y] = /<g transform="translate\(([\d.]+) ([\d.]+)\)/.exec(svgs[1])!.map(Number);
      expect(texts(svgs[1])).toEqual(expect.arrayContaining([String(w), String(h)]));
      expect(y).toBeGreaterThan(14.83 - 3.01);
      expect(y + (h + 30 * Math.min(1, n / 5)) / n).toBeLessThan(258.49 + 3.01);
      expect(pageH).toBe(297);
    }
    // the sizes get 3 mm of the air on each side, not more
    expect([[550, 1219], [1844, 400], [1845, 400], [700, 1967], [700, 1968]].map(([w, h]) => sheet(w, h).scales[1])).toEqual([8, 5, 8, 8, 10]);
  });

  it("titles are bold, the height reads from bottom to top", () => {
    const [first] = pages().svgs;
    expect(first.match(/font-weight="bold">(FRONT VIEW|INNER VIEW|PLATE VIEW|SIDE VIEW)</g)).toHaveLength(4);
    expect(first).toMatch(/transform="rotate\(-90 [\d.]+ [\d.]+\)">901</);
  });

  it("fans and filters are only on the first one, and nothing else of it changes", () => {
    const m = layout((c) => { c.geometry.body.depth_mm = 600; }); // so deep that the longer title needs no more room
    const on = (options: Partial<InCabinet["cabinet"]>) => pages({ ...m, cabinet: { ...m.cabinet, ...options } });
    const plain = on({}), fan = on({ fans: [{ side: "right", inch: 4, y_mm: 225 }] }), both = on({ fans: [{ side: "right", inch: 4, y_mm: 225 }], filters: [{ side: "left", inch: 4, y_mm: 700 }] });
    expect([fan.svgs[1], both.svgs[1]]).toEqual([plain.svgs[1], plain.svgs[1]]);
    expect([fan, both].map((p) => texts(p.svgs[0]).filter((t) => / in\.|SIDE/.test(t)).sort())).toEqual([["FAN 4 in.", "SIDE VIEW, RIGHT"], ["FAN 4 in.", "FILTER 4 in.", "SIDE VIEW, LEFT", "SIDE VIEW, RIGHT"]]);
    const added = fan.svgs[0].replace(/<rect [^>]*width="150" height="150" fill="#fff"\/><path [^>]*\/><text [^>]*>FAN 4 in\.<\/text>/, "").replace("SIDE VIEW, RIGHT", "SIDE VIEW");
    expect(added).toBe(plain.svgs[0]);
    const line = /width="150" height="150" fill="#fff"\/><path [^>]*stroke-width="([\d.]+)"/.exec(fan.svgs[0])![1];
    expect(Number(line)).toBeCloseTo(0.16 * fan.scales[0], 3); // as strong as the lines of the front, not as thin as those of a side
  });

  it("spec lines are only on the first one, at the lower right, and all in one font", () => {
    const m = layout(), lines = ["สี RAL 7032", "Electro Galvanized Coated", "", "<b> & co"], [now, before] = [pages({ ...m, cabinet: { ...m.cabinet, lines } }), pages(m)];
    const made = [...now.svgs[0].matchAll(/<text [^>]*font-family="Tahoma, sans-serif"[^>]*>([^<]*)</g)].map((t) => t[1]);
    expect(made).toEqual(["- สี RAL 7032", "- Electro Galvanized Coated", "- &lt;b&gt; &amp; co"]);
    expect(now.svgs[1]).toBe(before.svgs[1]);
    const english = pages({ ...m, cabinet: { ...m.cabinet, lines: ["COLOUR RAL 7032"] } }).svgs[0];
    expect([texts(english).includes("- COLOUR RAL 7032"), english.includes("Tahoma")]).toEqual([true, false]);
  });

  it("panel only is as ever: no nuts, no cabinet", () => {
    const m = layout(), { cabinet: _, ...without } = m;
    expect(composePageSvg(m, LIB, "A3")).toEqual(composePageSvg(without, LIB, "A3"));
    expect(renderToSvg(m, LIB)).toBe(renderToSvg(without, LIB));
    expect(nuts(composePageSvg(m, LIB, "A3").svg)).toEqual([]);
  });
});

describe("the panel in the cabinet", () => {
  it("is in the middle of the place of the maker's own one", () => {
    const place = (width_mm: number, height_mm: number) => /<g transform="translate\(([-\d.]+) ([-\d.]+)\)"><(?:defs|rect)/.exec(pages(layout(undefined, {}, { width_mm, height_mm })).svgs[0])!.slice(1).map(Number);
    expect(place(550, 800)).toEqual([25, 50]);
    expect(place(400, 700)).toEqual([100, 100]);
    expect(place(650, 900)).toEqual([-25, 0]);
  });

  it("the maker's own one is not drawn. What goes over its edge is, as far as the panel of this layout doesn't hide it", () => {
    const own = "M25 50L575 50L575 850L25 850Z", nut = "M50 63A5 5 0 0 0 45 58", rim = "M20 60L580 60L580 840L20 840Z", bracket = "M10 40L40 70";
    const beside = "M20 60L25 60M575 60L580 60L580 840L575 840M25 840L20 840L20 60M10 40L25 55";
    for (const [size, seen] of [[{ width_mm: 550, height_mm: 800 }, beside], [{ width_mm: 300, height_mm: 500 }, rim + bracket]] as const) {
      const [first, second] = composeCabinetPages(layout(undefined, {}, size), LIB, { ...examplePictures(), front: own, inner: own + rim + nut + bracket }, "A3").svgs;
      expect(first).toContain(`<path d="${seen}" fill="none"`);
      expect(first.split(own)).toHaveLength(2); // the front keeps all of its lines
      expect(second).not.toContain(rim);
    }
  });

  it("the nuts stay in their place; one that isn't behind the panel is only in the cabinet", () => {
    const at = (size: { width_mm: number; height_mm: number }) => pages(layout(undefined, {}, size)).svgs.map(nuts);
    const own = [[20, 13, 7], [530, 13, 7], [20, 787, 7], [530, 787, 7]];
    expect(at({ width_mm: 550, height_mm: 800 })).toEqual([own, own]);
    expect(at({ width_mm: 500, height_mm: 800 })).toEqual([own.map(([x, y, r]) => [x - 25, y, r]), []]);
    expect(at({ width_mm: 520, height_mm: 800 })[1]).toHaveLength(4);
  });

  it("they are thin, grey, and have short dashes: 0.5 mm on the paper at every scale", () => {
    for (const paper of ["A3", "A4"] as const) {
      const { svgs, scales } = pages(layout(), paper);
      svgs.forEach((svg, i) => {
        const [, colour, w, dash] = /<circle [^>]*stroke="(#\w+)" stroke-width="([\d.]+)" stroke-dasharray="([\d. ]+)"/.exec(svg)!;
        expect([colour, Number(w) / scales[i], ...dash.split(" ").map((d) => Number(d) / scales[i])]).toEqual(["#6b7280", expect.closeTo(0.18, 3), expect.closeTo(0.5, 3), expect.closeTo(0.32, 3)]);
      });
    }
  });

  it("no cabinet nuts: none on both", () => { expect(pages(layout((c) => { c.geometry.nuts = []; })).svgs.map(nuts)).toEqual([[], []]); });
});

describe("lines on the paper", () => {
  const widths = (m: InCabinet, paper: "A3" | "A4") => {
    const { svgs, scales } = pages(m, paper);
    return svgs.map((svg, i) => [
      Number(/data-layer="PLATE"/.test(svg) && /stroke-width="([\d.]+)" data-layer="PLATE"/.exec(svg)![1]) / scales[i],
      Number(/stroke="#3559b3" stroke-width="([\d.]+)"/.exec(svg)![1]) / scales[i],
      Number(/stroke-width: ([\d.]+)/.exec(svg)![1]) / 100 / scales[i],
    ].map((w) => +w.toFixed(3)));
  };
  it("are as wide at every scale: plate, ducts, part drawings", () => {
    const at5 = [0.16, 0.08, 0.05];
    expect(widths(layout(), "A3")).toEqual([at5, at5]);
    expect(widths(layout(), "A4")).toEqual([at5, at5]);
  });

  it("the dashes of a size that nobody confirmed stay long, and a note on both sheets says what they are", () => {
    for (const paper of ["A3", "A4"] as const) {
      const { svgs, scales } = pages(withBox(layout()), paper);
      svgs.forEach((svg, i) => {
        const [, dash] = /stroke="#222" stroke-width="[\d.]+" stroke-dasharray="([\d. ]+)"/.exec(svg)!;
        expect(dash.split(" ").map((d) => +(Number(d) / scales[i]).toFixed(2))).toEqual([1.6, 1]);
        expect(texts(svg).filter((t) => t.includes("NOT CONFIRMED"))).toEqual(["LONG DASHES = SIZE NOT CONFIRMED"]);
      });
    }
    // without nuts it is the note that everybody knows
    const bare = pages(withBox(layout((c) => { c.geometry.nuts = []; }))).svgs;
    expect(bare.map((svg) => texts(svg).filter((t) => t.includes("NOT CONFIRMED")))).toEqual([["DASHED = SIZE NOT CONFIRMED"], ["DASHED = SIZE NOT CONFIRMED"]]);
    expect(pages().svgs.join("")).not.toContain("NOT CONFIRMED");
  });
});

describe("what the maker drew", () => {
  it("is on the sheet, view by view; a view without a picture is a plain outline", () => {
    const [first] = composeCabinetPages(layout(), LIB, { front: "M1 2L3 4", right: "M5 6L7 8" }, "A3").svgs;
    const drawn = [...first.matchAll(/<path d="([^"]*)" fill="none" stroke="#111" stroke-width="([\d.]+)"/g)];
    expect(drawn.map((p) => p[1])).toEqual(["M1 2L3 4", "M0 0L600 0L600 901L0 901Z", "M0 0L600 0L600 901L0 901Z", "M5 6L7 8"]);
    expect(drawn.map((p) => Number(p[2]) / 8)).toEqual([0.16, 0.16, 0.16, 0.12]); // mm on the paper; a side has many more lines
  });

  it("a cabinet with wrong sizes doesn't stop the export", () => {
    const m = layout((c) => { c.geometry.body.width_mm = 0; Object.assign(c.geometry.panel, { width_mm: -5, height_mm: 0 }); c.geometry.nuts[0].d_mm = -1; });
    const { svgs } = pages(m);
    for (const svg of svgs) { expect(svg).not.toMatch(/NaN|Infinity|undefined/); expect(svg).not.toMatch(/(?:width|height|r)="-/); }
  });
});

describe("what is on the doors", () => {
  const on = (kind: DoorPart["kind"], door: DoorPart["on"], x_mm: number, y_mm: number, more: Partial<DoorPart> = {}): DoorPart =>
    ({ id: `${kind}${x_mm}`, kind, on: door, x_mm, y_mm, width_mm: 29, height_mm: 29, tag: "", text: "", ...more });
  const doors = (...parts: DoorPart[]) => { const m = layout(); return { ...m, cabinet: { ...m.cabinet, parts } }; };
  /** Front, second door, inside, side. */
  const views = (svg: string) => svg.split(/(?=<g transform="translate\([-\d. ]+\) scale)/).slice(1);

  it("is in its view, in front of the lines, and on the first sheet only", () => {
    const m = doors(on("lamp", "front", 300, 200, { text: "R&D <1>" }), on("lamp", "door2", 300, 300, { tag: "H2" }), on("own", "inner", 560, 850, { lib_key: "plc", tag: "X3" }));
    const { svgs: [first, second], scales } = pages(m), all = views(first), without = pages({ ...m, cabinet: { drawing: m.cabinet.drawing } });
    expect(all.map((v) => ["R&amp;D &lt;1&gt;", "H2", "X3"].filter((t) => texts(v).includes(t)))).toEqual([["R&amp;D &lt;1&gt;"], ["H2"], ["X3"], []]);
    expect(second === without.svgs[1]).toBe(true);
    expect(scales).toEqual(without.scales);
    const front = all[0], lines = front.indexOf("<path"), white = front.indexOf('<rect x="285.5" y="185.5" width="29" height="29" fill="#fff"/>');
    expect(lines).toBeGreaterThan(0);
    expect(white).toBeGreaterThan(lines);
    expect(front.indexOf("<path", white)).toBeGreaterThan(white);
  });

  it("the letters under a part are 2.8 mm high on A3 at every scale, and smaller on A4 like all others", () => {
    const m = doors(on("lamp", "front", 300, 200, { tag: "H1" })), em = (paper: "A3" | "A4") => { const { svgs: [first], scales: [n] } = pages(m, paper); return Number(/font-size="([\d.]+)"[^>]*>H1</.exec(first)![1]) / n; };
    expect(em("A3")).toBeCloseTo(2.8, 2);
    expect(em("A4")).toBeCloseTo(2.8 * 297 / 420, 2);
  });

  it("a part of the library has its own drawing, and doesn't mix it with those of the panel", () => {
    const m = doors(on("own", "front", 300, 200, { lib_key: "plc" }), on("own", "door2", 300, 200, { lib_key: "plc" }), on("own", "front", 300, 500, { lib_key: "gone", tag: "X9" }));
    const [first] = pages(m).svgs, ids = [...first.matchAll(/<g id="([^"]+)"/g)].map((g) => g[1]);
    expect(ids).toEqual(["door0", "pt0"]);
    expect(first.match(/<use href="#door0"/g)).toHaveLength(2);
    expect(views(first)[0], "its outline is as wide as those on the panel").toContain('width="70" height="100" fill="#fff" stroke="#222" stroke-width="0.64"');
    expect(texts(views(first)[0])).toEqual(expect.arrayContaining(["X9", "PART", "MISSING"]));
    expect(first).toContain('fill="#fdecec"');
  });

  it("a size that nobody confirmed is dashed there too, and the first sheet says what that means", () => {
    const { svgs: [first, second] } = pages(doors(on("own", "front", 300, 200, { lib_key: "box" })));
    expect(views(first)[0]).toContain("stroke-dasharray");
    expect([first, second].map((s) => texts(s).filter((t) => t.includes("NOT CONFIRMED")))).toEqual([["LONG DASHES = SIZE NOT CONFIRMED"], []]);
  });

  it("the second door is seen through the glass of the front door", () => {
    const glass = { ...examplePictures(), front: `${rect(0, 0, 600, 901)}${roundRect(100, 100, 400, 600, 40)}` }, m = doors(on("lamp", "door2", 300, 300, { tag: "H2" }));
    const front = (pictures: CabinetPictures) => texts(views(composeCabinetPages(m, LIB, pictures, "A3").svgs[0])[0]);
    expect([front(glass).includes("H2"), front(examplePictures()).includes("H2")]).toEqual([true, false]);
  });

  it("a wire duct behind a part inside has no text", () => {
    const m = doors(on("own", "inner", 300, 70, { lib_key: "plc" })), ducts = (l: InCabinet) => texts(pages(l).svgs[0]).filter((t) => t.startsWith("WIRE DUCT")).length;
    expect(ducts(layout()) - ducts(m)).toBe(1); // the one at the top
  });

  it("is on the drawings without a frame, too", () => {
    const [first, second] = cabinetSvgs(doors(on("lamp", "front", 300, 200, { tag: "H1" })), LIB, examplePictures());
    expect([texts(first).includes("H1"), texts(second).includes("H1")]).toEqual([true, false]);
  });
});

describe("the drawings without a frame", () => {
  const [cabinet, panel] = cabinetSvgs(layout(), LIB, examplePictures());
  it("are in real mm: 1 unit is 1 mm", () => {
    const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(cabinet)!.map(Number);
    const [, outer] = /<g transform="scale\((\d+)\)/.exec(cabinet)!, views = [...cabinet.matchAll(/translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/g)];
    expect(views).toHaveLength(4);
    for (const v of views) expect(Number(outer) * Number(v[3])).toBeCloseTo(1, 9);
    expect(w).toBeGreaterThan(600 * 3 + 250);
    expect(h).toBeGreaterThan(901);
    expect(panel).toContain(`viewBox="0 0 686 830"`); // with the room for the sizes beside the plate
  });

  it("have the sizes and titles of the sheet, but no title block", () => {
    expect(texts(cabinet)).toEqual(expect.arrayContaining(["FRONT VIEW", "600"]));
    for (const svg of [cabinet, panel]) { expect(svg).not.toContain("REMARK"); expect(nuts(svg)).toHaveLength(4); }
    expect(texts(panel)).toContain("PLC01");
  });
});

it("each drawing brings its own part pictures", () => { // shown or printed together, one must not use those of the other
  for (const svg of [...pages().svgs, ...cabinetSvgs(layout(), LIB, examplePictures())]) {
    expect(svg.match(/<g id="pt0">/g)).toHaveLength(1);
    expect(svg.match(/<use href="#pt0"/g)).toHaveLength(4);
  }
});
