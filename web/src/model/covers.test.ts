import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import type { SideAreas } from "./cabinetSides";
import {
  addCover, changeCover, countCovers, coverBox, coverIssues, coverLetters, coverModel, coverRange, coversAfter, coversOf, deepCover, drawnCovers, isCover, moveCovers, neverFits, noMore, removeCovers, settleCovers, type SideRoom,
} from "./covers";
import { lettersHigh } from "./doorLetters";
import type { Cover, LayoutCabinet } from "./types";

/** An invented cabinet of 800 × 1200 × 300: 275 of each side are behind the door, from 35 to 1180. */
const drawing = (height_mm = 1200) => { const c = exampleCabinet(); return { ...c, geometry: { ...c.geometry, body: { width_mm: 800, height_mm, depth_mm: 300 } } }; };
const side = (x: number, w: number, y = 35, h = 1145) => ({ x, y, w, h });
const AREAS: SideAreas = { left: side(2, 275), right: side(23, 275) };
const AIR = 31, ROOM: SideRoom = { areas: AREAS, air: AIR };
const narrow = (w: number, h = 1145): SideRoom => ({ areas: { left: side(2, w, 35, h), right: side(23, w, 35, h) }, air: AIR });
const bare = (): LayoutCabinet => ({ drawing: drawing() });
const on = (sideOf: Cover["side"], inch: Cover["inch"], y_mm: number): Cover => ({ side: sideOf, inch, y_mm });
const fan = (...fans: Cover[]): LayoutCabinet => ({ ...bare(), fans });
const both = (fans: Cover[], filters: Cover[]): LayoutCabinet => ({ ...bare(), fans, filters });
/** No two of them on one side touch, and each has its text. */
const apart = (c: LayoutCabinet, air: number) => coversOf(c).every((a, i, all) => all.slice(0, i).every((b) => a.side !== b.side || Math.abs(a.y_mm - b.y_mm) >= (a.mm + b.mm) / 2 + air));

describe("how many", () => {
  it("the first fan goes to the top of the right side, the first filter to the bottom of the left side, as in the engineer's design", () => {
    expect(countCovers(bare(), "fan", 1, ROOM).fans).toEqual([on("right", 6, 300)]);
    expect(countCovers(bare(), "filter", 1, ROOM).filters).toEqual([on("left", 4, 930)]);
  });

  it("the second one goes to the other side, and is as large as the first one", () => {
    expect(countCovers(bare(), "fan", 2, ROOM).fans).toEqual([on("right", 6, 300), on("left", 6, 300)]);
    expect(countCovers(fan(on("left", 4, 500)), "fan", 2, ROOM).fans).toEqual([on("left", 4, 500), on("right", 4, 300)]);
  });

  it("fewer: the last one goes. Without one nothing of it is left in the project", () => {
    const two = both([on("right", 6, 300), on("left", 4, 400)], [on("left", 4, 930)]);
    expect(countCovers(two, "fan", 1, ROOM)).toEqual(both([on("right", 6, 300)], [on("left", 4, 930)]));
    expect(countCovers(two, "fan", 0, ROOM)).toEqual({ ...bare(), filters: [on("left", 4, 930)] });
    expect("fans" in countCovers(two, "fan", 0, ROOM)).toBe(false);
    expect(countCovers(two, "fan", 2, ROOM)).toEqual(two);
  });

  it("a 6 inch one only where it fits behind the door", () => {
    expect(countCovers(bare(), "fan", 1, narrow(226)).fans).toEqual([on("right", 4, 300)]);
    expect(countCovers(bare(), "fan", 1, narrow(255)).fans![0].inch).toBe(6);
    expect(countCovers(bare(), "fan", 1, narrow(254.9)).fans![0].inch).toBe(4);
    expect(countCovers(bare(), "fan", 1, { ...ROOM, areas: { ...AREAS, right: side(23, 275, 35, 200) } }).fans).toEqual([on("right", 4, 160)]); // too low for it, too
  });

  it("says why there can't be one more", () => {
    const two = both([on("right", 6, 300), on("left", 6, 300)], [on("left", 4, 930)]), deep = (c: LayoutCabinet, depth_mm: number) => { c.drawing.geometry.body.depth_mm = depth_mm; return c; };
    expect([noMore(two, "fan", ROOM), noMore(two, "filter", ROOM), noMore(bare(), "fan", ROOM), noMore(bare(), "fan", null)]).toEqual(["2 are the most", "", "", "The drawing of the cabinet is still on its way"]);
    for (const c of [bare(), two]) expect(noMore(deep(c, 150), "fan", ROOM)).toBe("This cabinet is not deep enough: 150 mm with its door, and the smallest cover is 150 mm wide");
    expect([169.9, 170].map((mm) => !!noMore(deep(bare(), mm), "fan", ROOM))).toEqual([true, false]);
  });

  it("a size is only locked when the cabinet isn't deep enough for it. Where the app finds too little room it warns", () => {
    const of = (depth_mm: number) => { const c = drawing(); c.geometry.body.depth_mm = depth_mm; return [neverFits(4, c), neverFits(6, c)]; };
    expect([150, 200, 250, 300].map(of)).toEqual([[true, true], [false, true], [false, true], [false, false]]);
    expect(noMore(bare(), "fan", narrow(100))).toBe("");
    const c = countCovers(bare(), "fan", 1, narrow(100));
    expect([c.fans, coverIssues(c, narrow(100).areas).map((i) => i.code)]).toEqual([[on("right", 4, 300)], ["OFF_SIDE"]]);
  });

  it("two on one side stand below each other, with room for the text of the lower one", () => {
    const one = both([on("left", 6, 930)], []), { cabinet, id } = addCover(one, "filter", ROOM);
    expect(id).toBe("filter1");
    expect(cabinet.filters).toEqual([on("left", 4, 695)]); // no room below, so above: 930 - 127.5 - 31 - 75, and a whole step
    expect(countCovers(both([on("left", 4, 700)], []), "filter", 1, ROOM).filters).toEqual([on("left", 4, 930)]);
    expect(addCover(both([on("right", 4, 290)], []), "fan", ROOM, { side: "right", y_mm: 312 }).cabinet.fans![1]).toEqual(on("right", 4, 475));
  });

  it("one that somebody lets go somewhere stays there, in whole steps and on the side", () => {
    const at = (y_mm: number) => addCover(bare(), "fan", ROOM, { side: "left", y_mm }).cabinet.fans![0];
    expect([at(612.3), at(-40), at(3000)]).toEqual([on("left", 6, 610), on("left", 6, 165), on("left", 6, 1050)]);
  });
});

describe("another side or size", () => {
  const two = both([on("right", 6, 300), on("left", 6, 310)], [on("left", 4, 930)]);

  it("it stays as high as it is, if nothing is there", () => {
    expect(changeCover(two, "filter1", { side: "right" }, ROOM).filters).toEqual([on("right", 4, 930)]);
    expect(changeCover(two, "fan1", { inch: 4 }, ROOM).fans![0]).toEqual(on("right", 4, 300));
    expect(changeCover(moveCovers(two, ["fan1"], 0.5), "fan1", { inch: 4 }, ROOM).fans![0].y_mm).toBe(300.5);
  });

  it("else it goes below what is in its way, or above that", () => {
    expect(changeCover(two, "fan1", { side: "left" }, ROOM).fans![0]).toEqual(on("left", 6, 600));
    const low = both([on("right", 6, 900)], [on("left", 6, 930)]);
    expect(changeCover(low, "fan1", { side: "left" }, ROOM).fans![0]).toEqual(on("left", 6, 640));
    expect(apart(changeCover(low, "fan1", { side: "left" }, ROOM), AIR)).toBe(true);
    // the nearest place, when there are more: below the first one, not below both; above the last one, not above both
    const pair = both([on("right", 6, 300), on("right", 4, 800)], [on("left", 4, 310)]), bottom = both([on("right", 4, 600), on("right", 4, 1100)], [on("left", 4, 1090)]);
    expect(changeCover(pair, "filter1", { side: "right" }, ROOM).filters![0].y_mm).toBe(535);
    expect(changeCover(bottom, "filter1", { side: "right" }, ROOM).filters![0].y_mm).toBe(915);
  });

  it("a larger one that would reach over the edge moves as far as it has to", () => {
    expect(changeCover(fan(on("right", 4, 115)), "fan1", { inch: 6 }, ROOM).fans).toEqual([on("right", 6, 165)]);
    expect(changeCover(fan(on("right", 4, 1100)), "fan1", { inch: 6 }, ROOM).fans).toEqual([on("right", 6, 1050)]);
  });

  it("with too little room for the texts they still don't lie on each other; without any room it stays, and the list says so", () => {
    const low = narrow(275, 320), c = changeCover(fan(on("right", 4, 120), on("left", 4, 130)), "fan2", { side: "right" }, low);
    expect(c.fans).toEqual([on("right", 4, 120), on("right", 4, 270)]);
    const full = changeCover(both([on("right", 4, 120), on("right", 4, 270)], [on("left", 4, 200)]), "filter1", { side: "right" }, low);
    expect(full.filters).toEqual([on("right", 4, 200)]);
    expect(coverIssues(full, low.areas).map((i) => i.code)).toEqual(["OVERLAP", "OVERLAP"]);
  });

  it("one that isn't there changes nothing; one that the app doesn't know can be chosen again", () => {
    expect(changeCover(two, "fan3", { inch: 4 }, ROOM)).toEqual(two);
    const odd = fan({ side: "roof", inch: 8, y_mm: 300 } as unknown as Cover);
    expect([coversOf(odd).map((o) => o.mm), drawnCovers(odd)]).toEqual([[0], []]);
    const sized = changeCover(odd, "fan1", { inch: 4 }, ROOM);
    expect(sized.fans).toEqual([{ side: "roof", inch: 4, y_mm: 300 }]);
    expect(drawnCovers(changeCover(sized, "fan1", { side: "left" }, ROOM))).toHaveLength(1);
    expect(countCovers(odd, "fan", 0, ROOM)).toEqual(bare());
  });
});

describe("moving", () => {
  const c = both([on("right", 6, 300), on("left", 6, 300)], [on("left", 4, 930)]);
  it("only that one, also to where it can't be", () => {
    expect(moveCovers(c, ["fan2"], 12.345)).toEqual(both([on("right", 6, 300), on("left", 6, 312.35)], [on("left", 4, 930)]));
    expect(moveCovers(c, ["filter1"], 500).filters![0].y_mm).toBe(1430);
    expect(Object.is(moveCovers(c, ["fan1"], -300.001).fans![0].y_mm, 0)).toBe(true); // never -0
  });
  it("away with it; the next one takes its number", () => {
    expect(removeCovers(c, ["fan1"])).toEqual(both([on("left", 6, 300)], [on("left", 4, 930)]));
    expect(removeCovers(c, ["fan1", "fan2", "filter1"])).toEqual(bare());
  });
  it("other ids are parts on a door: nothing is touched", () => {
    expect([moveCovers(c, ["dp_1"], 5), removeCovers(c, ["dp_1"])].every((o) => o === c)).toBe(true);
    expect(["fan1", "filter2", "fan", "dp_fan1", "fan1x"].map(isCover)).toEqual([true, true, false, false, false]);
  });
});

describe("in another cabinet", () => {
  const before = drawing(), c = (height: number) => coversAfter({ ...both([on("right", 6, 300)], [on("left", 4, 930)]), drawing: drawing(height) }, before);
  it("they stay at their share of the height: a filter at the bottom stays at the bottom", () => {
    expect([c(600).fans![0].y_mm, c(600).filters![0].y_mm]).toEqual([150, 465]);
    expect(c(1200)).toEqual({ ...both([on("right", 6, 300)], [on("left", 4, 930)]), drawing: drawing(1200) });
    expect(c(0).fans![0].y_mm).toBe(300);
    const typed = { ...fan(on("right", 6, 312.5)), drawing: { ...drawing(), id: "another" } };
    expect(coversAfter(typed, before), "as high as the one before: what somebody typed stays").toEqual(typed);
  });
  it("and then go to where there is room, one after the other", () => {
    const low: SideRoom = { areas: { left: side(2, 275, 35, 543), right: side(23, 275, 35, 543) }, air: AIR };
    expect(settleCovers(c(600), low)).toMatchObject({ fans: [on("right", 6, 165)], filters: [on("left", 4, 465)] });
    const four = both([on("right", 6, 300), on("right", 6, 600)], [on("right", 4, 850), on("right", 4, 1050)]);
    const settled = settleCovers(coversAfter({ ...four, drawing: drawing(900) }, before), { areas: { left: side(2, 275, 35, 945), right: side(23, 275, 35, 945) }, air: AIR });
    expect(apart(settled, 0)).toBe(true);
    expect(settled.fans![0]).toEqual(on("right", 6, 225));
    expect(settleCovers(four, ROOM)).toEqual(four); // nothing to do
  });
});

describe("what is wrong", () => {
  const says = (c: LayoutCabinet, areas: SideAreas | null = AREAS) => coverIssues(c, areas).map((i) => `${i.code}: ${i.message}`);

  it("nothing where the app puts them", () => {
    for (const kind of ["fan", "filter"] as const) for (const n of [0, 1, 2]) expect(says(countCovers(bare(), kind, n, ROOM))).toEqual([]);
  });

  it("over the edge of the side: between which heights it can be", () => {
    expect(says(fan(on("right", 6, 100)))).toEqual(["OFF_SIDE: Fan 1 extends beyond the right side. Its middle can be from 163 to 1052 mm"]);
    expect(says(fan(on("left", 4, 1106)))).toEqual(["OFF_SIDE: Fan 1 extends beyond the left side. Its middle can be from 110 to 1105 mm"]);
    expect([109.5, 110, 1105, 1105.5].flatMap((y) => says(fan(on("left", 4, y))))).toEqual([]); // less than 1 mm is none
  });

  it("too large for the side", () => {
    expect(says(fan(on("right", 6, 300)), narrow(226.6).areas)).toEqual(["OFF_SIDE: Fan 1 is 255 × 255 mm, too large for the right side: there are only 226 × 1145 mm behind the door"]);
    expect(says(fan(on("right", 4, 300)), narrow(128).areas)).toHaveLength(1);
  });

  it("on top of each other, each pair once. Touching is allowed", () => {
    const c = both([on("right", 6, 300), on("left", 6, 300)], [on("right", 4, 480), on("left", 4, 502.5)]), issues = coverIssues(c, AREAS);
    expect(says(c)).toEqual(["OVERLAP: Fan 1 overlaps Filter 1 on the right side"]);
    expect(issues[0].refs).toEqual(["filter1", "fan1"]);
  });

  it("while the drawing of the cabinet is on its way only what needs no drawing", () => {
    expect(says(fan(on("right", 6, -500), on("right", 6, -400)), null)).toEqual(["OVERLAP: Fan 1 overlaps Fan 2 on the right side"]);
  });
});

describe("how they look", () => {
  it("in the middle of the side, 150 or 255 mm wide, and called by its inches", () => {
    const [a, b] = coversOf(both([on("right", 6, 300)], [on("left", 4, 930)]));
    expect([coverBox(a, AREAS), coverBox(b, AREAS)]).toEqual([{ x: 33, y: 172.5, w: 255, h: 255 }, { x: 64.5, y: 855, w: 150, h: 150 }]);
    expect([a, b].map((o) => [o.id, o.name, coverModel(o)])).toEqual([["fan1", "Fan 1", "FAN 6 in."], ["filter1", "Filter 1", "FILTER 4 in."]]);
    expect(coverRange(255, AREAS.left)).toEqual({ from: 163, to: 1052 });
  });

  const MM = 8, HIGH = lettersHigh(MM);
  const texts = (c: LayoutCabinet) => Object.fromEntries([...coverLetters(c, AREAS, MM)].map(([id, l]) => [id, { text: l.text, y: +l.y.toFixed(1), em: l.em }]));
  /** From the top of its letters to their line. */
  const reach = (y: number) => [y - 0.716 * 2.8 * MM, y];

  it("the text stands above, as large as those on the doors", () => {
    expect(texts(fan(on("right", 6, 300)))).toEqual({ fan1: { text: "FAN 6 in.", y: 165, em: 22.4 } });
  });

  it("below when the roof or another one is above, and never on a cover or on another text", () => {
    const top = texts(fan(on("right", 6, 170))).fan1.y, box = 170 + 127.5;
    expect(reach(top)[0]).toBeGreaterThan(box);
    for (const gap of [0, 5, HIGH - 1, HIGH, HIGH + 1, 2 * HIGH, 2 * HIGH + 1]) for (const first of [165, 300, 700]) {
      const c = both([on("right", 6, first)], [on("right", 4, first + 127.5 + gap + 75)]), t = texts(c), boxes = drawnCovers(c).map((o) => coverBox(o, AREAS));
      const free = gap >= HIGH || first > 200; // room for both somewhere
      const all = Object.values(t).map((l) => reach(l.y));
      if (free) for (const [from, to] of all) expect(boxes.every((b) => to <= b.y || from >= b.y + b.h), `${first} and ${gap} mm`).toBe(true);
      expect(all[0][1] < all[1][0] || all[1][1] < all[0][0], `the texts at ${first} and ${gap} mm`).toBe(true);
    }
  });

  it("from top to bottom, whatever the order of the list", () => {
    const lower = 170 + 127.5 + HIGH + 1 + 75, t = texts(fan(on("right", 4, lower), on("right", 6, 170)));
    expect(t.fan2.y).toBeLessThan(lower - 75); // the one under the roof has its text below
    expect(t.fan1.y).toBeGreaterThan(lower + 75); // so the next one, too
  });

  it("without room on both sides it stands above", () => {
    const c: LayoutCabinet = { ...bare(), fans: [on("right", 4, 110), on("right", 4, 260)], filters: [on("right", 4, 410)] };
    expect(texts(c).fan2.y).toBeCloseTo(185 - 0.94 * MM, 1);
  });

  it("those of the other side don't count", () => {
    expect(texts(both([on("right", 6, 300)], [on("left", 6, 50)])).fan1.y).toBe(165);
  });
});

describe("how far one reaches into the cabinet", () => {
  const two = fan({ ...on("right", 6, 300), depth_mm: 60 }, on("left", 6, 300));

  it("is kept when it moves, and gone with another size", () => {
    expect(moveCovers(two, ["fan1"], 50).fans).toEqual([{ ...on("right", 6, 350), depth_mm: 60 }, on("left", 6, 300)]);
    expect(changeCover(two, "fan1", { side: "left" }, ROOM).fans![0]).toMatchObject({ side: "left", depth_mm: 60 });
    expect(changeCover(two, "fan1", { inch: 4 }, ROOM).fans!.map((f) => "depth_mm" in f)).toEqual([false, false]); // nothing of it is left in the project
    expect(changeCover(two, "fan1", { inch: 4 }, ROOM).fans![0]).toEqual(on("right", 4, 300));
  });

  it("somebody types it", () => expect(deepCover(two, "fan2", 45).fans).toEqual([two.fans![0], { ...on("left", 6, 300), depth_mm: 45 }]));
});
