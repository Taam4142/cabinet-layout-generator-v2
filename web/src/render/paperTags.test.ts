import { describe, it, expect } from "vitest";
import { paperTags } from "./paperTags";
import { composePageSvg, type Paper } from "./page";
import { renderToSvg } from "./toSvg";
import { newModel } from "../model/factory";
import { addDuct, addElement, addSet, explodeGroup, updateDuct, updateElement } from "../model/edit";
import { boxesOverlap, type Box } from "../model/geometry";
import { placedBoxes } from "../model/overlap";
import { SEED_LIBRARY } from "../model/library";
import type { LayoutModel, Library, RectLibItem, RotDeg } from "../model/types";

const LIB: Library = {
  ...SEED_LIBRARY,
  box: { lib_key: "box", source: "rect", name: "POE SWITCH", width_mm: 60, height_mm: 60, custom: true } as RectLibItem,
};
const TERMINAL = "term_degson_2c_2_5", RELAY = "relay_24vdc_2c";

const put = (m: LayoutModel, key: string, tag: string, x: number, y: number, rot_deg: RotDeg = 0) => {
  const r = addElement(m, key, LIB, x, y);
  return updateElement(r.model, r.id, { tag, rot_deg });
};
const set = (m: LayoutModel, key: string, count: number, tag_start: string, x_mm: number, y_mm: number, tag_step = 1) =>
  addSet(m, key, count, { tag_start, tag_step, x_mm, y_mm }).model;
const duct = (m: LayoutModel, y_mm: number) => {
  const d = addDuct(m, "horizontal");
  return updateDuct(d.model, d.id, { y_mm, width_mm: 40 });
};

const scaleOn = (m: LayoutModel, paper: Paper) => Number(/scale\(([\d.]+)\)/.exec(composePageSvg(m, LIB, paper).svg)![1]);
/** The tags on the sheet: height of the capitals in mm of paper, and the box of the letters in mm of the plate. */
function tagsOn(m: LayoutModel, paper: Paper = "A3") {
  const scale = scaleOn(m, paper);
  const each = /<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)" text-anchor="(\w+)" data-layer="TEXT"( transform)?[^>]*>([^<]*)</g;
  return [...paperTags(m, LIB, scale).matchAll(each)].map(([, x, y, em, anchor, turned, text]) => {
    const high = 0.716 * +em, long = 0.62 * text.length * +em, from = anchor === "middle" ? -long / 2 : anchor === "end" ? -long : 0;
    const box: Box = turned ? { x: +x - high, y: +y - from - long, w: high, h: long } : { x: +x + from, y: +y - high, w: long, h: high };
    return { text, mm: high * scale, upright: !!turned, em: +em, box };
  });
}
const texts = (m: LayoutModel) => tagsOn(m).map((t) => t.text).sort();

/** Two rows of 200 mm between ducts, with wide and narrow parts, relays and terminal strips. */
const panel = (() => {
  let m = [0, 240, 480].reduce(duct, newModel("T"));
  m = put(put(put(m, "mcp_2p", "QF01", 70, 100), "term_fuse_holder", "F101", 106.1, 107), "plc_idec_FC6A_D16", "PLC01", 130, 90);
  m = set(set(m, RELAY, 12, "K1", 70, 340), TERMINAL, 12, "B101", 270, 355);
  return set(set(m, TERMINAL, 13, "1", 400, 355), TERMINAL, 13, "1", 468.9, 355); // two strips that touch
})();

describe("tags on paper", () => {
  it.each(["A3", "A4"] as const)("can be read on %s, and cover nothing", (paper) => {
    const tags = tagsOn(panel, paper);
    expect(tags).toHaveLength(3 + 12 + 2 + 2 + 2);
    for (const t of tags) {
      expect(t.mm, t.text).toBeGreaterThan(0.59); // 0.4 mm before, terminals 0.2 mm; F101 on A4 is the smallest
      expect(t.mm, t.text).toBeLessThan(0.81);
    }
    const parts = placedBoxes(panel, LIB).map((p) => p.box);
    tags.forEach((t, i) => {
      for (const box of [...parts, ...tags.slice(i + 1).map((o) => o.box)]) expect(boxesOverlap(t.box, box), t.text).toBe(false);
    });
  });

  it("flat on a wide part, upright on a narrow one; K1 and K12 look the same", () => {
    const tags = tagsOn(panel), look = (t: typeof tags[number]) => `${t.upright ? "upright" : "flat"} ${t.mm.toFixed(2)}`;
    const of = (text: string) => look(tags.find((t) => t.text === text)!);
    expect([of("QF01"), of("PLC01"), of("F101")]).toEqual(["flat 0.80", "flat 0.80", "upright 0.80"]);
    expect(new Set(tags.filter((t) => t.text.startsWith("K")).map(look)).size).toBe(1);
  });

  it("one long name doesn't make its neighbours small", () => {
    const row = duct(newModel("T"), 215); // 45 mm above the relays
    const m = put(put(put(row, RELAY, "WATER LEVEL RELAY 1", 100, 300), RELAY, "K1", 115.6, 300), RELAY, "K2", 131.2, 300);
    expect(tagsOn(m).filter((t) => t.text.length === 2).map((t) => t.mm.toFixed(2))).toEqual(["0.80", "0.80"]);
  });

  it("the text of a marker plate stays inside its plate", () => {
    const lib: Library = { lbl: { lib_key: "lbl", source: "rect", name: "", width_mm: 9.5, height_mm: 43.2, label_plate: true } as RectLibItem };
    const size = (tag: string) => {
      const r = addElement(newModel("T"), "lbl", lib, 100, 300);
      const [, em, turn] = /font-size="([\d.]+)"[^>]*rotate\((-?\d+)/.exec(paperTags(updateElement(r.model, r.id, { tag }), lib, 0.162))!;
      expect(turn).toBe("-90");
      return +em;
    };
    expect(size("AC-L") * 0.716 * 0.162).toBeCloseTo(0.8, 2);
    expect(size("WARNING-LAMP") * 0.62 * 12).toBeCloseTo(0.92 * 43.2, 2); // as long as the plate allows
    expect(size("ตู้ควบคุมปั๊มน้ำ")).toBe(size("ตควบคมปมนา")); // marks take no width
  });
});

describe("a terminal strip on paper", () => {
  const plain = newModel("T");

  it("shows its first and last number, at its two ends", () => {
    const [a, z] = tagsOn(set(plain, TERMINAL, 12, "B101", 100, 300));
    expect([a.text, z.text]).toEqual(["B101", "B112"]);
    expect(a.box.x).toBeGreaterThan(100);
    expect(a.box.x).toBeLessThan(103);
    expect(z.box.x + z.box.w).toBeLessThan(100 + 12 * 5.3);
    expect(z.box.x + z.box.w).toBeGreaterThan(97 + 12 * 5.3);
  });
  it("a set and the same terminals one by one look the same", () => {
    const m = set(plain, TERMINAL, 12, "B101", 100, 300);
    expect(paperTags(explodeGroup(m, m.groups[0].id, LIB), LIB, 0.162)).toBe(paperTags(m, LIB, 0.162));
  });
  it("two strips that touch: 13 and 1 don't read as 131", () => {
    const row = tagsOn(panel).filter((t) => /^\d+$/.test(t.text)).sort((a, b) => a.box.x - b.box.x);
    expect(row.map((t) => t.text)).toEqual(["1", "13", "1", "13"]);
    expect(row[2].box.x - (row[1].box.x + row[1].box.w)).toBeGreaterThan(0.4 * row[1].em);
  });
  it("every number where first and last don't say it all: L1 L2 L3, steps of 2, pairs, names, wide blocks", () => {
    expect(texts(set(plain, TERMINAL, 3, "L1", 100, 300))).toEqual(["L1", "L2", "L3"]);
    expect(texts(set(plain, TERMINAL, 4, "1", 100, 300, 2))).toEqual(["1", "3", "5", "7"]);
    expect(tagsOn(set(plain, TERMINAL, 2, "1", 100, 300)).map((t) => [t.text, t.upright])).toEqual([["1", false], ["2", false]]);
    expect(texts(["L", "N", "PE"].reduce((m, t, i) => put(m, TERMINAL, t, 100 + i * 5.3, 300), plain))).toEqual(["L", "N", "PE"]);
    expect(texts(set(plain, "term_block_40pin", 3, "TB1", 100, 300))).toEqual(["TB1", "TB2", "TB3"]);
  });
});

describe("a tag without room above its part", () => {
  const grounds = (m: LayoutModel) => paperTags(m, LIB, scaleOn(m, "A3")).split("<rect").length - 1;

  it("goes over the edge of the duct on a white ground, not over the text of the duct", () => {
    const m = put(put(duct(newModel("T"), 200), "mcp_2p", "QF01", 380, 243), RELAY, "K101", 420, 243); // 3 mm under the duct, below its text
    const [qf, k] = tagsOn(m);
    expect(qf.mm).toBeCloseTo(0.8, 2);
    expect(k.mm).toBeGreaterThan(0.5);
    for (const { box } of [qf, k]) {
      expect(box.y).toBeGreaterThan(220 + 0.358 * 24);
      expect(box.y + box.h).toBeLessThan(243);
    }
    expect(grounds(m)).toBe(2);
    expect(grounds(panel)).toBe(0);
  });
  it("its neighbours keep theirs above", () => {
    const fuse = put(newModel("T"), "fuse_holder", "", 100, 229); // right above the first of three breakers
    const three = [1, 2, 3].reduce((m, i) => put(m, "mcp_2p", `QF0${i}`, 64 + i * 36.1, 300), fuse);
    expect(tagsOn(three).filter((t) => t.box.y < 300).map((t) => t.text).sort()).toEqual(["QF02", "QF03"]);
  });
  it("goes on the part itself under another part, away from a name in the middle", () => {
    const turned = put(put(newModel("T"), TERMINAL, "1", 100, 300, 90), TERMINAL, "2", 100, 305.3, 90); // a vertical rail
    const two = tagsOn(turned).find((t) => t.text === "2")!;
    expect(two.box.y).toBeGreaterThan(305.3);
    expect(two.box.y + two.box.h).toBeLessThan(305.3 + 5.2);
    const [sw] = tagsOn(put(put(newModel("T"), "mcp_2p", "", 100, 215), "box", "SW1", 100, 300));
    expect(sw.box.y).toBeGreaterThan(300 + 30 + 5);
    expect(sw.box.y + sw.box.h).toBeLessThan(360);
  });
});

it("only paper is different: the editor's drawing and the SVG show every tag as before", () => {
  const svg = renderToSvg(panel, LIB);
  expect(svg).toMatch(/font-size="3.5" text-anchor="middle">PLC01</);
  expect(svg).toContain(">B105</text>");
  expect(composePageSvg(panel, LIB, "A3").svg).not.toContain(">B105</text>");
});
