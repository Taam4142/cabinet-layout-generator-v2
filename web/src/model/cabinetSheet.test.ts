import { describe, expect, it } from "vitest";
import { bodyIn } from "./cabinet";
import { exampleCabinet } from "./cabinet.example";
import { ownPanel, type PanelSize } from "./cabinetPanel";
import { cabinetSheet, sheetScale, type CabinetSheet } from "./cabinetSheet";
import { sheetSpec, widthEm } from "./sheet";
import type { Cabinet, CabinetGeometry, Rect } from "./types";

const A3 = { area: sheetSpec(420, 297, { id: "", name: "", panel_tag: "", rev: "" }, "").drawArea, k: 1 };
const A4 = { area: sheetSpec(297, 210, { id: "", name: "", panel_tag: "", rev: "" }, "").drawArea, k: 297 / 420 };
const box = (x_mm: number, y_mm: number, width_mm: number, height_mm: number): Rect => ({ x_mm, y_mm, width_mm, height_mm });

/** An invented cabinet of this size, 25 mm of frame around the panel. */
function cabinet(w: number, h: number, d: number, views: CabinetGeometry["views"] = { front: box(0, 0, w, h), inner: box(0, 0, w, h), right: box(0, 0, d, h) }): Cabinet {
  const geometry = { body: { width_mm: w, height_mm: h, depth_mm: d }, views, panel: box(25, 25, w - 50, h - 50), nuts: [] };
  return { ...exampleCabinet(), width_mm: w, height_mm: h, depth_mm: d, geometry };
}
const plan = (c: Cabinet, { area, k } = A3, panel: PanelSize = ownPanel(c), note = "") => cabinetSheet(c, panel, area, k, note);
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
      ["FRONT VIEW", 114.25, foot + 17, 4.2], ["FRONT INNER VIEW", 248.25, foot + 17, 4.2], ["SIDE VIEW", 351, foot + 17, 4.2],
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
    expect(shown({ ...all, door2: all.front })).toEqual([["front", "door2", "inner", "right"], ["FRONT VIEW", "SECOND DOOR", "FRONT INNER VIEW", "SIDE VIEW"]]);
  });

  it("one side: the right one, or the left one if the maker drew only that", () => {
    expect(shown({ ...all, left: all.right })[0]).toEqual(["front", "inner", "right"]);
    const left = { front: all.front, inner: all.inner, left: all.right };
    expect(shown(left)).toEqual([["front", "inner", "left"], ["FRONT VIEW", "FRONT INNER VIEW", "SIDE VIEW"]]);
    expect(texts(plan(cabinet(800, 1200, 300, left)))).toContain("300");
  });

  it("a view that the maker didn't draw is there, too", () => {
    expect(shown({})).toEqual([["front", "inner", "right"], ["FRONT VIEW", "FRONT INNER VIEW", "SIDE VIEW"]]);
    expect(texts(plan(cabinet(800, 1200, 300, {})))).toEqual(expect.arrayContaining(["800", "1200", "300"]));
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
