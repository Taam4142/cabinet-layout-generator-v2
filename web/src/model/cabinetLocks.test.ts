import { describe, expect, it } from "vitest";
import { cabinetSvgs, composeCabinetPages } from "../render/cabinetPages";
import { composePageSvg } from "../render/page";
import { exampleCabinet } from "./cabinet.example";
import { readPictures } from "./cabinet";
import { around, readLines } from "./cabinetLines";
import { chooseLock, lockProblem, missingLocks, withLocks } from "./cabinetLocks";
import { inCabinet, type InCabinet } from "./cabinetPanel";
import { cabinetSheet } from "./cabinetSheet";
import { newModel } from "./factory";
import { boxesOverlap, type Box } from "./geometry";
import type { CabinetPictures, CabinetView, LayoutCabinet, LayoutModel } from "./types";
import { unreadable, validate } from "./validate";

const circle = (x: number, y: number, r: number) => `M${x + r} ${y}A${r} ${r} 0 0 1 ${x} ${y + r}A${r} ${r} 0 0 1 ${x - r} ${y}A${r} ${r} 0 0 1 ${x} ${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
/** 27 mm wide, with a hole for the key. */
const round = (x: number, y: number, r = 13.5) => circle(x, y, r) + circle(x, y, 8.8) + `M${x - 2} ${y}L${x + 2} ${y}`;

const DOOR = rect(0, 0, 600, 901), SIDE = rect(0, 20, 15, 861) + "M22 0L22 901" + rect(22, 0, 228, 901), HEADS = rect(-7, 77, 7, 28) + rect(-7, 796, 7, 28);
const TWO_LOCKS = round(50, 91) + round(50, 810);
/** Small lines at the height of a lock, and below and above it: they belong to something else. */
const MARKS = "M300 91L310 91M48 700L52 700", SIDE_MARKS = "M100 91L110 91M-5 700L-1 700";
const PICTURES: CabinetPictures = { front: DOOR + TWO_LOCKS + MARKS, inner: rect(25, 50, 550, 800), door2: DOOR + round(68, 150), right: SIDE + HEADS + SIDE_MARKS };
const flat = { x_mm: 0, y_mm: 0, width_mm: 600, height_mm: 901 }, side = { x_mm: -7, y_mm: 0, width_mm: 257, height_mm: 901 };

/** The invented cabinet, 600 × 901 × 250, with these pictures and this choice. */
function cabinet(choice: Partial<LayoutCabinet>, pictures: CabinetPictures = PICTURES): { model: InCabinet; pictures: CabinetPictures } {
  const drawing = exampleCabinet(), box = (v: CabinetView) => (v === "left" || v === "right" ? side : flat);
  drawing.geometry.views = Object.fromEntries((Object.keys(pictures) as CabinetView[]).map((v) => [v, { ...box(v) }]));
  const model = { ...newModel("T", "tall_floor", drawing), cabinet: { drawing, ...choice } };
  if (!inCabinet(model)) throw new Error();
  return { model, pictures };
}
const locked = (choice: Partial<LayoutCabinet>, pictures?: CabinetPictures) => { const c = cabinet(choice, pictures); return withLocks(c.model, c.pictures); };
/** What is new in a view: one box around it. */
const added = (view: CabinetView, choice: Partial<LayoutCabinet>, pictures = PICTURES): Box | null => {
  const old = readLines(pictures[view] ?? "").map((l) => l.d), fresh = readLines(locked(choice, pictures).pictures[view] ?? "").filter((l) => !old.includes(l.d));
  return fresh.length ? around(fresh.map((l) => l.box)) : null;
};
const gone = (view: CabinetView, choice: Partial<LayoutCabinet>, pictures = PICTURES) => {
  const now = locked(choice, pictures).pictures[view] ?? "";
  return readLines(pictures[view] ?? "").map((l) => l.d).filter((d) => !now.includes(d)).join("");
};
const HANDLE = { lock: "handle" } as const, KEY = { master_key: true } as const, BOTH = { ...HANDLE, ...KEY };
const box = (x: number, y: number, w: number, h: number) => ({ x: expect.closeTo(x, 1), y: expect.closeTo(y, 1), w: expect.closeTo(w, 1), h: expect.closeTo(h, 1) });

describe("without a choice", () => {
  it("nothing is touched, also not copied", () => {
    const c = cabinet({}), out = withLocks(c.model, c.pictures);
    expect(out.model).toBe(c.model);
    expect(out.pictures).toBe(c.pictures);
  });
});

describe("a handle in place of the round locks", () => {
  it("both round locks are gone, from the front and from the side, and nothing else", () => {
    expect(gone("front", HANDLE)).toBe(TWO_LOCKS);
    expect(gone("right", HANDLE)).toBe(HEADS);
    for (const view of ["inner", "door2"] as const) expect(locked(HANDLE).pictures[view]).toBe(PICTURES[view]); // the second door keeps its own
  });

  it("one handle at half height of the door, as far from its edge as the locks were, 42 mm in front of it", () => {
    expect(added("front", HANDLE)).toEqual(box(50 - 27.5, 450.5 - 27.5, 55, 27.5 + 104));
    expect(added("right", HANDLE)).toEqual(box(-42, 450.5 - 27.5, 42, 27.5 + 104.5));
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
    expect(added("front", HANDLE, { ...PICTURES, front: DOOR + round(550, 91) + round(550, 810) })!.x + 27.5).toBeCloseTo(550);
  });

  it("one lock or three: one handle in their middle", () => {
    const at = (...ys: number[]) => added("front", HANDLE, { ...PICTURES, front: DOOR + ys.map((y) => round(50, y)).join("") })!.y + 27.5;
    expect([at(300), at(91, 400, 810)]).toEqual([expect.closeTo(300, 1), expect.closeTo(450.5, 1)]);
    const one = added("front", HANDLE, { ...PICTURES, front: `${DOOR}${round(50, 300)}M51 300L57 300` })!; // a line of the lock is not in its way
    expect(one.x + 27.5).toBeCloseTo(50);
  });

  it("what is no round lock stays, and it says why", () => {
    const why = "The front of this cabinet has no round locks, so there is nothing to replace.";
    const cases: Record<string, string> = {
      "a single hole, and a smaller one somewhere else": circle(50, 91, 13.5) + circle(300, 810, 5), "too small": round(50, 91, 9.9), "too large": round(50, 91, 20.1), "far from the edge": round(101, 91),
      "above the door": round(50, -5), "below it": round(50, 905), "at both sides, so it is a cover": round(50, 91) + round(550, 91), "a plain door": "",
      "a square": rect(37, 78, 26, 26) + rect(42, 83, 16, 16),
      "an oval": "M63.5 91A15 15 0 0 1 50 99A15 15 0 0 1 36.5 91A15 15 0 0 1 50 83A15 15 0 0 1 63.5 91Z" + circle(50, 91, 5),
    };
    for (const [what, lines] of Object.entries(cases)) {
      const pictures = { ...PICTURES, front: DOOR + lines }, c = cabinet(HANDLE, pictures);
      expect(lockProblem("lock", c.model.cabinet.drawing, pictures), what).toBe(why);
      expect(withLocks(c.model, pictures).pictures, what).toEqual(pictures);
    }
    expect(lockProblem("lock", cabinet({}).model.cabinet.drawing, PICTURES)).toBeNull();
    expect(lockProblem("lock", cabinet({}).model.cabinet.drawing, { ...PICTURES, front: `M0 0H600V901H0Z${TWO_LOCKS}` })).toBe(why); // lines that this app can't read
  });
});

describe("a master key lock", () => {
  it("at half height, on the side of the locks: on the door in front, only the tab when it is open", () => {
    expect(added("front", KEY)).toEqual(box(-30.5, 450.5 - 26, 68.5, 52));
    for (const view of ["inner", "door2"] as const) expect(added(view, KEY)).toEqual(box(-30.5, 450.5 - 26, 30.5, 52));
    expect(added("right", KEY)).toEqual(box(-7, 450.5 - 26, 7 + 22 + 1 + 31, 52)); // on the door, and on the cabinet behind it
    for (const view of ["front", "inner", "door2", "right"] as const) expect(gone(view, KEY)).toBe(""); // the round locks stay
  });

  it("together with a handle it is above it", () => {
    const handle = added("front", HANDLE)!, all = added("front", BOTH)!;
    expect(all.y).toBeCloseTo(450.5 - 110 - 26);
    expect(boxesOverlap(handle, { ...all, h: 52 })).toBe(false);
    expect(added("right", BOTH)!.y).toBeCloseTo(all.y);
    const near = { ...PICTURES, front: DOOR + round(50, 300) + round(50, 601) }; // round locks that are gone are not in its way
    expect(added("front", BOTH, near)!.y).toBeCloseTo(450.5 - 110 - 26);
  });

  it("round locks at the right: there it is, and its round parts stay round", () => {
    const right = { ...PICTURES, front: DOOR + round(550, 91) + round(550, 810) };
    expect(added("front", KEY, right)).toEqual(box(600 - 38, 450.5 - 26, 68.5, 52));
    expect(added("inner", KEY, right)).toEqual(box(600, 450.5 - 26, 30.5, 52));
    const circles = readLines(locked(KEY, right).pictures.front!).filter((l) => l.d.split("A").length === 5 && l.box.y > 400 && l.box.y < 500);
    expect(circles.map((l) => l.box.w)).toEqual([13, 22, 22]);
    for (const { box: b, points } of circles) for (const p of points) expect(Math.hypot(p.x - b.x - b.w / 2, p.y - b.y - b.h / 2)).toBeCloseTo(b.w / 2, 1);
  });

  it("a cabinet with a handle of its own: on that side, above it", () => {
    const feet = [0, 520].map((x) => rect(x, 860, 80, 40) + rect(x + 10, 870, 10, 10) + rect(x + 30, 870, 10, 10)).join("") + rect(5, 5, 10, 10);
    const own = (x: number) => ({ ...PICTURES, front: DOOR + rect(x, 380, 34, 200) + rect(x + 5, 390, 20, 20) + feet });
    expect(added("front", KEY, own(6))).toEqual(box(-30.5, 380 - 56.5 - 52, 68.5, 52));
    expect(added("front", KEY, own(560))).toEqual(box(600 - 38, 380 - 56.5 - 52, 68.5, 52));
    expect(added("inner", KEY, own(560))).toEqual(box(600, 380 - 56.5 - 52, 30.5, 52));
  });

  it("a door without any lock: at the left; in the way of a round lock: above it", () => {
    expect(added("front", KEY, { ...PICTURES, front: DOOR })).toEqual(box(-30.5, 450.5 - 26, 68.5, 52));
    expect(added("front", KEY, { ...PICTURES, front: DOOR + round(50, 450) })!.y).toBeCloseTo(450 - 13.5 - 56.5 - 52);
    expect(added("front", KEY, { ...PICTURES, front: DOOR + round(50, 60) })!.y).toBe(10); // it never sticks out at the top
  });

  it("two front doors: no place for it, and it says why", () => {
    const doors = { ...PICTURES, front: `${DOOR}M298 10L298 890M302 10L302 890` }, c = cabinet(KEY, doors);
    expect(lockProblem("master_key", c.model.cabinet.drawing, doors)).toBe("This cabinet has two front doors. They open in the middle, so there is no place for it at the side.");
    expect(withLocks(c.model, doors).pictures).toEqual(doors);
    expect(lockProblem("master_key", c.model.cabinet.drawing, PICTURES)).toBeNull();
    expect(lockProblem("master_key", c.model.cabinet.drawing, { ...PICTURES, front: `${DOOR}M300 400L300 500` })).toBeNull(); // a short line is no second door
  });
});

describe("the side views", () => {
  it("from the left the front is at the right: everything as in a mirror", () => {
    const mirror = { x_mm: 0, y_mm: 0, width_mm: 257, height_mm: 901 }, left = rect(235, 20, 15, 861) + "M228 0L228 901" + rect(0, 0, 228, 901), heads = rect(250, 77, 7, 28) + rect(250, 796, 7, 28);
    const { right: _, ...rest } = PICTURES, pictures = { ...rest, left: left + heads }, c = cabinet(BOTH, pictures);
    c.model.cabinet.drawing.geometry.views.left = mirror;
    const out = withLocks(c.model, pictures), fresh = around(readLines(out.pictures.left!.replace(left, "")).map((l) => l.box));
    expect(out.pictures.left).not.toContain(heads);
    expect(fresh).toEqual(box(250 - 22 - 1 - 31, 450.5 - 110 - 26, 42 + 22 + 1 + 31, 110 + 26 + 104.5));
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
    expect(added("right", KEY, far)).toEqual(box(-37, 450.5 - 26, 7 + 23 + 1 + 31, 52)); // the door is 23 thick: up to its back
    expect(added("right", KEY, plain)).toEqual(box(-7, 450.5 - 26, 7 + 22 + 1 + 31, 52));
  });
});

describe("a view that the maker didn't draw", () => {
  it("has its outline, with the lock on it", () => {
    const { front, right } = PICTURES, c = cabinet(KEY, { front, right }), out = withLocks(c.model, { front, right });
    expect(out.pictures.inner!.startsWith("M0 0L600 0L600 901L0 901Z")).toBe(true);
    expect(out.pictures.door2).toBeUndefined(); // no second door
    expect(out.model.cabinet.drawing.geometry.views.inner).toEqual({ x_mm: -30.5, y_mm: 0, width_mm: 630.5, height_mm: 901 });
    const only = cabinet(BOTH, { front }), sheet = withLocks(only.model, { front });
    expect(sheet.pictures.right!.startsWith("M0 0L250 0L250 901L0 901Z")).toBe(true); // the sheet shows this side
    expect(sheet.pictures.left).toBeUndefined();
  });
});

describe("on the sheet", () => {
  it("there is room for them: the views know how far they reach, and the height stands left of the tab", () => {
    const { views } = locked(BOTH).model.cabinet.drawing.geometry, c = cabinet(BOTH);
    expect([views.front!.x_mm, views.inner!.x_mm, views.door2!.x_mm, views.right!.x_mm]).toEqual([-30.5, -30.5, -30.5, -42]);
    expect(views.front!.width_mm).toBe(630.5);
    expect(c.model.cabinet.drawing.geometry.views.front).toEqual(flat); // the project itself isn't touched
    const area = { x: 15, y: 15, w: 390, h: 243 }, tall = (m: InCabinet) => { const s = cabinetSheet(m.cabinet.drawing, m.plate, area, 1); return (s.views[0].x - s.texts.find((t) => t.text === "901")!.x) * s.n; };
    expect(tall(locked(BOTH).model) - tall(c.model)).toBeCloseTo(30.5, 1);
  });

  it("the page with the cabinet has them, the page with the panel and \"Panel only\" are as without", () => {
    const pages = (choice: Partial<LayoutCabinet>) => { const { model, pictures } = cabinet(choice); return { ...composeCabinetPages(model, {}, pictures, "A3"), only: composePageSvg(model, {}, "A3").svg }; };
    const plain = pages({}), both = pages(BOTH), { model, pictures } = cabinet(BOTH);
    expect(cabinetSvgs(model, {}, pictures)[0]).toContain("A27.5 27.5"); // the drawing without a frame, too
    expect(both.svgs[0]).not.toBe(plain.svgs[0]);
    expect([both.svgs[1], both.only]).toEqual([plain.svgs[1], plain.only]);
    expect(both.svgs[0]).not.toMatch(/NaN|Infinity|undefined/);
  });

  it("the lines are written like all others: short numbers, bends of a quarter at most", () => {
    const { pictures } = locked(BOTH);
    expect(readPictures(pictures)).toEqual(pictures);
    for (const d of Object.values(pictures)) {
      expect(d).not.toMatch(/-0(?![.\d])|\d\.\d{3}|e/);
      for (const line of readLines(d)) expect(line.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
  });
});

describe("what this project wants and its cabinet can't have", () => {
  const doors = { ...PICTURES, front: `${DOOR}M300 10L300 890` };

  it("is said in words, only for what was chosen", () => {
    const texts = (choice: Partial<LayoutCabinet>, pictures: CabinetPictures) => missingLocks(cabinet(choice, pictures).model.cabinet, pictures);
    expect(texts(BOTH, doors)).toEqual([
      "The handle is not drawn. The front of this cabinet has no round locks, so there is nothing to replace.",
      "The master key lock is not drawn. This cabinet has two front doors. They open in the middle, so there is no place for it at the side.",
    ]);
    expect([texts({}, doors), texts(KEY, doors).length, texts(BOTH, PICTURES)]).toEqual([[], 1, []]);
  });

  it("a value that this app doesn't know: the layout opens, it is a mistake in the list, and the maker's locks are drawn", () => {
    const { model } = cabinet({}), as = (more: object) => ({ ...model, cabinet: { ...model.cabinet, ...more } }) as LayoutModel;
    const found = (more: object) => validate(as(more), {}).filter((i) => i.code === "BAD_LOCK").map((i) => `${i.level}: ${i.message}`);
    const mistake = "error: This app doesn't know the lock of the cabinet, so it isn't drawn. Choose it again";
    expect([{ lock: "padlock" }, { lock: 1 }, { lock: null }, { master_key: "left" }].map(found)).toEqual([[mistake], [mistake], [mistake], [mistake]]);
    expect([{}, { lock: "handle" }, { master_key: true }, { master_key: false }].map(found)).toEqual([[], [], [], []]);
    expect(unreadable(as({ lock: "padlock" }))).toBeNull();
    expect(withLocks(as({ lock: "padlock" }) as InCabinet, PICTURES).pictures).toEqual(PICTURES);
  });
});

describe("the choice", () => {
  it("on and off; off leaves nothing behind", () => {
    const c = Object.freeze(cabinet({}).model.cabinet), on = chooseLock(Object.freeze(chooseLock(c, "lock", true)), "master_key", true);
    expect(on).toEqual({ drawing: c.drawing, lock: "handle", master_key: true });
    expect(chooseLock(on, "lock", false)).toEqual({ drawing: c.drawing, master_key: true });
    expect(Object.keys(chooseLock(chooseLock(on, "lock", false), "master_key", false))).toEqual(["drawing"]);
    expect(on.drawing).toBe(c.drawing);
  });
});
