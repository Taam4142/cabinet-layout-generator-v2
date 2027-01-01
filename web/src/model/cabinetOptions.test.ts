import { describe, expect, it } from "vitest";
import { cabinetSvgs, composeCabinetPages } from "../render/cabinetPages";
import { composePageSvg } from "../render/page";
import { exampleCabinet } from "./cabinet.example";
import { readPictures } from "./cabinet";
import { around, readLines } from "./cabinetLines";
import { choose, lockAreas, makersPictures, missingOptions, moved, optionFacts, optionsText, withOptions } from "./cabinetOptions";
import { inCabinet, type InCabinet } from "./cabinetPanel";
import { cabinetSheet } from "./cabinetSheet";
import { circle, lampFor, lampLines, rect } from "./cabinetSymbols";
import { addDuct, updateDuct } from "./edit";
import { newModel } from "./factory";
import { boxesOverlap, type Box } from "./geometry";
import type { CabinetOptions, CabinetPictures, CabinetView, LayoutModel } from "./types";
import { unreadable, validate } from "./validate";

/** 27 mm wide, with a hole for the key. */
const round = (x: number, y: number, r = 13.5) => circle(x, y, r) + circle(x, y, 8.8) + `M${x - 2} ${y}L${x + 2} ${y}`;

const DOOR = rect(0, 0, 600, 901), SIDE = rect(0, 20, 15, 861) + "M22 0L22 901" + rect(22, 0, 228, 901), HEADS = rect(-7, 76, 7, 28) + rect(-7, 796, 7, 28);
const TWO_LOCKS = round(50, 90) + round(50, 810);
/** Small lines at the height of a lock, and below and above it: they belong to something else. */
const MARKS = "M300 90L310 90M48 700L52 700", SIDE_MARKS = "M100 90L110 90M-5 700L-1 700";
/** The frame around the opening, the maker's own panel with a nut, and a hinge at the right. */
const FRAME = DOOR + rect(23, 40, 554, 830) + "M24 100L24 130M300 45L310 45", PANEL = rect(25, 50, 550, 800) + circle(45, 63, 7), HINGE = rect(580, 100, 10, 30);
const PICTURES: CabinetPictures = { front: DOOR + TWO_LOCKS + MARKS, inner: FRAME + PANEL + HINGE, door2: DOOR + round(68, 150) + HINGE, right: SIDE + HEADS + SIDE_MARKS };
const flat = { x_mm: 0, y_mm: 0, width_mm: 600, height_mm: 901 }, side = { x_mm: -7, y_mm: 0, width_mm: 257, height_mm: 901 };

/** The invented cabinet, 600 × 901 × 250, with these pictures and these options. */
function cabinet(options: CabinetOptions, pictures: CabinetPictures = PICTURES): { model: InCabinet; pictures: CabinetPictures } {
  const drawing = exampleCabinet(), box = (v: CabinetView) => (v === "left" || v === "right" ? side : flat);
  drawing.geometry.views = Object.fromEntries((Object.keys(pictures) as CabinetView[]).map((v) => [v, { ...box(v) }]));
  const model = { ...newModel("T", "tall_floor", drawing), cabinet: { drawing, ...options } };
  if (!inCabinet(model)) throw new Error();
  return { model, pictures };
}
const made = (options: CabinetOptions, pictures?: CabinetPictures) => { const c = cabinet(options, pictures); return withOptions(c.model, c.pictures); };
const facts = (options: CabinetOptions, pictures?: CabinetPictures) => { const c = cabinet(options, pictures); return optionFacts(c.model.cabinet, c.pictures); };
/** What is new in a view: one box around it. */
const added = (view: CabinetView, options: CabinetOptions, pictures = PICTURES): Box | null => {
  const old = readLines(pictures[view] ?? "").map((l) => l.d), fresh = readLines(made(options, pictures).pictures[view] ?? "").filter((l) => !old.includes(l.d));
  return fresh.length ? around(fresh.map((l) => l.box)) : null;
};
const gone = (view: CabinetView, options: CabinetOptions, pictures = PICTURES) => {
  const now = made(options, pictures).pictures[view] ?? "";
  return readLines(pictures[view] ?? "").map((l) => l.d).filter((d) => !now.includes(d)).join("");
};
const HANDLE = { lock: "handle" } as const, KEY = { master_key: "below" } as const, BOTH = { ...HANDLE, ...KEY }, RIGHT = { side: "right" } as const;
const box = (x: number, y: number, w: number, h: number) => ({ x: expect.closeTo(x, 1), y: expect.closeTo(y, 1), w: expect.closeTo(w, 1), h: expect.closeTo(h, 1) });
const own = (x: number) => { // a handle that the maker drew, and feet and a hook that are none
  const feet = [0, 520].map((at) => rect(at, 860, 80, 40) + rect(at + 10, 870, 10, 10) + rect(at + 30, 870, 10, 10)).join("") + rect(5, 5, 10, 10);
  return { ...PICTURES, front: DOOR + rect(x, 380, 34, 200) + rect(x + 5, 390, 20, 20) + feet };
};
const DOORS = { ...PICTURES, front: `${DOOR}M298 10L298 890M302 10L302 890` };

describe("what the maker drew", () => {
  it("is without the handle and the master key lock, but on the side that the project wants", () => {
    const c = cabinet({ ...BOTH, limit_switch: true, lamp: true }), turned = cabinet({ ...BOTH, ...RIGHT });
    expect(makersPictures(c.model, c.pictures)).toBe(c.pictures);
    expect(makersPictures(turned.model, turned.pictures)).toEqual(made(RIGHT).pictures);
  });
});

describe("where the locks are", () => {
  const areas = (options: CabinetOptions) => { const c = cabinet(options); return lockAreas(c.model, c.pictures); };
  it("the maker's round ones, or the handle and the master key lock", () => {
    expect(areas({})).toEqual([box(36.5, 76.5, 27, 27), box(36.5, 796.5, 27, 27)]);
    expect(areas({ limit_switch: true, lamp: true })).toHaveLength(2);
    expect(areas(HANDLE)).toEqual([added("front", HANDLE)]);
    expect(areas(BOTH)).toHaveLength(2);
    expect(areas(KEY)).toHaveLength(3);
    expect(areas(RIGHT)[0]).toEqual(box(600 - 63.5, 76.5, 27, 27));
  });
});

describe("without a choice", () => {
  it("fans, filters and spec lines are no change of the cabinet: they come later, in front of it or beside it", () => {
    const { model, pictures } = cabinet({}), more = { ...model, cabinet: { ...model.cabinet, fans: [{ side: "left" as const, inch: 4 as const, y_mm: 300 }], lines: ["RAL 7032"], plate_at_mm: 230 } }, done = withOptions(more, pictures);
    expect([done.model === more, done.pictures === pictures]).toEqual([true, true]);
  });

  it("nothing is touched, also not copied", () => {
    const c = cabinet({}), out = withOptions(c.model, c.pictures);
    expect(out.model).toBe(c.model);
    expect(out.pictures).toBe(c.pictures);
    expect(out.inFront).toEqual({});
  });
});

describe("a handle in place of the round locks", () => {
  it("both round locks are gone, from the front and from the side, and nothing else", () => {
    expect(gone("front", HANDLE)).toBe(TWO_LOCKS);
    expect(gone("right", HANDLE)).toBe(HEADS);
    for (const view of ["inner", "door2"] as const) expect(made(HANDLE).pictures[view]).toBe(PICTURES[view]); // the second door keeps its own
  });

  it("one handle at half height of the door, as far from its edge as the locks were, 42 mm in front of it", () => {
    expect(added("front", HANDLE)).toEqual(box(50 - 27.5, 450 - 27.5, 55, 27.5 + 104));
    expect(added("right", HANDLE)).toEqual(box(-42, 450 - 27.5, 42, 27.5 + 104.5));
  });

  it("or at the height that somebody typed; both round locks are gone anyway", () => {
    expect(added("front", { ...HANDLE, handle_y_mm: 300 })!.y).toBeCloseTo(300 - 27.5);
    expect(added("right", { ...HANDLE, handle_y_mm: 300 })!.y).toBeCloseTo(300 - 27.5);
    expect(gone("front", { ...HANDLE, handle_y_mm: 300 })).toBe(TWO_LOCKS);
    expect(made({ handle_y_mm: 300 }).pictures).toEqual(PICTURES); // a height alone is no handle
  });

  it("beside a glass that is too near it stands in the middle of the frame", () => {
    const glass = (x: number) => ({ ...PICTURES, front: PICTURES.front + rect(x, 100, 600 - 2 * x, 700) });
    const middle = (x: number) => { const b = added("front", HANDLE, glass(x))!; return b.x + b.w / 2; };
    expect([67, 79, 80, 91].map(middle)).toEqual([33.5, 39.5, 50, 50]);
    expect(middle(40)).toBeCloseTo(300); // a window that begins before the locks: between its edges
    const b = added("front", HANDLE, { ...PICTURES, front: TWO_LOCKS + rect(67, 100, 466, 700) })!; // the door itself has no lines
    expect(b.x + b.w / 2).toBe(33.5);
    const edge = added("front", HANDLE, { ...PICTURES, front: `${DOOR}${TWO_LOCKS}M20 100L20 800M5 100L5 800M90 100L90 800${rect(67, 100, 466, 700)}` })!; // the nearest lines count
    expect(edge.x + edge.w / 2).toBe(43.5);
  });

  it("the locks at the right: there it is, too", () => {
    expect(added("front", HANDLE, { ...PICTURES, front: DOOR + round(550, 90) + round(550, 810) })!.x + 27.5).toBeCloseTo(550);
  });

  it("one lock or three: one handle in their middle, on whole mm", () => {
    const at = (...ys: number[]) => added("front", HANDLE, { ...PICTURES, front: DOOR + ys.map((y) => round(50, y)).join("") })!.y + 27.5;
    expect([at(300), at(90, 400, 810), at(91.2, 810)]).toEqual([expect.closeTo(300, 1), expect.closeTo(450, 1), expect.closeTo(451, 5)]);
    const one = added("front", HANDLE, { ...PICTURES, front: `${DOOR}${round(50, 300)}M51 300L57 300` })!; // a line of the lock is not in its way
    expect(one.x + 27.5).toBeCloseTo(50);
  });

  it("what is no round lock stays, and it says why", () => {
    const why = "The front of this cabinet has no round locks, so there is nothing to replace.";
    const cases: Record<string, string> = {
      "a single hole, and a smaller one somewhere else": circle(50, 90, 13.5) + circle(300, 810, 5), "too small": round(50, 90, 9.9), "too large": round(50, 90, 20.1), "far from the edge": round(101, 90),
      "above the door": round(50, -5), "below it": round(50, 905), "at both sides, so it is a cover": round(50, 90) + round(550, 90), "a plain door": "",
      "a square": rect(37, 77, 26, 26) + rect(42, 82, 16, 16),
      "an oval": "M63.5 90A15 15 0 0 1 50 98A15 15 0 0 1 36.5 90A15 15 0 0 1 50 82A15 15 0 0 1 63.5 90Z" + circle(50, 90, 5),
    };
    for (const [what, lines] of Object.entries(cases)) {
      const pictures = { ...PICTURES, front: DOOR + lines };
      expect(facts({}, pictures).problems.lock, what).toBe(why);
      expect(facts({}, pictures).handle_y, what).toBeNull();
      expect(made(HANDLE, pictures).pictures, what).toEqual(pictures);
    }
    expect(facts({}).problems).toEqual({});
    expect(facts({}, { ...PICTURES, front: `M0 0H600V901H0Z${TWO_LOCKS}` }).problems.lock).toBe(why); // lines that this app can't read
  });
});

describe("a master key lock", () => {
  const top = (options: CabinetOptions, pictures = PICTURES) => added("inner", options, pictures)!.y;

  it("with round locks at half height, on their side: on the door in front, only the tab when it is open", () => {
    expect(added("front", KEY)).toEqual(box(-30.5, 450 - 26, 68.5, 52));
    for (const view of ["inner", "door2"] as const) expect(added(view, KEY)).toEqual(box(-30.5, 450 - 26, 30.5, 52));
    expect(added("right", KEY)).toEqual(box(-7, 450 - 26, 7 + 22 + 1 + 31, 52)); // on the door, and on the cabinet behind it
    for (const view of ["front", "inner", "door2", "right"] as const) expect(gone(view, KEY)).toBe(""); // the round locks stay
    expect(top({ master_key: "above" })).toBe(450 - 26); // without a handle both words mean half height
  });

  it("with a handle below it or above it, 40 mm away, also when the handle has another height", () => {
    expect(top(BOTH)).toBeCloseTo(450 + 104 + 40);
    expect(top({ ...HANDLE, master_key: "above" })).toBeCloseTo(450 - 27.5 - 40 - 52);
    expect(top({ ...BOTH, handle_y_mm: 200 })).toBeCloseTo(200 + 104 + 40);
    for (const master_key of ["below", "above"] as const) {
      const key = { ...added("inner", { ...HANDLE, master_key })!, w: 38 + 30.5 };
      expect(boxesOverlap(added("front", HANDLE)!, key)).toBe(false);
      expect(added("right", { ...HANDLE, master_key })!.y).toBeCloseTo(Math.min(key.y, 450 - 27.5));
    }
  });

  it("without room there it goes to the other side of the handle", () => {
    expect(top({ ...BOTH, handle_y_mm: 760 })).toBeCloseTo(760 - 27.5 - 40 - 52);
    expect(top({ ...HANDLE, master_key: "above", handle_y_mm: 60 })).toBeCloseTo(60 + 104 + 40);
  });

  it("at the height that somebody typed, also on the handle: then the window says so", () => {
    expect(top({ ...HANDLE, master_key: 200 })).toBeCloseTo(174);
    expect(facts({ ...HANDLE, master_key: 200 })).toMatchObject({ key_y: 200, keyOnHandle: false, hasHandle: true });
    expect([380, 396, 397.5, 500, 579, 580, 581].map((master_key) => facts({ ...HANDLE, master_key }).keyOnHandle)).toEqual([false, false, true, true, true, false, false]);
    expect(facts({ master_key: 450 }).keyOnHandle).toBe(false); // no handle
    expect(facts(HANDLE).keyOnHandle).toBe(false); // no master key lock
  });

  it("a cabinet with a handle of its own: on that side, below or above it", () => {
    expect(added("front", KEY, own(6))).toEqual(box(-30.5, 580 + 40, 68.5, 52));
    expect(added("front", KEY, own(560))).toEqual(box(600 - 38, 580 + 40, 68.5, 52));
    expect(added("inner", { master_key: "above" }, own(560))).toEqual(box(600, 380 - 40 - 52, 30.5, 52));
    expect(facts({}, own(560))).toMatchObject({ side: "right", hasHandle: true, handle_y: null });
  });

  it("a door without any lock: at the left; a round lock in its way: below that", () => {
    expect(added("front", KEY, { ...PICTURES, front: DOOR })).toEqual(box(-30.5, 451 - 26, 68.5, 52)); // half of 901, on whole mm
    expect(top(KEY, { ...PICTURES, front: DOOR + round(50, 450) })).toBeCloseTo(450 + 13.5 + 40);
  });

  it("round locks at the right: there it is, and its round parts stay round", () => {
    const right = { ...PICTURES, front: DOOR + round(550, 90) + round(550, 810) };
    expect(added("front", KEY, right)).toEqual(box(600 - 38, 450 - 26, 68.5, 52));
    expect(added("inner", KEY, right)).toEqual(box(600, 450 - 26, 30.5, 52));
    const circles = readLines(made(KEY, right).pictures.front!).filter((l) => l.d.split("A").length === 5 && l.box.y > 400 && l.box.y < 500);
    expect(circles.map((l) => l.box.w)).toEqual([13, 22, 22]);
    for (const { box: b, points } of circles) for (const p of points) expect(Math.hypot(p.x - b.x - b.w / 2, p.y - b.y - b.h / 2)).toBeCloseTo(b.w / 2, 1);
  });

  it("two front doors: no place for it, and it says why", () => {
    expect(facts({}, DOORS)).toMatchObject({ side: null, key_y: null, hasHandle: false });
    expect(facts({}, DOORS).problems.master_key).toBe("This cabinet has two front doors. They open in the middle, so there is no place for it at the side.");
    expect(made(KEY, DOORS).pictures).toEqual(DOORS);
    expect(facts({}, { ...PICTURES, front: `${DOOR}M300 400L300 500` }).problems.master_key).toBeUndefined(); // a short line is no second door
  });
});

describe("the lock on the other side", () => {
  it("front, second door and frame as in a mirror: the hinges go to the left. The side view stays", () => {
    const { pictures } = made(RIGHT);
    expect(readLines(pictures.front!).filter((l) => l.d.includes("A13.5")).map((l) => [l.box.x + 13.5, l.box.y + 13.5])).toEqual([[550, 90], [550, 810]]);
    const at = (view: "inner" | "door2") => readLines(pictures[view]!).filter((l) => Math.round(l.box.w) === 10 && Math.round(l.box.h) === 30).map((l) => l.box.x);
    expect([at("inner"), at("door2")]).toEqual([[10], [10]]);
    expect(pictures.right).toBe(PICTURES.right);
    expect(facts(RIGHT).side).toBe("left"); // as the maker drew it
  });

  it("the panel and its nuts are not turned: they belong to the project", () => {
    const { model } = made(RIGHT), before = cabinet(RIGHT).model;
    expect(model.cabinet.drawing.geometry.panel).toEqual(before.cabinet.drawing.geometry.panel);
    expect(model.cabinet.drawing.geometry.nuts).toEqual(before.cabinet.drawing.geometry.nuts);
    expect(made(RIGHT).pictures.inner).not.toContain("A7 7"); // the maker's own panel is left out anyway
  });

  it("how far each view reaches is turned, too", () => {
    const c = cabinet(RIGHT, PICTURES), views = c.model.cabinet.drawing.geometry.views;
    Object.assign(views, { front: { x_mm: -10, y_mm: 0, width_mm: 616, height_mm: 901 }, inner: { x_mm: -10, y_mm: 0, width_mm: 612, height_mm: 901 } });
    expect(withOptions(c.model, PICTURES).model.cabinet.drawing.geometry.views).toMatchObject({ front: { x_mm: -6, width_mm: 616 }, inner: { x_mm: -2, width_mm: 612 }, right: side });
    expect(views.front!.x_mm).toBe(-10); // the project itself isn't touched
  });

  it("handle, master key lock and limit switch go with it", () => {
    const { pictures, inFront } = made({ ...RIGHT, ...BOTH, limit_switch: true }), front = around(readLines(pictures.front!).filter((l) => l.box.y > 420 && l.box.y + l.box.h < 680).map((l) => l.box));
    expect(pictures.front).not.toContain("A13.5");
    expect(front.x + front.w).toBeCloseTo(630.5);
    expect(front.x).toBeCloseTo(550 - 27.5);
    expect(inFront.inner![0].area.x).toBeGreaterThan(500);
  });

  it("the side where it is already changes nothing", () => {
    expect(made({ side: "left" }).pictures).toEqual(PICTURES);
    expect(made({ side: "right" }, own(560)).pictures).toEqual(own(560));
    expect(around(readLines(made({ side: "left" }, own(560)).pictures.front!).filter((l) => l.box.y === 380).map((l) => l.box)).x).toBe(600 - 560 - 34);
  });

  it("not with two doors, and not when something stands beside the cabinet", () => {
    expect(facts({}, DOORS).problems.side).toBe("This cabinet has two front doors. They open in the middle.");
    expect(made(RIGHT, DOORS).pictures).toEqual(DOORS);
    const light = cabinet(RIGHT), reach = (x_mm: number, width_mm: number) => { light.model.cabinet.drawing.geometry.views.front = { x_mm, y_mm: 0, width_mm, height_mm: 901 }; return optionFacts(light.model.cabinet, PICTURES).problems.side; };
    expect(reach(-139, 812)).toBe("Something stands beside this cabinet, like a warning light. It would go to the other side, too.");
    expect(withOptions(light.model, PICTURES).pictures).toEqual(PICTURES);
    expect([reach(-20, 640), reach(-20, 636), reach(-20, 634), reach(0, 606)].map(Boolean)).toEqual([false, false, true, true]); // a roof reaches as far on both sides
    expect(facts({}, { ...PICTURES, inner: "M0 0H600V901H0Z" }).problems.side).toBe("The lines of this cabinet can't be turned.");
  });
});

describe("choosing", () => {
  it("changes only that; what is taken away leaves nothing behind", () => {
    const { model: { cabinet: c } } = cabinet({ ...BOTH, handle_y_mm: 300 });
    expect(choose(c, { lamp: true })).toEqual({ ...c, lamp: true });
    const less = choose(c, { lock: undefined, handle_y_mm: undefined });
    expect(Object.keys(less).sort()).toEqual(["drawing", "master_key"]);
    expect(less.drawing).toBe(c.drawing);
    expect(Object.keys(c)).toContain("lock"); // the one before is as it was: Undo needs it
  });
});

describe("what can be moved up and down", () => {
  const all = (options: CabinetOptions, pictures?: CabinetPictures) => made(options, pictures).movable;
  const now = (options: CabinetOptions, i: number, y: number) => { const { model: { cabinet: c } } = cabinet(options), { drawing: _, ...chosen } = choose(c, moved(all(options)[i], y)); return chosen; };

  it("the new handle and the master key lock, as they are drawn", () => {
    const front = made(BOTH).pictures.front!, things = all(BOTH);
    expect(things.map((m) => [m.what, m.y, m.usual])).toEqual([["handle", 450, 450], ["master_key", 620, 620]]);
    for (const { lines, area, y } of things) {
      expect(front).toContain(lines);
      expect(around(readLines(lines).map((l) => l.box))).toEqual(area);
      expect(y).toBeGreaterThan(area.y);
      expect(y).toBeLessThan(area.y + area.h);
    }
  });

  it("only what the project chose: no lock of the maker, no switch, no lamp", () => {
    expect([all({}), all({ limit_switch: true, lamp: true }), all(HANDLE, DOORS), all(KEY, DOORS)]).toEqual([[], [], [], []]);
    expect(all(BOTH, own(10)).map((m) => m.what)).toEqual(["master_key"]);
  });

  it("so far as it stays on the door", () => {
    const [handle, key] = all({ ...BOTH, handle_y_mm: 300, master_key: 700 });
    expect([handle.y, handle.usual, handle.from, handle.to]).toEqual([300, 450, 27.5, 797]);
    expect([key.y, key.usual, key.from, key.to]).toEqual([700, 470, 26, 875]); // its usual place goes with the handle
    for (const y of [handle.from, handle.to]) expect(validate({ ...cabinet({ ...HANDLE, handle_y_mm: y }).model }, {}).filter((i) => i.code === "BAD_OPTION")).toEqual([]);
  });

  it("moved it has a height of its own, back at its usual place it has none", () => {
    expect(now(BOTH, 0, 300)).toEqual({ ...BOTH, handle_y_mm: 300 });
    expect(now({ ...BOTH, handle_y_mm: 300 }, 0, 450)).toEqual(BOTH);
    expect(now(BOTH, 1, 700)).toEqual({ ...HANDLE, master_key: 700 });
    expect(now({ ...HANDLE, master_key: 700 }, 1, 620)).toEqual(BOTH);
    expect(now({ ...HANDLE, master_key: "above" }, 1, 100)).toEqual({ ...HANDLE, master_key: 100 });
  });
});

describe("a limit switch", () => {
  const area = (options: CabinetOptions, pictures = PICTURES, view: CabinetView = "inner") => made({ limit_switch: true, ...options }, pictures).inFront[view]?.at(-1)?.area;

  it("at the top of the opening, on the side of the lock, the roller 10 mm from the frame", () => {
    expect(area({})).toEqual(box(23 + 10 + 11, 40, 50, 22));
    expect(area(RIGHT)).toEqual(box(577 - 10 - 61, 40, 50, 22));
    expect(area({}, own(560))).toEqual(box(577 - 10 - 61, 40, 50, 22));
    for (const options of [{}, RIGHT]) {
      const { area: a, lines } = made({ limit_switch: true, ...options }).inFront.inner![0], all = around(readLines(lines).map((l) => l.box));
      expect(all).toEqual(options === RIGHT ? box(a.x, 40, 61, 22) : box(a.x - 11, 40, 61, 22)); // the roller is outside of the area
    }
  });

  it("a frame that isn't the same on both sides turns with the door", () => {
    const uneven = { ...PICTURES, inner: DOOR + rect(23, 40, 547, 830) + PANEL };
    expect(area({}, uneven)).toEqual(box(44, 40, 50, 22));
    expect(area(RIGHT, uneven)).toEqual(box(577 - 71, 40, 50, 22)); // its left edge, 23, is at the right now
  });

  it("you see it with the second door closed, too, but not from the front or the side", () => {
    expect(Object.keys(made({ limit_switch: true }).inFront).sort()).toEqual(["door2", "inner"]);
    expect(made({ limit_switch: true }).pictures).toEqual(PICTURES);
    const { door2: _, ...one } = PICTURES;
    expect(Object.keys(made({ limit_switch: true }, one).inFront)).toEqual(["inner"]);
  });

  it("two front doors: beside their middle; a cabinet without a drawing of its inside: at its panel", () => {
    expect(area({}, DOORS)).toEqual(box(310 + 11, 40, 50, 22));
    const { inner: _, ...none } = PICTURES;
    expect(area({}, none)).toEqual(box(21, 0, 50, 22)); // nothing is known about a frame: at the edge of the cabinet
  });
});

describe("a lamp", () => {
  /** The same cabinet, so wide. */
  const wide = (w: number) => {
    const c = cabinet({ lamp: true }, { ...PICTURES, inner: rect(0, 0, w, 901) + rect(23, 40, w - 46, 830) + rect(25, 50, w - 50, 800) }), { body, panel } = c.model.cabinet.drawing.geometry;
    body.width_mm = w; panel.width_mm = w - 50;
    return withOptions(c.model, c.pictures).inFront.inner?.[0];
  };

  it("the width decides: LED T8 of 600 mm from 630 mm on, LED T5 of 300 mm below", () => {
    expect([1200, 800, 630, 629, 450, 320, 319].map((w) => lampFor(w)?.name)).toEqual(["LED T8", "LED T8", "LED T8", "LED T5", "LED T5", "LED T5", undefined]);
    expect(wide(800)).toMatchObject({ area: box(100, 41, 600, 26), text: "LED T8" });
    expect(wide(450)).toMatchObject({ area: box(75, 41, 300, 24), text: "LED T5" });
    expect([wide(300), facts({}).lamp?.watt]).toEqual([undefined, 4]);
  });

  it("in the middle of the width, right below the frame; what is behind the frame isn't drawn", () => {
    const { area, lines } = wide(630)!, all = around(readLines(lines).map((l) => l.box));
    expect(area).toEqual(box(23, 41, 584, 26)); // 15 to 615 is behind the frame at both ends
    expect(all).toEqual(area);
    expect(readLines(lines).filter((l) => l.box.w === 0).map((l) => l.box.x)).toEqual([15 + 26, 615 - 26]); // its holders, not its ends
    expect(readLines(wide(800)!.lines).filter((l) => l.box.w === 0).map((l) => l.box.x)).toEqual([100, 126, 674, 700]);
  });

  it("also when a wide frame hides its holders", () => {
    const lines = readLines(lampLines(lampFor(630)!, 15, 41, 50, 580));
    expect(around(lines.map((l) => l.box))).toEqual(box(50, 41, 530, 26));
    expect(lines.filter((l) => l.box.w === 0)).toEqual([]);
  });

  it("only with the second door open", () => {
    expect(Object.keys(made({ lamp: true }).inFront)).toEqual(["inner"]);
    expect(made({ lamp: true, limit_switch: true }).inFront.inner).toHaveLength(2);
    expect(made({ lamp: true, limit_switch: true }).inFront.door2).toHaveLength(1);
  });

  it("the frame may lie a little over the panel, but a line far below the top is no frame", () => {
    const top = (y: number) => made({ lamp: true }, { ...PICTURES, inner: DOOR + rect(23, y, 554, 830) + PANEL }).inFront.inner![0].area.y;
    expect([top(30), top(62), top(63)]).toEqual([31, 63, 1]);
  });
});

describe("the side views", () => {
  it("from the left the front is at the right: everything as in a mirror", () => {
    const mirror = { x_mm: 0, y_mm: 0, width_mm: 257, height_mm: 901 }, left = rect(235, 20, 15, 861) + "M228 0L228 901" + rect(0, 0, 228, 901), heads = rect(250, 76, 7, 28) + rect(250, 796, 7, 28);
    const { right: _, ...rest } = PICTURES, pictures = { ...rest, left: left + heads }, c = cabinet({ ...HANDLE, master_key: "above" }, pictures);
    c.model.cabinet.drawing.geometry.views.left = mirror;
    const out = withOptions(c.model, pictures), fresh = around(readLines(out.pictures.left!.replace(left, "")).map((l) => l.box));
    expect(out.pictures.left).not.toContain(heads);
    expect(fresh).toEqual(box(250 - 22 - 1 - 31, 450 - 27.5 - 40 - 52, 42 + 22 + 1 + 31, 27.5 + 40 + 52 + 104.5));
    expect(readLines(out.pictures.left!)).toHaveLength(readLines(left).length + 5 + 6);
  });

  it("both sides are drawn: both get it", () => {
    const pictures = { ...PICTURES, left: rect(0, 0, 250, 901) };
    expect(added("left", KEY, pictures)!.w).toBeCloseTo(7 + 22 + 1 + 31);
    expect(added("right", KEY, pictures)!.w).toBeCloseTo(7 + 22 + 1 + 31);
  });

  it("a door that stands in front of the cabinet, and a drawing without its front edge", () => {
    const far = { ...PICTURES, right: rect(-30, 20, 23, 861) + rect(0, 0, 250, 901) }, plain = { ...PICTURES, right: "M0 0L250 0L250 901L0 901" };
    expect(added("right", HANDLE, far)!.x).toBeCloseTo(-30 - 42);
    expect(added("right", KEY, far)).toEqual(box(-37, 450 - 26, 7 + 23 + 1 + 31, 52)); // the door is 23 thick: up to its back
    expect(added("right", KEY, plain)).toEqual(box(-7, 450 - 26, 7 + 22 + 1 + 31, 52));
  });
});

describe("a view that the maker didn't draw", () => {
  it("has its outline, with the lock on it", () => {
    const { front, right } = PICTURES, c = cabinet(KEY, { front, right }), out = withOptions(c.model, { front, right });
    expect(out.pictures.inner!.startsWith("M0 0L600 0L600 901L0 901Z")).toBe(true);
    expect(out.pictures.door2).toBeUndefined(); // no second door
    expect(out.model.cabinet.drawing.geometry.views.inner).toEqual({ x_mm: -30.5, y_mm: 0, width_mm: 630.5, height_mm: 901 });
    const only = cabinet(BOTH, { front }), sheet = withOptions(only.model, { front });
    expect(sheet.pictures.right!.startsWith("M0 0L250 0L250 901L0 901Z")).toBe(true); // the sheet shows this side
    expect(sheet.pictures.left).toBeUndefined();
  });
});

describe("on the sheet", () => {
  const texts = (svg: string) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((t) => t[1]);

  it("there is room for them: the views know how far they reach, and the height stands left of the tab", () => {
    const { views } = made(BOTH).model.cabinet.drawing.geometry, c = cabinet(BOTH);
    expect([views.front!.x_mm, views.inner!.x_mm, views.door2!.x_mm, views.right!.x_mm]).toEqual([-30.5, -30.5, -30.5, -42]);
    expect(views.front!.width_mm).toBe(630.5);
    expect(c.model.cabinet.drawing.geometry.views.front).toEqual(flat); // the project itself isn't touched
    const area = { x: 15, y: 15, w: 390, h: 243 }, tall = (m: InCabinet) => { const s = cabinetSheet(m.cabinet, m.plate, area, 1); return (s.views[0].x - s.texts.find((t) => t.text === "901")!.x) * s.n; };
    expect(tall(made(BOTH).model) - tall(c.model)).toBeCloseTo(30.5, 1);
  });

  it("the page with the cabinet has them, the page with the panel and \"Panel only\" are as without", () => {
    const every = { ...BOTH, ...RIGHT, limit_switch: true, lamp: true } as const;
    const pages = (options: CabinetOptions) => { const { model, pictures } = cabinet(options); return { ...composeCabinetPages(model, {}, pictures, "A3"), only: composePageSvg(model, {}, "A3").svg }; };
    const plain = pages({}), all = pages(every), { model, pictures } = cabinet(every);
    expect(cabinetSvgs(model, {}, pictures)[0]).toContain("A27.5 27.5"); // the drawing without a frame, too
    expect(all.svgs[0]).not.toBe(plain.svgs[0]);
    expect([all.svgs[1], all.only]).toEqual([plain.svgs[1], plain.only]);
    expect(all.svgs[0]).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("a lamp hangs in front of the panel: it hides what is behind it, and a wire duct there has no half text", () => {
    const { model, pictures } = cabinet({ lamp: true });
    let m: LayoutModel = { ...model, plate: { ...model.plate, width_mm: 550, height_mm: 800 }, ducts: [] };
    for (const y_mm of [0, 240]) { const d = addDuct(m, "horizontal"); m = updateDuct(d.model, d.id, { x_mm: 0, y_mm, length_mm: 550, width_mm: 40 }); }
    const ducts = (options: CabinetOptions, page: number) => texts(composeCabinetPages({ ...m, cabinet: { drawing: model.cabinet.drawing, ...options } } as InCabinet, {}, pictures, "A3").svgs[page]).filter((t) => t.startsWith("WIRE DUCT")).length;
    expect([ducts({}, 0), ducts({ lamp: true }, 0), ducts({ lamp: true }, 1), ducts({ limit_switch: true }, 0)]).toEqual([2, 1, 2, 2]);
    const { svgs: [svg], scales: [n] } = composeCabinetPages({ ...m, cabinet: model.cabinet } as InCabinet, {}, pictures, "A3");
    expect(texts(svg)).toContain("LED T5");
    expect(svg.indexOf(`<rect x="150" y="41" width="300" height="24" fill="#fff"/>`)).toBeGreaterThan(svg.indexOf(`fill="#fafafa"`)); // after the panel
    expect(svg).toContain(lampLines(lampFor(600)!, 150, 41, 23, 577));
    const em = (of: string) => Number(/font-size="([\d.]+)"[^>]*>LED T5</.exec(of)![1]);
    expect([em(svg), n]).toEqual([16, 8]);
    const tall = structuredClone(model.cabinet); // a sheet at 1:20: larger letters, but not larger than the lamp
    tall.drawing.geometry.body.height_mm = 4000;
    const { svgs: [far], scales: [m20] } = composeCabinetPages({ ...m, cabinet: tall } as InCabinet, {}, pictures, "A3");
    expect([em(far), m20]).toEqual([18, 20]);
  });

  it("only what is really behind it loses its text", () => {
    const { model, pictures } = cabinet({ limit_switch: true }), d = addDuct({ ...model, plate: { ...model.plate, width_mm: 550, height_mm: 800 }, ducts: [] }, "horizontal");
    const duct = (x_mm: number) => texts(composeCabinetPages({ ...updateDuct(d.model, d.id, { x_mm, y_mm: 0, length_mm: 400, width_mm: 40 }), cabinet: model.cabinet } as InCabinet, {}, pictures, "A3").svgs[0]).filter((t) => t.startsWith("WIRE DUCT")).length;
    expect([duct(0), duct(14)]).toEqual([0, 1]); // its letters begin at 66 and 80 mm of the panel, the switch ends at 69
  });

  it("the lines are written like all others: short numbers, bends of a quarter at most", () => {
    const { pictures, inFront } = made({ ...BOTH, ...RIGHT, limit_switch: true, lamp: true }), all = { ...pictures, left: inFront.inner!.map((p) => p.lines).join("") };
    expect(readPictures(all)).toEqual(all);
    for (const d of Object.values(all)) {
      expect(d).not.toMatch(/-0(?![.\d])|\d\.\d{3}|e/);
      for (const line of readLines(d)) expect(line.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });
});

describe("in words", () => {
  const text = (options: CabinetOptions) => optionsText(cabinet(options).model.cabinet);

  it("the choices, for the right side of the app", () => {
    expect([{}, HANDLE, RIGHT, { limit_switch: true, lamp: true } as const].map(text)).toEqual(["", "Handle", "Lock on the right", "Limit switch, LED T5"]);
    expect(text({ side: "left", lock: "handle", handle_y_mm: 500.26, master_key: 700, limit_switch: true, lamp: true })).toBe("Lock on the left, handle at 500.3 mm, master key lock at 700 mm, limit switch, LED T5");
    expect(text(BOTH)).toBe("Handle, master key lock");
    const on = { side: "left", inch: 4, y_mm: 300 } as const, covers = (fans: number, filters: number) => optionsText({ ...cabinet(HANDLE).model.cabinet, fans: Array(fans).fill(on), filters: Array(filters).fill(on) });
    expect([covers(1, 0), covers(2, 1), covers(0, 2)]).toEqual(["Handle, fan", "Handle, 2 fans, filter", "Handle, 2 filters"]);
  });

  it("what this project wants and its cabinet can't have: only what was chosen", () => {
    const missing = (options: CabinetOptions, pictures: CabinetPictures) => { const c = cabinet(options, pictures); return missingOptions(c.model.cabinet, pictures); };
    expect(missing({ ...RIGHT, ...BOTH, limit_switch: true, lamp: true }, DOORS)).toEqual([
      "The lock is on the side where the maker drew it. This cabinet has two front doors. They open in the middle.",
      "The handle is not drawn. The front of this cabinet has no round locks, so there is nothing to replace.",
      "The master key lock is not drawn. This cabinet has two front doors. They open in the middle, so there is no place for it at the side.",
    ]);
    expect([missing({}, DOORS), missing({ ...RIGHT, ...BOTH, limit_switch: true, lamp: true }, PICTURES)]).toEqual([[], []]);
    const small = cabinet({ lamp: true, side: "right" }, own(560));
    small.model.cabinet.drawing.geometry.body.width_mm = 300;
    small.model.cabinet.drawing.geometry.views.front!.width_mm = 350;
    expect(missingOptions(small.model.cabinet, { ...PICTURES, front: rect(0, 0, 300, 901) + rect(260, 380, 34, 200) })).toEqual(["The lamp is not drawn. This cabinet is too narrow for a lamp: 300 mm."]); // the lock is at the right already
  });

  it("a value that this app doesn't know: the layout opens, it is a mistake in the list, and nothing of it is drawn", () => {
    const { model } = cabinet({}), as = (more: object) => ({ ...model, cabinet: { ...model.cabinet, ...more } }) as LayoutModel;
    const found = (more: object) => validate(as(more), {}).filter((i) => i.code === "BAD_OPTION").map((i) => `${i.level}: ${i.message}`);
    const mistake = ["error: This app doesn't know one of the options of the cabinet. Choose again in the tab Cabinet"];
    for (const bad of [{ lock: "padlock" }, { lock: 1 }, { lock: null }, { side: "top" }, { handle_y_mm: "100" }, { handle_y_mm: NaN }, { master_key: "left" }, { master_key: true }, { limit_switch: 2 }, { lamp: "T8" }, { fans: [{ side: "left", inch: 8, y_mm: 1 }] }, { filters: [{ side: "left", inch: 4, y_mm: 1 }, { side: "roof", inch: 4, y_mm: 1 }] }]) {
      expect(found(bad), JSON.stringify(bad)).toEqual(mistake);
    }
    for (const good of [{}, { fans: [{ side: "left", inch: 4, y_mm: 1 }], filters: [] }, { ...RIGHT, ...HANDLE, handle_y_mm: 400, master_key: 600, limit_switch: true, lamp: true }, { limit_switch: false, lamp: false }, { master_key: "above" }]) expect(found(good)).toEqual([]);
    expect(unreadable(as({ lock: "padlock" }))).toBeNull();
    expect(withOptions(as({ lock: "padlock" }) as InCabinet, PICTURES).pictures).toEqual(PICTURES);
  });

  it("a height that is outside of the door, for example after a lower cabinet was chosen", () => {
    const found = (options: CabinetOptions) => validate(cabinet(options).model, {}).filter((i) => i.code === "BAD_OPTION").map((i) => i.message);
    expect(found({ ...HANDLE, handle_y_mm: 1000 })).toEqual(["The handle, 1000 mm from the top, is outside of the door. The cabinet is 901 mm high"]);
    expect(found({ master_key: 890 })).toEqual(["The master key lock, 890 mm from the top, is outside of the door. The cabinet is 901 mm high"]);
    expect([found({ ...HANDLE, handle_y_mm: 797 }), found({ ...HANDLE, handle_y_mm: 27.5 }), found({ master_key: 875 }), found({ master_key: 26 }), found({ handle_y_mm: 5000 })]).toEqual([[], [], [], [], []]);
    expect([found({ ...HANDLE, handle_y_mm: 27 }), found({ ...HANDLE, handle_y_mm: 798 }), found({ master_key: 25 }), found({ master_key: 876 })].map((f) => f.length)).toEqual([1, 1, 1, 1]);
  });
});
