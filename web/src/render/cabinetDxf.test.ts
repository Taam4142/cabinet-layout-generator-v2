import { describe, expect, it } from "vitest";
import { exampleCabinet } from "../model/cabinet.example";
import { readLines } from "../model/cabinetLines";
import type { InCabinet } from "../model/cabinetPanel";
import { circle, rect, roundRect } from "../model/cabinetSymbols";
import { newModel } from "../model/factory";
import type { Cabinet, CabinetPictures, DoorPart, Library } from "../model/types";
import { addRails } from "../model/rails";
import { dxfRequest } from "../service/dxfClient";
import { cabinetDxf, type CabinetDxf } from "./cabinetDxf";
import { composeCabinetPages } from "./cabinetPages";

const part = (lib_key: string, width_mm: number, height_mm: number, more = {}) => ({ lib_key, source: "rect" as const, name: lib_key.toUpperCase(), width_mm, height_mm, band: 1, ...more });
const LIB: Library = { relay: part("relay", 14, 80), box: part("box", 60, 60, { custom: true, confirm: true }), term: part("term", 5, 50, { band: 4 }) };
const at = (x_mm: number, y_mm: number, rot_deg: 0 | 90 = 0) => ({ x_mm, y_mm, rot_deg });

/** The invented cabinet (600 × 901 × 250, a second door, its own panel 550 × 800) with a small layout. All ids are written
 *  by hand: the service tests its DXF with this very request (cabinetDxf.example.json, service/test_in_cabinet.py). */
function layout(options: Omit<InCabinet["cabinet"], "drawing"> = {}, change: (c: Cabinet) => void = () => {}, plate = { width_mm: 550, height_mm: 800 }): InCabinet {
  const drawing = exampleCabinet(), m = newModel("ตู้ควบคุม 7", "tall_floor", exampleCabinet());
  change(drawing);
  const duct = (id: string, x: number, y: number, length_mm: number, width_mm: number, rot: 0 | 90) => ({ id, ...at(x, y, rot), length_mm, width_mm, label_h_mm: 60 });
  return {
    ...m, project: { ...m.project, id: "p1", drawing_no: "EX-1" }, plate: { ...m.plate, ...plate },
    ducts: [duct("left", 0, 0, plate.height_mm, 60, 90), duct("top", 60, 0, plate.width_mm - 60, 40, 0), duct("row", 60, 240, plate.width_mm - 60, 40, 0)],
    elements: [
      { id: "k1", lib_key: "relay", tag: "K1", ...at(100, 100), gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false },
      { id: "u1", lib_key: "box", tag: "", ...at(200, 100), gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false },
    ],
    groups: [{ id: "x1", kind: "set", lib_key: "term", count: 3, internal_gap_mm: 0.1, ...at(100, 320), tag_start: "X1", tag_step: 1, exploded: false, label_id: null }],
    labels: [{ id: "l1", text: "24VDC", anchor: "element:k1", dx_mm: 0, dy_mm: 90, rot_deg: 0 }],
    cabinet: { drawing, ...options },
  };
}
const outline = rect(0, 0, 600, 901), frame = rect(12, 45, 576, 844), lock = (y: number) => circle(40, y, 14) + circle(40, y, 5);
/** The inside: a frame, so low that the lamp hangs in front of the panel, the maker's own panel, and two brackets over its edge. */
const PICTURES: CabinetPictures = {
  front: `${outline}M-10 -20L610 -20L610 0${lock(150)}${lock(750)}`, door2: outline,
  inner: `${outline}${frame}${rect(25, 50, 550, 800)}M10 40L40 70M560 30A30 30 0 0 1 530 60`, right: rect(0, 0, 250, 901),
};
const ALL = { side: "right", lock: "handle", handle_y_mm: 400, master_key: "above", limit_switch: true, lamp: true } as const;
const on = (kind: DoorPart["kind"], door: DoorPart["on"], tag: string, x_mm: number, y_mm: number, width_mm: number, height_mm: number, more: Partial<DoorPart> = {}): DoorPart =>
  ({ id: `d${tag}`, kind, on: door, tag, x_mm, y_mm, width_mm, height_mm, text: "", ...more });
/** One of each kind, on both doors and inside. */
const PARTS: DoorPart[] = [
  on("plate", "front", "NP1", 300, 60, 200, 40, { text: "ตู้ควบคุม 7\nCONTROL CABINET" }), on("lamp", "front", "H1", 540, 60, 29, 29),
  on("hmi", "door2", "HMI01", 300, 300, 273, 211, { brand: "Samkoon", model: "SK-102QS" }), on("meter", "door2", "V1", 100, 500, 96, 96, { unit: "V" }),
  on("button", "door2", "PB1", 250, 600, 29, 29, { text: "START" }), on("selector", "door2", "S1", 370, 600, 29, 29, { text: "MAN AUTO" }),
  on("own", "door2", "Q1", 470, 480, 14, 80, { lib_key: "relay" }), on("own", "door2", "X9", 300, 780, 60, 60, { lib_key: "gone" }),
  on("own", "inner", "", 60, 780, 60, 60, { lib_key: "box" }),
];
/** One of each kind, on both sides. The maker drew only the right one. */
const COVERS = { fans: [{ side: "right", inch: 4, y_mm: 225 }], filters: [{ side: "left", inch: 4, y_mm: 700 }, { side: "right", inch: 4, y_mm: 500 }] } satisfies Partial<InCabinet["cabinet"]>;
/** In both columns. One of them has no Thai letters, but it stands beside some. */
const LINES = ["สี RAL 7032", "Electro Galvanized Coated", "", "- เหล็กหนา 1.4 mm.", "", "ขนาด 600 × 900 × 250 mm."];
/** The front door has a glass. */
const GLASS: CabinetPictures = { ...PICTURES, front: `${PICTURES.front}${roundRect(80, 100, 440, 600, 40)}` };
const dxf = (m = layout(), pictures = PICTURES) => cabinetDxf(m, LIB, pictures);
/** Where a place of the drawing is on the paper of a tab. */
const onPaper = ({ sheets }: CabinetDxf, i: number, x: number, y: number) => { const { n, area: a, ...s } = sheets[i]; return [s.x + (x - a.x - a.w / 2) / n, s.y + (y - a.y - a.h / 2) / n]; };
const near = (mm: number[]) => mm.map((v) => expect.closeTo(v, 1));
const numbers = (match: RegExpMatchArray) => match.slice(1).map(Number);

describe("the DXF of a panel in its cabinet", () => {
  const cases: [string, InCabinet, CabinetPictures][] = [
    ["with a second door", layout(), PICTURES], ["with every option", layout(ALL), PICTURES],
    ["with one door, and a smaller panel", layout({}, (c) => { delete c.geometry.views.door2; }, { width_mm: 400, height_mm: 460 }), PICTURES],
    ["with fans and filters on both sides", layout({ ...ALL, ...COVERS }), PICTURES], ["with a fan on the side that the maker didn't draw", layout({ fans: [{ side: "left", inch: 4, y_mm: 300 }] }), PICTURES],
    ["with spec lines below the views", layout({ lines: LINES }), PICTURES], ["with spec lines in English only", layout({ lines: ["COLOUR RAL 7032"] }), PICTURES],
    ["with spec lines beside the views", layout({ lines: LINES }, (c) => { c.geometry.body.height_mm = 2150; delete c.geometry.views.door2; }), PICTURES],
    ["with the left side only, and a panel that is too big", layout({}, (c) => { c.geometry.views.left = c.geometry.views.right; delete c.geometry.views.right; }, { width_mm: 700, height_mm: 1500 }), { ...PICTURES, left: PICTURES.right }],
  ];
  it.each(cases)("%s: everything is on its sheet where the PDF has it, at the same scale", (_name, m, pictures) => {
    const d = dxf(m, pictures), { svgs: [first, second], scales } = composeCabinetPages(m, LIB, pictures, "A3");
    expect(d.sheets.map((s) => s.n)).toEqual(scales);
    const views = [...first.matchAll(/<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale/g)].map(numbers);
    expect(d.views.map((v) => onPaper(d, 0, v.x, v.y))).toEqual(views.map(near));
    const lines = [...first.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" stroke="#111" stroke-width="0.13"\/>/g)].map(numbers);
    expect(readLines(d.lines).map(({ points: [a, b] }) => [...onPaper(d, 0, a.x, a.y), ...onPaper(d, 0, b.x, b.y)])).toEqual(lines.map(near));
    const texts = [...first.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)" fill="#111" ([^>]*)>([^<]*)</g)];
    for (const t of d.texts) {
      const [x, y] = onPaper(d, 0, t.x, t.y), same = texts.filter((o) => o[5] === t.text && Math.hypot(Number(o[1]) - x, Number(o[2]) - y) < 0.02);
      expect(same).toHaveLength(1);
      expect(t.em / scales[0]).toBeCloseTo(Number(same[0][3]), 2);
      expect([`text-anchor="${t.anchor}"`, t.bold && `font-weight="bold"`, t.turn && `rotate(${t.turn} `].every((a) => !a || same[0][4].includes(a))).toBe(true);
      expect(same[0][4].includes("Tahoma")).toBe(!!t.thai);
    }
    const spec = (m.cabinet.lines ?? []).filter(Boolean).length;
    expect(d.texts.length).toBe(d.views.length + 3 + 1 + spec); // titles, three sizes, the line about the dashes
    // the second sheet: the top left corner of the panel
    const [, x, y] = /<g transform="translate\(([-\d.]+) ([-\d.]+)\)/.exec(second)!.map(Number);
    expect(onPaper(d, 1, 0, 0)).toEqual(near([x, y]));
  });

  it("the cabinet stands left of the panel, on the same ground, and no sheet shows a part of the other drawing", () => {
    for (const [, m, pictures] of cases) {
      const { views, panel, sheets: [{ area: a }, { area: b }] } = dxf(m, pictures);
      for (const v of views) expect(v.y + v.height).toBeCloseTo(m.plate.height_mm, 1);
      expect(a.x + a.w).toBeLessThan(b.x - 50);
      expect([b.x < -46 * panel.size, b.y < 0, b.y + b.h > m.plate.height_mm + 30 * panel.size]).toEqual([true, true, true]); // no line is on the frame of the window
      const boxes = views.map((v) => ({ left: v.x, right: v.x + (v.view === "left" || v.view === "right" ? 250 : 600) }));
      boxes.slice(1).forEach((o, i) => expect(o.left).toBeGreaterThan(boxes[i].right));
      expect(Math.min(...boxes.map((o) => o.left))).toBeGreaterThan(a.x);
      expect(Math.max(...boxes.map((o) => o.right))).toBeLessThan(a.x + a.w);
    }
  });

  it("no line of the cabinet lies behind the panel", () => {
    const { views } = dxf(), inside = views.find((v) => v.view === "inner")!;
    expect(inside.lines).toBe(`${outline}${frame}M10 40L25 55M560 30A30 30 0 0 1 552.36 50`);
    expect(views.find((v) => v.view === "front")!.lines).toBe(PICTURES.front);
    expect(inside.panel).toMatchObject({ x: 25, y: 50, covered: [] });
    expect(views.filter((v) => v.panel)).toHaveLength(1);
  });

  it("the options are drawn, and what hangs in front of the panel says what it hides", () => {
    const { views } = dxf(layout(ALL)), of = (view: string) => views.find((v) => v.view === view)!;
    expect(of("inner").front.map((f) => f.name?.text)).toEqual(["LED T5", undefined]);
    expect(of("inner").front[0].area).toEqual({ x: 150, y: 46, w: 300, h: 24 });
    expect(of("inner").front[0].name).toEqual({ text: "LED T5", x: 300, y: expect.closeTo(63.73, 2), em: 16, anchor: "middle" });
    expect(of("inner").panel!.covered[0]).toEqual({ x: 125, y: -4, w: 300, h: 24 }); // from the corner of the panel
    expect(of("door2").front).toHaveLength(1);
    expect(of("front").lines).not.toContain(lock(150));
    for (const v of dxf().views) expect(v.front).toEqual([]);
  });

  it("a nut is a ring of short lines, so it looks the same in every program and on every sheet", () => {
    const { panel, views } = dxf(), small = views.find((v) => v.panel)!.panel!.nuts;
    for (const [nuts, n] of [[panel.nuts, 5], [small, 8]] as const) {
      const dashes = readLines(nuts), ring = dashes.filter(({ box }) => box.x < 100 && box.y < 100);
      expect(dashes).toHaveLength(4 * ring.length);
      for (const { points } of ring) for (const p of points) expect(Math.hypot(p.x - 20, p.y - 13)).toBeCloseTo(7, 1);
      const long = ring.map(({ points: p }) => p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0));
      for (const l of long) expect(l / n).toBeCloseTo(0.5, 0); // mm on the paper
      expect(long.reduce((a, b) => a + b, 0) / (2 * Math.PI * 7)).toBeCloseTo(0.61, 1); // and air between them
    }
    expect(dxf(layout({}, (c) => { c.geometry.nuts = []; })).panel).toMatchObject({ nuts: "", note: "DASHED = SIZE NOT CONFIRMED" });
    expect(panel.note).toBe("LONG DASHES = SIZE NOT CONFIRMED");
    const sure = layout();
    expect(dxf({ ...sure, elements: sure.elements.slice(0, 1) }).panel.note).toBe(""); // every size is confirmed
    expect(dxf(layout({}, (c) => { c.geometry.nuts = [{ x_mm: 20, y_mm: 13, d_mm: 4 }]; })).views[2].panel!.nuts.match(/M/g)).toHaveLength(3); // a small one is still a ring
  });

  it("the sizes beside the panel and its dashes fit the scale of its sheet", () => {
    const of = (width_mm: number, height_mm: number) => { const { panel, sheets } = dxf(layout({}, () => {}, { width_mm, height_mm })); return [sheets[1].n, panel.size, panel.dash]; };
    expect(of(550, 800)).toEqual([5, 1, 1]);
    expect(of(700, 1500)).toEqual([8, 1, 1.6]);
    expect(of(200, 300)).toEqual([2, 0.4, 0.4]);
  });

  it("the tabs are called and numbered like the pages of the PDF; what is typed for SHEET stays", () => {
    const tabs = (sheet_no?: string) => { const m = layout(); return dxf({ ...m, project: { ...m.project, sheet_no } }).sheets.map((s) => [s.tab, s.sheet_no, s.remark]); };
    expect(tabs()).toEqual([["CABINET", "1 OF 2", "CABINET DRAWING: ACME EX-06"], ["PANEL", "2 OF 2", ""]]);
    expect(tabs("4 OF 26").map((t) => t[1])).toEqual(["4 OF 26", "4 OF 26"]);
  });

  it("a view that the maker didn't draw is a plain outline; lines that nobody can read stop the export", () => {
    const { views } = dxf(layout(), { front: PICTURES.front });
    expect(views.map((v) => v.lines)).toEqual([PICTURES.front, outline, outline, rect(0, 0, 250, 901)]);
    expect(dxf(layout(), { ...PICTURES, door2: "" }).views[1].lines).toBe("");
    expect(() => dxf(layout(), { ...PICTURES, right: "M0 0H250V901H0Z" })).toThrow("can't be read");
  });

  it("what is on the doors has the places, the lines and the letters of the PDF", () => {
    for (const options of [{}, ALL]) {
      const m = layout({ ...options, parts: PARTS }), { views, sheets: [{ n }] } = dxf(m, GLASS), [first] = composeCabinetPages(m, LIB, GLASS, "A3").svgs;
      const groups = first.split(/(?=<g transform="translate\([-\d. ]+\) scale)/).slice(1);
      // front: plate, lamp and their 3 lines, and behind the glass all but the red box, with 7 texts
      expect(views.map((v) => v.door?.length ?? 0)).toEqual([5 + 5 + 7, 6 + 7, 1, 0]);
      views.forEach((v, i) => {
        for (const p of v.door ?? []) {
          if ("text" in p) expect(groups[i]).toMatch(new RegExp(`<text x="${p.x}" y="${p.y}" font-size="${p.em}" text-anchor="middle"${p.bold ? ' font-weight="bold"' : ""} data-layer="TEXT">${p.text}</text>`));
          else if (p.red) expect(groups[i]).toContain(`<rect x="${p.red.box.x}" y="${p.red.box.y}" width="${p.red.box.w}" height="${p.red.box.h}" fill="#fdecec"`);
          else expect(groups[i]).toContain(`<rect x="${p.area.x}" y="${p.area.y}" width="${p.area.w}" height="${p.area.h}" fill="#fff"/>${p.lines && `<path d="${p.lines}"`}`);
        }
      });
      expect(n).toBe(8);
    }
  });

  it("fans and filters have the places, the lines and the letters of the PDF; the side that the maker didn't draw is there, in the mirror", () => {
    for (const options of [{}, ALL]) {
      const m = layout({ ...options, ...COVERS }), { views } = dxf(m), [first] = composeCabinetPages(m, LIB, PICTURES, "A3").svgs, [left, right] = views.slice(-2);
      expect(views.map((v) => v.view)).toEqual(["front", "door2", "inner", "left", "right"]);
      expect(views.map((v) => v.door?.map((p) => ("text" in p ? p.text : "lines")))).toEqual([undefined, undefined, undefined, ["lines", "FILTER 4 in."], ["lines", "lines", "FAN 4 in.", "FILTER 4 in."]]);
      const groups = first.split(/(?=<g transform="translate\([-\d. ]+\) scale)/).slice(-2);
      [left, right].forEach((v, i) => {
        expect(groups[i]).toContain(`<path d="${v.lines}"`);
        for (const p of v.door!) {
          if ("text" in p) expect(groups[i]).toContain(`<text x="${p.x}" y="${p.y}" font-size="${p.em}" text-anchor="middle" data-layer="TEXT">${p.text}</text>`);
          else expect(groups[i]).toContain(`<rect x="${p.area.x}" y="${p.area.y}" width="150" height="150" fill="#fff"/><path d="${p.lines}"`);
        }
      });
      expect(readLines(left.lines)[0].box).toEqual({ x: 0, y: 0, w: 250, h: 901 });
    }
    const symbols = dxf(layout({ ...ALL, ...COVERS })).views.slice(-2).map((v) => readLines(v.lines).map((l) => l.box)); // the handle is in front of the door, on both
    expect(symbols.map((b) => [Math.min(...b.map((o) => o.x)), Math.max(...b.map((o) => o.x + o.w))])).toEqual([[0, 292], [-42, 250]]);
  });

  it("spec lines are in real mm beside the drawing, in the corner of its sheet, all in the font of the Thai ones", () => {
    const { texts, sheets: [{ n, area }] } = dxf(layout({ lines: LINES })), block = texts.filter((t) => t.anchor === "start");
    expect(block.map((t) => [t.text, t.thai, t.em / n])).toEqual(["- สี RAL 7032", "- Electro Galvanized Coated", "- เหล็กหนา 1.4 mm.", "- ขนาด 600 × 900 × 250 mm."].map((text) => [text, true, 4.2]));
    for (const t of block) expect([t.x > area.x + area.w / 2, t.x < area.x + area.w, t.y > area.y + 0.8 * area.h, t.y < area.y + area.h]).toEqual([true, true, true, true]);
    expect(dxf(layout({ lines: ["COLOUR RAL 7032"] })).texts.filter((t) => "thai" in t)).toEqual([]); // Arial, as all the rest
  });

  it("without parts on the doors the request is as before: an older service understands it", () => {
    expect(JSON.stringify(dxf(layout(ALL)))).not.toContain('"door"');
    expect(dxf(layout({ ...ALL, parts: [PARTS[0]] })).views.map((v) => "door" in v)).toEqual([true, false, false, false]);
  });

  it("the service tests its DXF with this request, so both sides fit together", async () => {
    const bare = layout({ ...ALL, ...COVERS, parts: PARTS, lines: LINES, bom: { "limit switch": { manufacturer: "ผู้ผลิต", model: "SW-1" } } });
    const m = { ...bare, rails: addRails(bare, LIB).rails!.map((r, i) => ({ ...r, id: `r${i}` })) }, request = dxfRequest(m, LIB, "1:1", cabinetDxf(m, LIB, GLASS));
    await expect(`${JSON.stringify(request, null, 1)}\n`).toMatchFileSnapshot("./cabinetDxf.example.json");
  });
});
