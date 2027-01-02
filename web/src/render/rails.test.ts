import { describe, expect, it } from "vitest";
import { addRails, railLines } from "../model/rails";
import { newModel } from "../model/factory";
import type { Element, LayoutModel, Library } from "../model/types";
import { dxfRequest } from "../service/dxfClient";
import { composePageSvg } from "./page";
import { paperTags } from "./paperTags";
import { renderToSvg } from "./toSvg";

const LIB: Library = {
  relay: { lib_key: "relay", source: "rect", name: "Relay", band: 3, width_mm: 20, height_mm: 80 },
  term: { lib_key: "term", source: "rect", name: "Terminal", band: 4, width_mm: 5, height_mm: 50 },
};
const at = (tag: string, x_mm: number, y_mm: number, rot_deg = 0): Element => ({ id: tag, lib_key: "relay", tag, x_mm, y_mm, rot_deg, gap_before_mm: 0.1, clearance_to_duct_mm: 3, group_id: null, locked: false });
const layout = (elements: Element[], more: Partial<LayoutModel> = {}): LayoutModel => addRails({ ...newModel("T"), elements, ...more }, LIB);
const texts = (svg: string) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*text-anchor="(\w+)"[^>]*>([^<]+)</g)].map(([, x, y, anchor, text]) => ({ x: +x, y: +y, anchor, text }));

describe("DIN rails in the drawing", () => {
  const m = layout([at("K1", 70, 300), at("K2", 90.1, 300)]);

  it("on top of the ducts, and the parts come after them, so they hide them", () => {
    const svg = renderToSvg(m, LIB), places = ['data-layer="DUCT"', 'data-layer="RAIL"', 'data-layer="EQUIP"'].map((l) => svg.lastIndexOf(l));
    expect([places[0] < places[1], places[1] < svg.indexOf('data-layer="EQUIP"')]).toEqual([true, true]);
    expect(svg).toContain(railLines(m, LIB)[0].path);
    expect(composePageSvg(m, LIB, "A3").svg).toContain(railLines(m, LIB)[0].path);
  });

  it("the DXF gets the same lines; a layout without rails is sent as before", () => {
    expect(dxfRequest(m, LIB, "1:1").rails).toBe(railLines(m, LIB)[0].path);
    const { rails: _, ...bare } = m;
    expect(Object.keys(dxfRequest(bare, LIB, "1:1"))).toEqual(["model", "library", "scale", "bom", "marks"]);
    expect(renderToSvg(bare, LIB)).not.toContain("RAIL");
  });
});

describe("tags on an upright rail", () => {
  const stack = [0, 1, 2].map((i) => at(`K${i + 1}`, 300, 200 + i * 20.1, 90)), m = layout(stack);
  const set = layout([], { groups: [{ id: "g", kind: "set", lib_key: "term", count: 12, internal_gap_mm: 0.1, tag_start: "1", tag_step: 1, x_mm: 300, y_mm: 200, rot_deg: 270, exploded: false, label_id: null }] });

  it("stand at the left of their parts, and above them where there is no such rail", () => {
    const tags = texts(renderToSvg(m, LIB)).filter((t) => /^K\d/.test(t.text));
    expect(tags.map((t) => [t.text, t.x, t.anchor])).toEqual([["K1", 297.5, "end"], ["K2", 297.5, "end"], ["K3", 297.5, "end"]]);
    expect(texts(renderToSvg({ ...m, rails: [] }, LIB)).filter((t) => /^K/.test(t.text)).every((t) => t.anchor === "middle")).toBe(true);
    expect(dxfRequest(m, LIB, "1:1").beside).toEqual(["K1", "K2", "K3"]);
  });

  it("on paper, too; a strip shows its first and its last number", () => {
    expect(texts(paperTags(m, LIB, 0.16)).map((t) => [t.text, t.x, t.anchor])).toEqual([["K1", 297.5, "end"], ["K2", 297.5, "end"], ["K3", 297.5, "end"]]);
    const two = texts(paperTags(set, LIB, 0.16));
    expect(two.map((t) => t.text)).toEqual(["1", "12"]);
    expect([two[0].y > 200, two[1].y <= 200 + 12 * 5.1]).toEqual([true, true]);
  });
});
