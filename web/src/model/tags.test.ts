import { describe, it, expect } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { collapseTags, panelTags, repeatedTags, setTags, stepTag, tagsOf } from "./tags";
import { validate } from "./validate";
import { addElement, addLabelPlate, addSet, explodeGroup, updateElement } from "./edit";
import { newModel } from "./factory";
import { SEED_LIBRARY as LIB } from "./library";
import type { LayoutModel } from "./types";

describe("stepTag", () => {
  it("steps the numeric suffix keeping prefix + zero-pad", () => {
    expect(stepTag("B101", 0)).toBe("B101");
    expect(stepTag("B101", 1)).toBe("B102");
    expect(stepTag("B099", 2)).toBe("B101");
    expect(stepTag("R001", 9)).toBe("R010");
    expect(stepTag("X", 3)).toBe("X3");
  });
  it("a set's tags as one text", () => {
    const tags = (count: number, tag_start: string | null, tag_step = 1) =>
      setTags({ ...addSet(newModel("T"), "term_degson_2c_2_5", count, { tag_start: tag_start ?? undefined }).model.groups[0], tag_start, tag_step });
    expect(tags(12, "B101")).toBe("B101-B112");
    expect(tags(3, "B101", 2)).toBe("B101-B105");
    expect(tags(1, "B101")).toBe("B101");
    expect(tags(0, "B101")).toBe("B101");
    expect(tags(5, null)).toBe("");
  });
});

const strip = (m: LayoutModel, count: number, tag_start: string, tag_step = 1) =>
  addSet(m, "term_degson_2c_2_5", count, { tag_start, tag_step }).model;
const part = (m: LayoutModel, tag: string, key = "relay_24vdc_2c") => {
  const { model, id } = addElement(m, key, LIB);
  return updateElement(model, id, { tag });
};

describe("tags in short", () => {
  it("every tag of a set", () => {
    expect(tagsOf(strip(newModel("T"), 3, "B101", 2).groups[0])).toEqual(["B101", "B103", "B105"]);
    expect(tagsOf(strip(newModel("T"), 2, "").groups[0])).toEqual([]);
  });
  it("three or more in a row are a range", () => {
    expect(collapseTags(["B101", "B102", "B103", "B105", "B106"])).toEqual(["B101-B103", "B105", "B106"]);
  });
});

describe("a tag that is on the plate more than once", () => {
  it("counts the parts on the doors, too", () => {
    const lamp = (id: string, tag: string) => ({ id, tag, kind: "lamp" as const, on: "front" as const, x_mm: 100, y_mm: 200, width_mm: 29, height_mm: 29, text: "" });
    const m = strip(part(newModel("T"), "K1"), 3, "B101"), on = { ...m, cabinet: { drawing: exampleCabinet(), parts: [lamp("a", "H1"), lamp("b", "K1"), lamp("c", "B102"), lamp("d", "H1")] } };
    expect(repeatedTags(on, LIB).map(({ tags, ids }) => [tags, ids.slice(-1)])).toEqual([[["K1"], ["b"]], [["B102"], ["c"]], [["H1"], ["d"]]]);
    expect(panelTags(on)).toEqual(["K1", "B101", "B102", "B103"]);
    const warnings = validate(on, LIB).filter((i) => i.code === "TAG_TWICE").map((i) => [i.message, i.ref]);
    expect(warnings).toContainEqual(['"H1" is used twice: pilot lamp at X 100, Y 200, pilot lamp at X 100, Y 200', "d"]);
    expect(warnings).toHaveLength(3);
  });

  const twice = (m: LayoutModel) => repeatedTags(m, LIB).map(({ tags, ids }) => [collapseTags(tags).join(), ids.length]);

  it("two strips with the same tags are one line, not one for each terminal", () => {
    expect(twice(strip(strip(newModel("T"), 12, "B101"), 12, "B101"))).toEqual([["B101-B112", 2]]);
  });
  it("two strips that overlap in part: only the tags they share", () => {
    expect(twice(strip(strip(newModel("T"), 12, "B101"), 11, "B110"))).toEqual([["B110-B112", 2]]);
  });
  it("two parts, a part and a strip, and one strip that doesn't count up", () => {
    expect(twice(part(part(part(newModel("T"), "RL1"), "RL1 "), "RL1"))).toEqual([["RL1", 3]]);
    expect(twice(part(strip(newModel("T"), 12, "B101"), "B105"))).toEqual([["B105", 2]]);
    expect(twice(strip(newModel("T"), 4, "B101", 0))).toEqual([["B101", 4]]);
  });
  it("different tags, an exploded set, and no tag at all are fine", () => {
    const m = strip(strip(newModel("T"), 12, "B101"), 12, "B113");
    expect(twice(part(part(m, ""), ""))).toEqual([]);
    expect(twice(explodeGroup(m, m.groups[0].id, LIB))).toEqual([]);
  });
  it("a name and a terminal number alone may repeat, and so may a label plate", () => {
    expect(twice(part(part(newModel("T"), "PE"), "PE"))).toEqual([]);
    expect(twice(part(part(newModel("T"), "MCP 2P"), "MCP 2P"))).toEqual([]);
    expect(twice(strip(strip(newModel("T"), 16, "1"), 16, "1"))).toEqual([]);
    const plate = (m: LayoutModel) => {
      const stopper = addElement(m, "term_stopper", LIB);
      const { model, id, part: item } = addLabelPlate(stopper.model, stopper.id, LIB)!;
      return { model: updateElement(model, id, { tag: "TB01" }), item };
    };
    const a = plate(newModel("T")), b = plate(a.model);
    const lib = { ...LIB, [a.item.lib_key]: a.item, [b.item.lib_key]: b.item };
    expect(b.model.elements.filter((e) => e.tag === "TB01")).toHaveLength(2);
    expect(repeatedTags(b.model, lib)).toEqual([]);
  });
});
