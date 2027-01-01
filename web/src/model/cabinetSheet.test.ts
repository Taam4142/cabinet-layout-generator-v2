import { describe, expect, it } from "vitest";
import { bodyIn } from "./cabinet";
import { exampleCabinet } from "./cabinet.example";
import { ownPanel, type PanelSize } from "./cabinetPanel";
import { cabinetSheet, coveredSides, scaleOnA3, sheetScale, sheetSides, sideRoom, type CabinetSheet } from "./cabinetSheet";
import { sheetSpec, widthEm } from "./sheet";
import type { Cabinet, CabinetGeometry, Cover, LayoutCabinet, Rect } from "./types";

const A3 = { area: sheetSpec(420, 297, { id: "", name: "", panel_tag: "", rev: "" }, "").drawArea, k: 1 };
const A4 = { area: sheetSpec(297, 210, { id: "", name: "", panel_tag: "", rev: "" }, "").drawArea, k: 297 / 420 };
const box = (x_mm: number, y_mm: number, width_mm: number, height_mm: number): Rect => ({ x_mm, y_mm, width_mm, height_mm });

/** An invented cabinet of this size, 25 mm of frame around the panel. */
function cabinet(w: number, h: number, d: number, views: CabinetGeometry["views"] = { front: box(0, 0, w, h), inner: box(0, 0, w, h), right: box(0, 0, d, h) }): Cabinet {
  const geometry = { body: { width_mm: w, height_mm: h, depth_mm: d }, views, panel: box(25, 25, w - 50, h - 50), nuts: [] };
  return { ...exampleCabinet(), width_mm: w, height_mm: h, depth_mm: d, geometry };
}
const plan = (c: Cabinet, { area, k } = A3, panel: PanelSize = ownPanel(c), note = "") => cabinetSheet({ drawing: c }, panel, area, k, note);
const texts = (s: CabinetSheet) => s.texts.map((t) => t.text);

/** What each view covers on the paper: its picture, the cabinet, and for the inside the panel. From left to right. */
function covered(c: Cabinet, s: CabinetSheet, panel = ownPanel(c)) {
  const own = c.geometry.panel;
  return s.views.map(({ view, x, y }) => {
    const parts = [box(0, 0, bodyIn(view, c.geometry.body).width_mm, c.geometry.body.height_mm), c.geometry.views[view],
      view === "inner" ? box(own.x_mm + (own.width_mm - panel.width_mm) / 2, own.y_mm + (own.height_mm - panel.height_mm) / 2, panel.width_mm, panel.height_mm) : undefined];
    const on = parts.filter((r) => r !== undefined);
    return {
      left: x + Math.min(...on.map((r) => r.x_mm)) / s.n, right: x + Math.max(...on.map((r) => r.x_mm + r.width_mm)) / s.n,
      top: y + Math.min(...on.map((r) => r.y_mm)) / s.n, bottom: y + Math.max(...on.map((r) => r.y_mm + r.height_mm)) / s.n,
    };
  });
}

describe("the scale", () => {
  it("one of six, the largest that fits; smaller ones only for what is too big for all of them", () => {
    const from = (n: number) => sheetScale((m) => m >= n);
    expect([0.4, 2, 2.1, 5.01, 8, 9, 10.5, 15, 16, 20].map(from)).toEqual([2, 2, 5, 8, 8, 10, 15, 15, 20, 20]);
    expect([20.1, 50, 51, 180, 700].map(from)).toEqual([50, 50, 100, 200, 800]);
    expect(sheetScale(() => false)).toBeGreaterThan(1000); // it always ends
  });

  it("an 800 × 1200 × 300 cabinet is 1:8, a floor cabinet 1:10, a big one 1:15", () => {
    expect(plan(cabinet(800, 1200, 300)).n).toBe(8);
    expect(plan(cabinet(600, 2100, 600)).n).toBe(10);
    expect(plan(cabinet(1600, 2200, 800)).n).toBe(15);
    expect(plan(cabinet(280, 350, 150)).n).toBe(2);
    expect([plan(cabinet(800, 1200, 300), A4).n, plan(cabinet(600, 2100, 600), A4).n]).toEqual([8, 15]);
  });
});

describe("the places on the paper", () => {
  it("are those of the engineer's design", () => {
    const s = plan(cabinet(800, 1200, 300));
    // 14 for the height, three views with 34 between them, all of it in the middle of the paper
    expect(s.views.map((v) => [v.view, +v.x.toFixed(2), +v.y.toFixed(2)])).toEqual([["front", 64.25, 48.66], ["inner", 198.25, 48.66], ["right", 332.25, 48.66]]);
    expect(s.box.x + s.box.w / 2).toBeCloseTo(210, 6);
    const foot = 48.66 + 150;
    expect(s.texts.filter((t) => t.bold).map((t) => [t.text, +t.x.toFixed(2), +t.y.toFixed(2), t.h])).toEqual([
      ["FRONT VIEW", 114.25, foot + 17, 4.2], ["PLATE VIEW", 248.25, foot + 17, 4.2], ["SIDE VIEW", 351, foot + 17, 4.2],
    ]);
  });

  it("three sizes and no more: width and height at the front, the depth at the side; people can measure them", () => {
    const c = cabinet(800, 1200, 300);
    c.geometry.body = { width_mm: 800, height_mm: 1201.54, depth_mm: 300 };
    const s = plan(c), sizes = s.texts.filter((t) => !t.bold);
    expect(sizes.map((t) => [t.text, t.turn])).toEqual([["1201.5", -90], ["800", undefined], ["300", undefined]]);
    const long = s.lines.map((l) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1) * s.n);
    for (const mm of [800, 1201.54, 300]) expect(long.filter((l) => Math.abs(l - mm) < 1e-6), `${mm}`).toHaveLength(1);
    // each number stands at the middle of its line, 8 mm beside the cabinet
    const [height, width] = sizes, front = s.views[0];
    expect([height.x, height.y]).toEqual([expect.closeTo(front.x - 9.12, 6), expect.closeTo(front.y + 1201.54 / 16, 6)]);
    expect([width.x, width.y]).toEqual([expect.closeTo(front.x + 50, 6), expect.closeTo(front.y + 1201.54 / 8 + 6.88, 6)]);
  });

  it("each line of a size: 1 mm off the cabinet, 1.5 mm over its end, slanted ticks", () => {
    const s = plan(cabinet(800, 1200, 300)), r = (n: number) => +n.toFixed(2), { x, y } = s.views[0], foot = y + 150;
    const at = (from: number, to: number) => s.lines.slice(from, to).map((l) => [l.x1, l.y1, l.x2, l.y2].map(r));
    expect(at(0, 5)).toEqual([ // the height, left of the front
      [x - 8, y, x - 8, foot], [x - 1, y, x - 9.5, y], [x - 7.1, y - 0.9, x - 8.9, y + 0.9], [x - 1, foot, x - 9.5, foot], [x - 7.1, foot - 0.9, x - 8.9, foot + 0.9],
    ].map((l) => l.map(r)));
    expect(at(5, 10)).toEqual([ // the width, under it
      [x, foot + 8, x + 100, foot + 8], [x, foot + 1, x, foot + 9.5], [x - 0.9, foot + 8.9, x + 0.9, foot + 7.1], [x + 100, foot + 1, x + 100, foot + 9.5], [x + 99.1, foot + 8.9, x + 100.9, foot + 7.1],
    ].map((l) => l.map(r)));
    expect(s.lines).toHaveLength(15);
  });

  it("what sticks out has the sizes outside of it, and they still measure the cabinet", () => {
    const views = { front: box(-140, -60, 1000, 1270), inner: box(0, 0, 800, 1200), right: box(-75, 0, 650, 1220) };
    const s = plan(cabinet(800, 1200, 500, views)), [height, , , , , width, , , , , depth] = s.lines, front = s.views[0], foot = front.y + 1220 / s.n;
    expect(height.x1).toBeCloseTo(front.x - 140 / s.n - 8, 6);
    expect([height.y1, height.y2]).toEqual([expect.closeTo(front.y, 6), expect.closeTo(front.y + 1200 / s.n, 6)]);
    for (const l of [width, depth]) expect(l.y1).toBeCloseTo(foot + 8, 6); // both below the lowest thing on the page
    expect((depth.x2 - depth.x1) * s.n).toBeCloseTo(500, 6);
  });

  it("A4: the same, smaller, like the frame", () => {
    const s = plan(cabinet(800, 1200, 300), A4), size = (text: string) => s.texts.find((t) => t.text === text)!.h;
    expect([size("FRONT VIEW"), size("800")]).toEqual([expect.closeTo(4.2 * 0.7071, 3), expect.closeTo(3.2 * 0.7071, 3)]);
  });

  it("whatever the size: all inside the area, nothing on top of another thing, and no larger scale would fit", () => {
    const nearlyFull = [...Array(50)].map((_, i) => [600 + 20 * i, 1200, 300]); // between two scales the gaps get as small as they may
    const sizes = [280, 450, 800, 1200, 2400].flatMap((w) => [350, 750, 1200, 2100, 3000].flatMap((h) => [120, 300, 800].map((d) => [w, h, d]))).concat(nearlyFull);
    let smallest = 99;
    for (const paper of [A3, A4]) for (const [w, h, d] of sizes) for (const more of [0, 1, 2]) {
      const over = 40 * more; // a roof that sticks out, a lamp at the left, a door at the side
      const c = cabinet(w, h, d, {
        front: box(-3 * over, -over, w + 4 * over, h + over), inner: box(0, -over, w, h + over), right: box(-over, 0, d + over, h + over / 4),
        ...(more && { door2: box(0, 0, w, h) }),
      });
      const s = plan(c, paper), { area, k } = paper, on = covered(c, s), name = `${w} × ${h} × ${d}, ${more}, A${k === 1 ? 3 : 4}, 1:${s.n}`;
      const titles = s.texts.filter((t) => t.bold);
      expect(on, name).toHaveLength(more ? 4 : 3);
      on.forEach((v, i) => {
        const half = (widthEm(titles[i].text) * titles[i].h) / 2;
        const left = Math.min(v.left, titles[i].x - half), right = Math.max(v.right, titles[i].x + half);
        expect(left, name).toBeGreaterThanOrEqual(area.x - 1e-6);
        expect(right, name).toBeLessThanOrEqual(area.x + area.w + 1e-6);
        expect(v.top, name).toBeGreaterThanOrEqual(area.y - 1e-6);
        expect(v.bottom, name).toBeLessThan(titles[i].y - titles[i].h);
        if (!i) return;
        const gap = left - Math.max(on[i - 1].right, titles[i - 1].x + (widthEm(titles[i - 1].text) * titles[i - 1].h) / 2);
        expect(gap, name).toBeGreaterThan(6 * k - 1e-6);
        smallest = Math.min(smallest, gap / k);
      });
      for (const l of s.lines) for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
        expect(x > area.x && x < area.x + area.w + 1 && y > area.y - 1 && y < area.y + area.h, name).toBe(true); // a tick is 0.9 mm over its end
      }
      expect(titles[0].y, name).toBeLessThan(area.y + area.h);
      if (s.n > 2) {
        const bigger = [2, 5, 8, 10, 15, 20, 50].findLast((n) => n < s.n)!, f = s.n / bigger;
        const wide = on.map((v, i) => {
          const half = (widthEm(titles[i].text) * titles[i].h) / 2;
          return Math.max(half, (titles[i].x - v.left) * f + (i ? 0 : 14 * k)) + Math.max(half, (v.right - titles[i].x) * f);
        }).reduce((sum, w1) => sum + w1, 0);
        const high = (Math.max(...on.map((v) => v.bottom)) - Math.min(...on.map((v) => v.top))) * f;
        expect(wide + 6 * (on.length - 1) * k > area.w || high + 18 * k > area.h, `${name} could be 1:${bigger}`).toBe(true);
      }
    }
    expect(smallest).toBeCloseTo(6, 6);
  });
});

describe("which views", () => {
  const c = cabinet(800, 1200, 300), all = c.geometry.views;
  const shown = (views: CabinetGeometry["views"]) => { const s = plan(cabinet(800, 1200, 300, views)); return [s.views.map((v) => v.view), s.texts.filter((t) => t.bold).map((t) => t.text)]; };

  it("a second door stands between the front and the inside", () => {
    expect(shown({ ...all, door2: all.front })).toEqual([["front", "door2", "inner", "right"], ["FRONT VIEW", "INNER VIEW", "PLATE VIEW", "SIDE VIEW"]]);
  });

  it("one side: the right one, or the left one if the maker drew only that", () => {
    expect(shown({ ...all, left: all.right })[0]).toEqual(["front", "inner", "right"]);
    const left = { front: all.front, inner: all.inner, left: all.right };
    expect(shown(left)).toEqual([["front", "inner", "left"], ["FRONT VIEW", "PLATE VIEW", "SIDE VIEW"]]);
    expect(texts(plan(cabinet(800, 1200, 300, left)))).toContain("300");
  });

  it("a view that the maker didn't draw is there, too", () => {
    expect(shown({})).toEqual([["front", "inner", "right"], ["FRONT VIEW", "PLATE VIEW", "SIDE VIEW"]]);
    expect(texts(plan(cabinet(800, 1200, 300, {})))).toEqual(expect.arrayContaining(["800", "1200", "300"]));
  });
});

describe("fans and filters decide which sides are on the sheet", () => {
  const c = cabinet(800, 1200, 300), all = c.geometry.views, on = (side: Cover["side"]): Cover => ({ side, inch: 4, y_mm: 300 });
  const sheet = (covers: Partial<LayoutCabinet>, views = all) => { const drawing = cabinet(800, 1200, 300, views); return cabinetSheet({ drawing, ...covers }, ownPanel(drawing), A3.area, 1); };
  const shown = (s: CabinetSheet) => s.views.map((v) => v.view), titles = (s: CabinetSheet) => s.texts.filter((t) => t.bold).map((t) => t.text);

  it("without one it is the side that the maker drew, and it is called only side view", () => {
    expect(titles(sheet({}))).toEqual(["FRONT VIEW", "PLATE VIEW", "SIDE VIEW"]);
    expect([sheetSides({ drawing: c }), coveredSides({ drawing: c })]).toEqual([["right"], []]);
  });

  it("only a side that has one, and then its title says which side it is", () => {
    const right = sheet({ fans: [on("right")], filters: [on("right")] }), left = sheet({ filters: [on("left")] });
    expect([shown(right), titles(right)]).toEqual([["front", "inner", "right"], ["FRONT VIEW", "PLATE VIEW", "SIDE VIEW, RIGHT"]]);
    expect([shown(left), titles(left)]).toEqual([["front", "inner", "left"], ["FRONT VIEW", "PLATE VIEW", "SIDE VIEW, LEFT"]]);
    expect([right.n, left.n]).toEqual([sheet({}).n, sheet({}).n]);
  });

  it("both sides, the left one first, and the depth stands once, under the last one", () => {
    const s = sheet({ fans: [on("right")], filters: [on("left")] }), right = s.views[3], depth = s.texts.filter((t) => t.text === "300");
    expect([shown(s), titles(s)]).toEqual([["front", "inner", "left", "right"], ["FRONT VIEW", "PLATE VIEW", "SIDE VIEW, LEFT", "SIDE VIEW, RIGHT"]]);
    expect([s.n, depth.length, depth[0].x]).toEqual([8, 1, expect.closeTo(right.x + 150 / 8, 6)]);
    expect(s.lines).toHaveLength(15);
  });

  it("a side that the maker didn't draw has the room of its mirror image", () => {
    const views = { ...all, right: box(-60, 0, 360, 1200) }, s = sheet({ fans: [on("left")] }, views), [, inner, left] = s.views;
    expect(s.box.x + s.box.w).toBeCloseTo(left.x + 360 / s.n, 6); // the door is at the right there
    expect(left.x).toBeGreaterThan(inner.x + 800 / s.n + 6);
  });

  it("the scale is the one of this sheet, also for the letters on the doors and the room between two covers", () => {
    const wide = { drawing: cabinet(1400, 1200, 500), fans: [on("right"), on("left")] }, plate = { ...ownPanel(wide.drawing), origin: "top_left" as const };
    const n = (c: LayoutCabinet) => scaleOnA3({ cabinet: c, plate });
    expect([n({ drawing: wide.drawing }), n(wide), plan(wide.drawing).n]).toEqual([10, 15, 10]);
    const areas = { left: { x: 0, y: 0, w: 600, h: 1200 }, right: { x: 0, y: 0, w: 600, h: 1200 } }, air = (cabinet: LayoutCabinet) => sideRoom({ cabinet, plate }, areas).air;
    expect(air(wide) / air({ drawing: wide.drawing })).toBeCloseTo(1.5, 6);
    expect(air(wide) / 15).toBeCloseTo(3.9, 1); // mm on the paper: a line of text with air above and below
  });

  it("one that this app doesn't know is on no side", () => {
    expect(sheetSides({ drawing: c, fans: [{ side: "left", inch: 8, y_mm: 1 } as unknown as Cover] })).toEqual(["right"]);
  });
});

describe("what doesn't fit together", () => {
  it("a panel that is bigger than its cabinet gets its room", () => {
    const c = cabinet(800, 1200, 300), panel = { width_mm: 1400, height_mm: 1600 }, s = plan(c, A3, panel), on = covered(c, s, panel);
    expect(on[1].left - on[0].right).toBeGreaterThan(6);
    expect(on[2].left - on[1].right).toBeGreaterThan(6);
    expect(on[1].top).toBeGreaterThanOrEqual(A3.area.y);
    expect(s.texts.find((t) => t.bold)!.y).toBeGreaterThan(on[1].bottom + 10);
  });

  it("wrong sizes are drawn as well as it goes: they are in the list of mistakes", () => {
    for (const [w, h, d] of [[0, 0, 0], [-800, 1200, 300], [800, -5, 300], [1e9, 1200, 300]]) {
      const c = cabinet(w, h, d);
      for (const s of [plan(c), plan(c, A4, { width_mm: 0, height_mm: -1 })]) {
        expect(s.n).toBeGreaterThan(1);
        for (const v of [...s.lines.flatMap((l) => [l.x1, l.y1, l.x2, l.y2]), ...s.texts.flatMap((t) => [t.x, t.y, t.h]), ...s.views.flatMap((o) => [o.x, o.y])]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe("the spec lines", () => {
  const USUAL = ["สี RAL 7032", "Electro Galvanized Coated", "เหล็กหนา 1.4 mm."], TEN = Array.from({ length: 10 }, (_, i) => `Electro Galvanized Coated ${i}`);
  const sheet = (c: Cabinet, lines: string[] | undefined, { area, k } = A3, more: Partial<LayoutCabinet> = {}) => cabinetSheet({ drawing: c, ...more, ...(lines && { lines }) }, ownPanel(c), area, k);
  const spec = (s: CabinetSheet) => s.texts.filter((t) => t.anchor === "start"), rest = ({ texts: all, lines, views, n }: CabinetSheet) => ({ n, views, lines, texts: all.filter((t) => t.anchor === "middle") });
  /** What their letters cover. */
  const block = (s: CabinetSheet) => ({
    left: Math.min(...spec(s).map((t) => t.x)), right: Math.max(...spec(s).map((t) => t.x + widthEm(t.text) * t.h)), top: Math.min(...spec(s).map((t) => t.y - 0.96 * t.h)), bottom: Math.max(...spec(s).map((t) => t.y + 0.34 * t.h)),
  });

  it("stand in the lower right corner, with letters like those of the titles", () => {
    const { area } = A3, s = sheet(cabinet(800, 1200, 300), [...USUAL, "", "", "ขนาด 800 × 1200 × 300 mm.", "x"]), lines = spec(s), b = block(s);
    expect(lines.map((t) => [t.text, t.h, t.bold])).toEqual(["- สี RAL 7032", "- Electro Galvanized Coated", "- เหล็กหนา 1.4 mm.", "- ขนาด 800 × 1200 × 300 mm.", "- x"].map((text) => [text, 4.2, undefined]));
    expect([b.right, b.bottom]).toEqual([expect.closeTo(area.x + area.w, 6), expect.closeTo(area.y + area.h, 6)]);
    expect(lines.map((t) => +(t.y - lines[0].y).toFixed(6))).toEqual([0, 6.4, 12.8, 0, 6.4]); // both columns begin at the top
    expect(new Set(lines.map((t) => t.x)).size).toBe(2);
    expect(lines.every((t) => t.thai)).toBe(true); // all of them in the font of the Thai ones
    expect(spec(sheet(cabinet(800, 1200, 300), ["COLOUR RAL 7032"])).map((t) => "thai" in t)).toEqual([false]);
  });

  it("nothing else changes as long as there is room for them", () => {
    for (const [w, h, d] of [[800, 1200, 300], [1000, 1000, 300], [600, 800, 250]]) expect(rest(sheet(cabinet(w, h, d), USUAL)), `${w} × ${h}`).toEqual(rest(sheet(cabinet(w, h, d), undefined)));
    expect(sheet(cabinet(800, 1200, 300), ["", " - "])).toEqual(sheet(cabinet(800, 1200, 300), undefined));
  });

  it("first the views move, up or to the left, and only then they get smaller", () => {
    const first = (c: Cabinet) => [undefined, USUAL, TEN].map((lines) => { const { n, views: [{ x, y }] } = sheet(c, lines); return [n, +x.toFixed(1), +y.toFixed(1)]; });
    expect(first(cabinet(600, 1000, 250))).toEqual([[5, 38, 23.7], [5, 38, 16.2], [8, 92.4, 61.2]]); // above them
    expect(first(cabinet(800, 1800, 400))).toEqual([[8, 58, 14.8], [8, 39, 14.8], [10, 83, 23.4]]); // beside them
  });

  it("whatever the size: no view, no title and no size is on them, all is inside the area, and no larger scale would fit", () => {
    const sizes = [280, 450, 800, 1200, 2400].flatMap((w) => [350, 750, 1200, 2100, 3000].flatMap((h) => [120, 300, 800].map((d) => [w, h, d])));
    const ways = { above: 0, beside: 0 };
    for (const paper of [A3, A4]) for (const [w, h, d] of sizes) for (const lines of [["RAL 7032"], USUAL, TEN, [..."x".repeat(10)].map((x) => x.repeat(200))]) for (const fans of [undefined, [{ side: "left", inch: 4, y_mm: 200 }, { side: "right", inch: 4, y_mm: 200 }] satisfies Cover[]]) {
      const c = cabinet(w, h, d), s = sheet(c, lines, paper, { fans }), { area, k } = paper, b = block(s), name = `${w} × ${h} × ${d}, ${lines.length} lines, A${k === 1 ? 3 : 4}, ${fans ? "both sides" : "one side"}, 1:${s.n}`;
      const other = [
        ...covered(c, s), ...s.lines.map((l) => ({ left: Math.min(l.x1, l.x2), right: Math.max(l.x1, l.x2), top: Math.min(l.y1, l.y2), bottom: Math.max(l.y1, l.y2) })),
        ...s.texts.filter((t) => t.bold).map((t) => { const half = (widthEm(t.text) * t.h) / 2; return { left: t.x - half, right: t.x + half, top: t.y - t.h, bottom: t.y + t.h / 4 }; }),
      ];
      const above = other.every((o) => o.bottom < b.top), beside = other.every((o) => o.right < b.left);
      expect(above || beside, name).toBe(true);
      ways[above ? "above" : "beside"]++;
      for (const o of [...other, b]) expect(o.left > area.x - 0.01 && o.right < area.x + area.w + 1 && o.top > area.y - 1 && o.bottom < area.y + area.h + 0.01, name).toBe(true);
      expect([s.box.x <= Math.min(b.left, other[0].left) + 0.01, s.box.x + s.box.w >= b.right - 0.01, s.box.y + s.box.h >= b.bottom - 0.01], name).toEqual([true, true, true]); // `box` is all of it
      if (s.n === 2) continue;
      const bigger = [2, 5, 8, 10, 15, 20, 50, 100].findLast((n) => n < s.n)!, room = { w: area.w - (b.right - b.left) - 6 * k, h: area.h - (b.bottom - b.top) - 6 * k };
      const fits = (r: { w: number; h: number }) => { const one = cabinetSheet({ drawing: c, fans }, ownPanel(c), { x: 0, y: 0, ...r }, k); return one.n <= bigger; };
      expect(fits({ w: area.w, h: room.h }) || fits({ w: room.w, h: area.h }), `${name} could be 1:${bigger}`).toBe(false);
    }
    expect(Math.min(ways.above, ways.beside)).toBeGreaterThan(40); // both happen
  });

  it("the scale of the sheet knows them, so letters on the doors are as large as there", () => {
    const c = cabinet(700, 1050, 300), plate = { ...ownPanel(c), origin: "top_left" as const };
    expect([scaleOnA3({ cabinet: { drawing: c }, plate }), scaleOnA3({ cabinet: { drawing: c, lines: USUAL }, plate })]).toEqual([5, 8]);
  });

  it("on A4 they are smaller, like the frame", () => {
    const [a, b] = spec(sheet(cabinet(800, 1200, 300), USUAL, A4));
    expect([a.h, b.y - a.y]).toEqual([expect.closeTo(4.2 * 0.7071, 3), expect.closeTo(6.4 * 0.7071, 3)]);
  });
});

describe("the note about dashes", () => {
  const NOTE = "LONG DASHES = SIZE NOT CONFIRMED";
  it("stands between the inside and its title, clear of the sizes of its neighbours", () => {
    for (const c of [cabinet(800, 1200, 300), cabinet(200, 2100, 200), cabinet(280, 350, 150)]) {
      const s = plan(c, A3, ownPanel(c), NOTE), on = covered(c, s), note = s.texts.find((t) => t.text === NOTE)!, half = (widthEm(NOTE) * note.h) / 2;
      expect(note.x).toBeCloseTo((on[1].left + on[1].right) / 2, 6);
      expect(note.y).toBeGreaterThan(on[1].bottom + note.h);
      expect(note.y).toBeLessThan(s.texts.find((t) => t.bold)!.y - 4.2);
      expect(note.x - half).toBeGreaterThan(on[0].right + 1.9);
      expect(note.x + half).toBeLessThan(on[2].left - 1.9);
      expect(note.h).toBeGreaterThan(1.5);
    }
  });
  it("only when there is one", () => { expect(plan(cabinet(800, 1200, 300)).texts).toHaveLength(6); });
});
