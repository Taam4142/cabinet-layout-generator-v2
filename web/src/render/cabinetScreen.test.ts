import { describe, expect, it } from "vitest";
import { exampleCabinet } from "../model/cabinet.example";
import { around, readLines } from "../model/cabinetLines";
import { withOptions, type Movable } from "../model/cabinetOptions";
import type { InCabinet } from "../model/cabinetPanel";
import { circle, rect } from "../model/cabinetSymbols";
import { newCustomPart } from "../model/confirm";
import { addDuct, addElement, addSet, updateDuct, updateElement } from "../model/edit";
import { newModel } from "../model/factory";
import type { Size } from "../model/geometry";
import { widthEm } from "../model/sheet";
import type { Cabinet, CabinetPictures, Library } from "../model/types";
import { FIT_PADDING, fitView } from "../share/viewport";
import { arrange, boldAt, dragTo, panelPicture, partPicture, screenViews, signs, specOnScreen, type Arrangement, type ScreenView, type Show } from "./cabinetScreen";

const outline = rect(0, 0, 600, 901), lock = (y: number) => circle(40, y, 14) + circle(40, y, 5);
/** The invented cabinet (600 × 901 × 250, a roof that sticks out, a second door). Its right side is drawn, with a lock at the front. */
const PICTURES: CabinetPictures = {
  front: `${outline}${rect(-10, -20, 620, 20)}${lock(150)}${lock(750)}`, door2: outline,
  inner: `${outline}${rect(25, 50, 550, 800)}`, right: rect(0, 0, 250, 901) + rect(-25, 140, 25, 20),
};
function layout(options: Omit<InCabinet["cabinet"], "drawing"> = {}, change: (c: Cabinet) => void = () => {}, plate = { width_mm: 550, height_mm: 800 }): InCabinet {
  const drawing = exampleCabinet(), m = newModel("Pump house", "tall_floor", exampleCabinet());
  change(drawing);
  return { ...m, plate: { ...m.plate, ...plate }, cabinet: { drawing, ...options } };
}
const views = (show: Show = "all", m = layout(), pictures = PICTURES) => screenViews(withOptions(m, pictures), show);
const names = (v: ScreenView[]) => v.map((s) => s.view);
const boxOf = (d: string) => { const { x, y, w, h } = around(readLines(d).map((l) => l.box)); return [x, y, w, h].map((n) => +n.toFixed(2)); };
const box = (x_mm: number, y_mm: number, width_mm: number, height_mm: number) => ({ x_mm, y_mm, width_mm, height_mm });

describe("the views on the screen", () => {
  it("those of the sheet, and both sides; the one that is not on the sheet is pale", () => {
    const all = views();
    expect(all.map((v) => [v.view, v.title, v.pale])).toEqual([
      ["front", "FRONT VIEW", false], ["door2", "INNER VIEW", false], ["inner", "PLATE VIEW", false], ["left", "SIDE VIEW, LEFT", true], ["right", "SIDE VIEW, RIGHT", false],
    ]);
    const one = layout({}, (c) => { delete c.geometry.views.door2; });
    expect(names(views("all", one))).toEqual(["front", "inner", "left", "right"]);
  });

  it("only what somebody wants to see", () => {
    expect((["front", "door2", "inner", "sides"] as const).map((s) => names(views(s)))).toEqual([["front"], ["door2"], ["inner"], ["left", "right"]]);
  });

  it("the side that the maker didn't draw is the mirror image of the other one, with all that sticks out", () => {
    const [left, right] = views("sides");
    expect([boxOf(right.lines), boxOf(left.lines)]).toEqual([[-25, 0, 275, 901], [0, 0, 275, 901]]);
    expect([right.reach, left.reach]).toEqual([{ left: -25, right: 250, top: 0, bottom: 901 }, { left: 0, right: 275, top: 0, bottom: 901 }]);
    // only the left one is drawn: then that one is on the sheet
    const other = layout({}, (c) => { c.geometry.views.left = c.geometry.views.right; delete c.geometry.views.right; });
    expect(views("sides", other, { ...PICTURES, left: PICTURES.right, right: undefined }).map((v) => [v.view, v.pale, boxOf(v.lines)[0]])).toEqual([["left", false, -25], ["right", true, 0]]);
  });

  it("both sides as they are when the maker drew both; an outline where there is no picture, or one that can't be read", () => {
    const both = layout({}, (c) => { c.geometry.views.left = box(0, 0, 250, 901); });
    const [left, right] = views("sides", both, { ...PICTURES, left: rect(0, 0, 250, 901) + rect(10, 10, 5, 5) });
    expect([left.lines, right.lines]).toEqual([rect(0, 0, 250, 901) + rect(10, 10, 5, 5), PICTURES.right]);
    expect([left.pale, right.pale]).toEqual([true, false]);
    const none = layout({}, (c) => { delete c.geometry.views.right; });
    expect(views("sides", none, { front: outline }).map((v) => [v.lines, v.pale])).toEqual([[rect(0, 0, 250, 901), true], [rect(0, 0, 250, 901), false]]);
    expect(views("sides", layout(), { ...PICTURES, right: "M0 0H250V901H0Z" }).map((v) => v.lines)).toEqual([rect(0, 0, 250, 901), "M0 0H250V901H0Z"]);
  });

  it("for people who get the drawing: only what is printed", () => {
    const fan = { side: "left" as const, inch: 4 as const, y_mm: 300 }, printed = (options: Omit<InCabinet["cabinet"], "drawing">, show: Show = "all") => screenViews(withOptions(layout(options), PICTURES), show, 8, true).map((v) => v.view);
    expect(printed({})).toEqual(["front", "door2", "inner", "right"]);
    expect(printed({ fans: [fan] })).toEqual(["front", "door2", "inner", "left"]);
    expect([printed({}, "sides"), printed({}, "front")]).toEqual([["right"], ["front"]]);
  });

  it("a side with a fan or a filter is on the sheet, so it isn't pale", () => {
    const on = (side: "left" | "right") => ({ side, inch: 4 as const, y_mm: 300 }), pale = (options: Omit<InCabinet["cabinet"], "drawing">) => views("sides", layout(options)).map((v) => v.pale);
    expect([pale({}), pale({ fans: [on("right")] }), pale({ filters: [on("left")] }), pale({ fans: [on("left")], filters: [on("right")] })]).toEqual([[true, false], [true, false], [false, true], [false, false]]);
    const both = views("all", layout({ fans: [on("left"), on("right")] })), { texts } = signs(both, arrange(both, DESK), 1);
    expect(texts.map((t) => t.text).filter((t) => /SIDE|250|Not/.test(t))).toEqual(["SIDE VIEW, LEFT", "SIDE VIEW, RIGHT", "250"]); // the depth once, as on the sheet
    const left = views("all", layout({ fans: [on("left")] }));
    expect(signs(left, arrange(left, DESK), 1).texts.map((t) => t.text).filter((t) => /SIDE|250|Not/.test(t))).toEqual(["SIDE VIEW, LEFT", "250", "SIDE VIEW, RIGHT", "Not printed"]);
  });

  it("white is what the lines go around, also a roof that sticks out", () => {
    const [front] = views("front");
    expect(boxOf(front.ground)).toEqual([-10, -20, 620, 921]);
    expect(readLines(front.ground)[0].points).toEqual(expect.arrayContaining([{ x: 610, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 901 }]));
    expect(views("front", layout(), { front: "M0 0H600V901H0Z" })[0].ground).toBe(outline); // can't be read
  });

  it("know the scale of the A3 sheet: letters on the doors are as large as there", () => {
    expect(new Set(views().map((v) => v.n))).toEqual(new Set([8]));
    expect(views("front", layout({}, (c) => { c.geometry.body.height_mm = 2000; }))[0].n).toBe(10);
  });

  it("what the project chose is in all of them: the handle on both sides, the lamp in front of the panel", () => {
    const all = views("all", layout({ lock: "handle", master_key: "below", lamp: true })), by = Object.fromEntries(all.map((v) => [v.view, v]));
    expect(boxOf(by.right.lines)[0]).toBe(-42); // 42 in front of the door
    expect(boxOf(by.left.lines)).toEqual([0, 0, 292, 901]);
    expect(by.inner.front.map((f) => f.name?.text)).toEqual(["LED T5"]);
    expect(all.map((v) => v.movable.map((m) => m.what))).toEqual([["handle", "master_key"], [], [], [], []]);
    expect(views("front")[0].movable).toEqual([]);
  });

  it("a panel that is too big reaches over the cabinet", () => {
    const [inner] = views("inner", layout({}, undefined, { width_mm: 700, height_mm: 1000 }));
    expect(inner.reach).toEqual({ left: -50, right: 650, top: -50, bottom: 950 });
    expect(inner.panel).toMatchObject({ x: -50, y: -50 });
  });
});

/** What each view covers in the window (px): its lines, its title, and the line under a pale one. */
const covered = (all: ScreenView[], a: Arrangement) => all.map((v, i) => {
  const mid = (a.places[i].x + v.own.w / 2) * a.scale, half = (widthEm(v.title) * 12) / 2, y = a.places[i].y;
  return { view: v.view, left: Math.min(mid - half, (a.places[i].x + v.reach.left) * a.scale), right: Math.max(mid + half, (a.places[i].x + v.reach.right) * a.scale), top: (y + v.reach.top) * a.scale, bottom: (y + v.reach.bottom) * a.scale + (v.pale ? 70 : 54), row: Math.round(y) };
});
const DESK: Size = { w: 1108, h: 720 }, PHONE: Size = { w: 343, h: 520 };
/** 800 × 1200 × 300 with a second door, like many. */
const usual = () => layout({}, (c) => { Object.assign(c.geometry, { body: { width_mm: 800, height_mm: 1200, depth_mm: 300 }, views: { door2: box(0, 0, 800, 1200) }, panel: box(25, 50, 750, 1100) }); }, { width_mm: 750, height_mm: 1100 });
const rowsIn = (room: Size, m = usual()) => new Set(arrange(views("all", m, {}), room).places.map((p) => Math.round(p.y))).size;

describe("where they stand", () => {
  it("beside each other in a wide window, all on the same line", () => {
    const all = views(), a = arrange(all, DESK), on = covered(all, a);
    expect(new Set(a.places.map((p) => p.y)).size).toBe(1);
    expect(on.map((v) => v.left)).toEqual([...on.map((v) => v.left)].sort((p, q) => p - q));
  });

  it("in two rows on a phone, and the two sides stay together", () => {
    const all = views(), rows = arrange(all, PHONE).places.map((p) => Math.round(p.y));
    expect(new Set(rows).size).toBe(2);
    expect(rows[3]).toBe(rows[4]);
    expect(rows[3]).toBeGreaterThan(rows[2]);
  });

  it("more rows only where that makes them a lot larger", () => {
    expect([[1500, 900], [1100, 744], [1000, 744], [930, 744]].map(([w, h]) => rowsIn({ w, h }))).toEqual([1, 1, 1, 1]); // the last two: 5 and 18 % larger isn't enough
    expect([[640, 900], [908, 744], [343, 520]].map(([w, h]) => rowsIn({ w, h }))).toEqual([2, 2, 2]);
    expect(rowsIn({ w: 260, h: 1500 })).toBeGreaterThan(2);
  });

  it("nothing is cut or lies on something else, in windows of all sizes and with all kinds of cabinets", () => {
    const kinds = [
      layout(), usual(), layout({ lock: "handle", master_key: "below", side: "right" }), layout({}, undefined, { width_mm: 900, height_mm: 1400 }),
      layout({}, (c) => { delete c.geometry.views.door2; }),
      layout({}, (c) => { Object.assign(c.geometry, { body: { width_mm: 120, height_mm: 2400, depth_mm: 90 }, views: {}, panel: box(10, 10, 100, 2380), nuts: [] }); }, { width_mm: 100, height_mm: 2380 }),
    ];
    for (const m of kinds) for (const show of ["all", "front", "inner", "sides"] as const) for (const room of [DESK, PHONE, { w: 812, h: 200 }, { w: 1600, h: 900 }, { w: 908, h: 744 }, { w: 640, h: 900 }, { w: 300, h: 200 }]) {
      const all = views(show, m), a = arrange(all, room), on = covered(all, a);
      expect(a.w * a.scale).toBeLessThanOrEqual(room.w + 0.01);
      expect(a.h * a.scale).toBeLessThanOrEqual(room.h + 0.01);
      if (on[0].view === "front") expect((a.places[0].x + all[0].reach.left) * a.scale).toBeGreaterThan(37.9); // room for the height beside it
      for (const v of on) {
        expect(v.left).toBeGreaterThanOrEqual(-0.01);
        expect(v.right).toBeLessThanOrEqual(a.w * a.scale + 0.01);
        expect(v.top).toBeGreaterThanOrEqual(-0.01);
        expect(v.bottom).toBeLessThanOrEqual(a.h * a.scale + 0.01);
        const row = on.filter((o) => o.row === v.row), from = Math.min(...row.map((o) => (o.view === "front" ? Math.min(o.left, (a.places[0].x + all[0].reach.left) * a.scale - 38) : o.left)));
        expect(from + Math.max(...row.map((o) => o.right))).toBeCloseTo(a.w * a.scale, 1); // each row is in the middle
        if (v.view === "right") expect(v.row).toBe(on.find((o) => o.view === "left")!.row);
        for (const o of on) if (o !== v) expect(v.right < o.left || o.right < v.left || v.bottom < o.top || o.bottom < v.top).toBe(true);
      }
    }
  });

  it("as large as it can be, and then all of it is in sight", () => {
    for (const show of ["all", "front", "sides"] as const) for (const room of [DESK, PHONE]) {
      const a = arrange(views(show), room), view = fitView(a, { w: room.w + 2 * FIT_PADDING, h: room.h + 2 * FIT_PADDING });
      expect(view.scale / a.scale).toBeCloseTo(1, 3); // the window shows it exactly like this
      expect(Math.max((a.w * a.scale) / room.w, (a.h * a.scale) / room.h)).toBeGreaterThan(0.999);
    }
  });

  it("no window, no views, or a cabinet without a size: numbers all the same", () => {
    const flat = layout({}, (c) => { Object.assign(c.geometry, { body: { width_mm: 0, height_mm: 0, depth_mm: 0 }, views: {}, nuts: [] }); }, { width_mm: 0, height_mm: 0 });
    for (const [all, room] of [[views(), { w: 0, h: 0 }], [views(), { w: -32, h: -32 }], [views(), { w: 20, h: 20 }], [[], DESK], [views("all", flat, {}), DESK], [views("all", flat, PICTURES), PHONE]] as const) {
      const a = arrange(all, room);
      expect(a.places).toHaveLength(all.length);
      expect([a.x, a.y, a.w, a.h, a.scale, ...a.places.flatMap((p) => [p.x, p.y])].every(Number.isFinite)).toBe(true);
      expect(a.scale).toBeGreaterThan(0);
      expect(signs(all, a, a.scale).lines).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe("the spec lines under them", () => {
  const SEVEN = { lines: ["สี RAL 7032", "Electro Galvanized Coated", "", "เหล็กหนา 1.4 mm.", "ขนาด 800 × 1200 × 300 mm.", "a", "b", "c"] };
  const block = (a: Arrangement) => { const { block: { w, h }, at } = a.spec!; return { left: at.x * a.scale, right: at.x * a.scale + w, top: at.y * a.scale, bottom: at.y * a.scale + h }; };

  it("letters as large as the titles, in the two columns of the sheet; in a narrow window all in one", () => {
    const wide = specOnScreen(SEVEN, 900, true)!, narrow = specOnScreen(SEVEN, 200, true)!, columns = (b: typeof wide) => new Set(b.texts.map((t) => t.x)).size;
    expect([columns(wide), columns(narrow), wide.texts.length, narrow.texts.length]).toEqual([2, 1, 7, 7]);
    expect(wide.texts.map((t) => [t.em, +(t.y - wide.texts[0].y).toFixed(6)])).toEqual([0, 18, 36, 54, 0, 18, 36].map((y) => [12, y]));
    expect([wide.w <= 900, narrow.w <= 200]).toEqual([true, true]);
    const [long, short] = specOnScreen({ lines: ["x".repeat(99), "y"] }, 300, true)!.texts;
    expect([widthEm(long.text) * long.em, short.em]).toEqual([expect.closeTo(300, 6), 12]); // nothing is cut off
  });

  it("as long as there are none: a place to press, for whoever can change something", () => {
    expect([{}, { lines: [] }, { lines: ["", " - "] }].map((c) => specOnScreen(c, 900, true))).toEqual(Array(3).fill({ w: 190, h: 44, texts: [] }));
    expect(specOnScreen({}, 900, false)).toBeNull();
    expect(specOnScreen({ lines: ["a"] }, 900, false)!.texts).toHaveLength(1);
  });

  it("at the lower right, clear of everything, in windows of all sizes", () => {
    for (const room of [DESK, PHONE, { w: 1600, h: 900 }, { w: 908, h: 744 }, { w: 640, h: 900 }, { w: 300, h: 420 }]) for (const m of [layout(), usual()]) for (const c of [SEVEN, {}, { lines: ["x".repeat(99)] }]) { // the last one is as wide as the window, wider than the views
      const all = views("all", m, {}), a = arrange(all, room, specOnScreen(c, room.w, true)), b = block(a), on = covered(all, a), name = `${room.w} × ${room.h}`;
      expect([b.right, b.bottom], name).toEqual([expect.closeTo(a.w * a.scale, 6), expect.closeTo(a.h * a.scale, 6)]);
      expect([a.w * a.scale <= room.w + 0.01, a.h * a.scale <= room.h + 0.01, b.left > -0.01], name).toEqual([true, true, true]);
      for (const v of on) expect(v.bottom, name).toBeLessThan(b.top - 7.9); // the frame around them is 8 px outside
    }
  });

  it("wider than the views: those stand in the middle above them", () => {
    const all = views("front"), spec = specOnScreen({ lines: ["x".repeat(99)] }, 900, false)!, a = arrange(all, { w: 900, h: 900 }, spec), alone = arrange(all, { w: 900, h: 900 - spec.h - 16 });
    expect(spec.w).toBeGreaterThan(alone.w * alone.scale);
    expect([a.scale, a.places[0].x - alone.places[0].x]).toEqual([alone.scale, expect.closeTo((a.w - alone.w) / 2)]);
  });

  it("in a low window they stand beside the views", () => {
    const flat = { w: 812, h: 218 }, all = views(), two = specOnScreen({ lines: ["RAL 7032", "STEEL 1.5 mm."] }, flat.w, false)!, a = arrange(all, flat, two), b = block(a);
    expect([b.right, b.bottom], "a phone that somebody holds sideways: beside the views, and they are a lot larger").toEqual([expect.closeTo(a.w * a.scale), expect.closeTo(a.h * a.scale)]);
    expect([a.w * a.scale <= flat.w + 0.01, a.h * a.scale <= flat.h + 0.01]).toEqual([true, true]);
    for (const v of covered(all, a)) expect(v.right).toBeLessThan(b.left - 20);
    expect(a.scale).toBeGreaterThan(1.2 * arrange(all, { ...flat, h: flat.h - two.h - 16 }).scale);
    const five = specOnScreen({ lines: ["a", "b", "c", "d", "e"] }, 900, false)!, under = (h: number) => { const r = arrange(all, { w: 1600, h }, five); return block(r).top > Math.max(...covered(all, r).map((v) => v.bottom)); };
    expect([under(419), under(420)], "from 420 px on under them, as ever").toEqual([false, true]);
    const low = arrange(views("front"), { w: 1600, h: 80 }, five);
    expect([low.h * low.scale, block(low).top], "higher than the views").toEqual([expect.closeTo(five.h), expect.closeTo(0)]);
  });

  it("without them everything is where it was", () => {
    for (const room of [DESK, PHONE]) { expect(arrange(views(), room, null)).toEqual(arrange(views(), room)); expect("spec" in arrange(views(), room)).toBe(false); }
  });

  it("the sheet can need a smaller scale for them: then the letters on the doors are as large as there", () => {
    const m = layout(), chosen = withOptions(m, PICTURES);
    expect([screenViews(chosen, "front")[0].n, screenViews(chosen, "front", 15)[0].n]).toEqual([8, 15]);
  });
});

describe("titles and sizes", () => {
  const all = views(), a = arrange(all, DESK), at = (now: number) => signs(all, a, now);

  it("the same three sizes as on the sheet, with the numbers of the drawing", () => {
    const { texts } = at(a.scale);
    expect(texts.map((t) => t.text)).toEqual(["FRONT VIEW", "901", "600", "INNER VIEW", "PLATE VIEW", "SIDE VIEW, LEFT", "Not printed", "SIDE VIEW, RIGHT", "250"]);
    expect(texts.filter((t) => t.pale).map((t) => t.text)).toEqual(["SIDE VIEW, LEFT", "Not printed"]);
    const [title, high, wide] = texts, front = { x: a.places[0].x * a.scale, y: a.places[0].y * a.scale };
    expect(wide.x).toBeCloseTo(front.x + 300 * a.scale, 6);
    expect(high.turn).toBe(-90);
    expect(high.x).toBeCloseTo(front.x - 10 * a.scale - 24, 6); // beside the roof
    expect(high.y).toBeCloseTo(front.y + 450.5 * a.scale, 6);
    expect(title.y - (front.y + 901 * a.scale)).toBeCloseTo(50, 6);
    const depth = texts[8], side = a.places[4].x * a.scale;
    expect(depth.x).toBeCloseTo(side + 125 * a.scale, 6); // the cabinet itself, without the lock in front of it
  });

  it("stay as large when somebody zooms in, and shrink with a drawing that is smaller than the window", () => {
    expect(at(a.scale * 3).texts.map((t) => t.em)).toEqual(at(a.scale).texts.map((t) => t.em));
    at(a.scale / 2).texts.forEach((t, i) => {
      expect(t.em).toBeCloseTo(at(a.scale).texts[i].em / 2, 6);
      expect(t.x).toBeCloseTo(at(a.scale).texts[i].x / 2, 6);
      expect(t.y).toBeCloseTo(at(a.scale).texts[i].y / 2, 6);
    });
  });

  it("they are under everything, also under a panel that is too big", () => {
    const big = views("all", layout({}, undefined, { width_mm: 700, height_mm: 1000 })), b = arrange(big, DESK), { texts } = signs(big, b, b.scale);
    for (const t of texts.filter((x) => x.bold)) expect(t.y - (b.places[0].y + 950) * b.scale).toBeCloseTo(50, 6);
  });

  it("the lines at both ends of a size go out from the cabinet, 3 px beside it to 5 px over the size", () => {
    const front = views("front"), b = arrange(front, DESK), x = b.places[0].x * b.scale, y = b.places[0].y * b.scale, { lines } = signs(front, b, b.scale), px = (v: number) => +v.toFixed(1);
    const at = x - 10 * b.scale - 20, foot = y + 901 * b.scale, right = x + 600 * b.scale;
    for (const end of [y, foot]) expect(lines).toContain(`M${px(x - 3)} ${px(end)}L${px(at - 5)} ${px(end)}`);
    for (const end of [x, right]) expect(lines).toContain(`M${px(end)} ${px(foot + 3)}L${px(end)} ${px(foot + 31)}`);
  });

  it("every size line is as long as what it measures", () => {
    const lines = [...at(1).lines.matchAll(/M(\S+) (\S+)L(\S+) (\S+?)(?=M|$)/g)].map((m) => m.slice(1).map(Number));
    const long = lines.map(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1));
    for (const mm of [901, 600, 250]) expect(long.some((l) => Math.abs(l - mm) < 0.11)).toBe(true);
  });
});

describe("a thing that is moved", () => {
  const thing: Movable = { what: "handle", lines: "", area: { x: 0, y: 0, w: 1, h: 1 }, y: 450, usual: 450, from: 27.5, to: 797 };
  it("goes in steps of 5 mm and stays on the door", () => {
    expect([301, 303, 640.4].map((y) => dragTo(thing, y, 1))).toEqual([300, 305, 640]);
    expect(dragTo({ ...thing, to: 797.5 }, 2000, 1)).toBe(797); // whole mm
    expect([-500, 10, 2000].map((y) => dragTo(thing, y, 1))).toEqual([28, 28, 797]);
  });
  it("its usual place holds it, for 6 px on the screen", () => {
    expect([445, 455].map((y) => dragTo({ ...thing, usual: 452 }, y, 1))).toEqual([445, 452]);
    expect([435, 468].map((y) => dragTo({ ...thing, usual: 452 }, y, 0.3))).toEqual([452, 452]);
    expect(dragTo({ ...thing, usual: 452 }, 455, 4)).toBe(455);
    expect([451, 454].map((y) => dragTo({ from: 27.5, to: 797 }, y, 1))).toEqual([450, 455]); // without one only the steps count
    expect([dragTo({ ...thing, usual: 20 }, 18, 1), dragTo({ ...thing, usual: 800 }, 802, 1)], "a place where it can't be holds nothing").toEqual([28, 797]);
  });
});

describe("the panel in it", () => {
  const PLC = { lib_key: "plc", source: "dxf" as const, name: "PLC", width_mm: 70, height_mm: 100, block_ref: "b",
    svg_ref: `<svg viewBox="0 0 7000 10000"><defs><style>.C1 {stroke: #ffffff; stroke-width: 25; fill: none;}</style></defs><path d="M0 0 L7000 10000" class="C1" /></svg>` };
  const LIB: Library = { box: newCustomPart("box"), plc: PLC };
  const model = (() => { const m = addElement(layout(), "box", LIB, 100, 100); return updateElement(m.model, m.id, { tag: "K1" }); })();
  const drawing = (bold = 1) => { const p = panelPicture(model, LIB, [], bold); return { ...p, svg: decodeURIComponent(p.url.slice(p.url.indexOf(",") + 1)) }; };

  it("is a picture without part tags and row heights, with room for what stands over its edge", () => {
    const { x, y, w, h, svg, url } = drawing();
    expect(url.startsWith("data:image/svg+xml")).toBe(true);
    expect([x, y, w, h]).toEqual([-1000, -1000, 2550, 2800]);
    expect(svg).toContain('viewBox="-1000 -1000 2550 2800"');
    expect(svg).not.toContain(">K1<");
    expect(svg).not.toContain('data-id="plate"'); // the sizes beside the plate
    expect(svg).toContain('width="550" height="800"');
  });

  it("its lines are about as wide on the screen at every zoom, and the dashes keep their length", () => {
    for (const now of [0.05, 0.1, 0.31, 0.5, 1, 2.27, 8]) {
      const px = 0.4 * boldAt(now) * now;
      expect(px).toBeGreaterThan(0.58);
      expect(px).toBeLessThan(0.84);
    }
    expect(boldAt(0.31)).toBe(boldAt(0.33)); // a small zoom needs no new picture
    const [thin, thick] = [drawing(), drawing(4)].map((d) => /<rect x="100"[^>]*>/.exec(d.svg)![0]);
    expect(thin).toContain('stroke-width="0.4" stroke-dasharray="8 5"');
    expect(thick).toContain('stroke-width="1.6" stroke-dasharray="8 5"');
  });

  it("also a set, and the lines of a drawing out of a file", () => {
    const m = addSet(addElement(model, "plc", LIB, 300, 100).model, "box", 2, { x_mm: 100, y_mm: 400 }).model;
    const [thin, thick] = [1, 4].map((bold) => decodeURIComponent(panelPicture(m, LIB, [], bold).url));
    expect([...thin.matchAll(/stroke-width="0.3" stroke-dasharray="8 5"/g)]).toHaveLength(2);
    expect([...thick.matchAll(/stroke-width="1.2" stroke-dasharray="8 5"/g)]).toHaveLength(2);
    expect([thin, thick].map((s) => /stroke-width: (\d+)/.exec(s)![1])).toEqual(["25", "100"]);
  });

  it("a part of the library on a door is such a picture, too: only itself, with room for the line around it", () => {
    const of = (key: string, bold: number) => { const { url, ...box } = partPicture(LIB, key, bold); return { box, svg: decodeURIComponent(url.slice(url.indexOf(",") + 1)) }; };
    const { box, svg } = of("plc", 1);
    expect(box).toEqual({ x: -1, y: -1, w: 72, h: 102 });
    expect(svg).toContain('viewBox="-1 -1 72 102"');
    expect(svg).toContain('<rect x="0" y="0" width="70" height="100" fill="#fff"');
    expect(svg.indexOf("<defs>")).toBeLessThan(svg.indexOf("<use"));
    expect(/stroke-width: (\d+)/.exec(of("plc", 4).svg)![1]).toBe("100");
    expect(of("box", 1).svg).toContain('stroke-dasharray="8 5"');
  });

  it("a wire duct behind a lamp has no text", () => {
    const d = addDuct(model, "horizontal"), m = updateDuct(d.model, d.id, { x_mm: 60, y_mm: 0, length_mm: 430, width_mm: 40 });
    const text = (covered: { x: number; y: number; w: number; h: number }[]) => decodeURIComponent(panelPicture(m, LIB, covered, 1).url).includes("WIRE DUCT 40X60 MM");
    expect([text([]), text([{ x: 100, y: 0, w: 300, h: 26 }])]).toEqual([true, false]);
  });
});
