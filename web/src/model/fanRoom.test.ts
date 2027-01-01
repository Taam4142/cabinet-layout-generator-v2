import { describe, expect, it } from "vitest";
import { exampleCabinet } from "./cabinet.example";
import { depthOf } from "./depth";
import { addDuct, updateDuct } from "./edit";
import { newModel } from "./factory";
import { ductsInTheWay, FAN_AIR_MM, makeRoomFor } from "./fanRoom";
import type { Cover, Duct, LayoutModel } from "./types";

/** 600 × 901 × 250, the plate 550 × 800 at 25, 50. Its front is 230 behind the door. Side ducts of 60, so the right one begins at 490. */
const INSIDE = { front: 0, door2: null, plate: 230 }, AREAS = { left: { x: 0, y: 0, w: 230, h: 901 }, right: { x: 20, y: 0, w: 230, h: 901 } };
const layout = (fans: Cover[], rows: number[] = []): LayoutModel => {
  const m = newModel("T", "tall_floor", exampleCabinet()), put = (now: LayoutModel, kind: "horizontal" | "vertical", d: Partial<Duct>) => { const { model, id } = addDuct(now, kind); return updateDuct(model, id, { label_h_mm: 60, ...d }); };
  let now: LayoutModel = { ...m, plate: { ...m.plate, width_mm: 550, height_mm: 800 }, ducts: [], cabinet: { drawing: exampleCabinet(), fans } };
  for (const x_mm of [0, 490]) now = put(now, "vertical", { x_mm, y_mm: 0, length_mm: 800, width_mm: 60, rot_deg: 90 });
  for (const y_mm of rows) now = put(now, "horizontal", { x_mm: 60, y_mm, length_mm: 430, width_mm: 40, rot_deg: 0 });
  return { ...now, ducts: now.ducts.map((d, i) => ({ ...d, id: `d${i}` })) };
};
const check = (m: LayoutModel) => depthOf(m, {}, INSIDE, AREAS);
const upright = (m: LayoutModel) => m.ducts.filter((d) => d.rot_deg === 90).map((d) => [d.x_mm, d.y_mm, d.length_mm]);
const flat = (m: LayoutModel) => m.ducts.filter((d) => d.rot_deg === 0).map((d) => [d.x_mm, d.y_mm, d.length_mm]);
const fan = (y_mm: number, more: Partial<Cover> = {}): Cover => ({ side: "right", inch: 6, y_mm, ...more });
const made = (m: LayoutModel, id = "fan1") => makeRoomFor(m, check(m), id);

describe("a duct makes room for a fan", () => {
  // 6 inch: 172 high, 51 into the cabinet. On the plate that is x 524 to 575, so the duct has to end at 519
  it("it is divided at the row duct under the fan, and that piece stands 5 mm beside it", () => {
    const m = layout([fan(200)], [0, 300, 500]); // the fan: 64 to 236 on the plate
    expect(ductsInTheWay(m, check(m), "fan1").map((d) => d.id)).toEqual(["d1"]);
    const now = made(m);
    expect(upright(now)).toEqual([[0, 0, 800], [459, 0, 300], [490, 300, 500]]);
    expect(flat(now)).toEqual([[60, 0, 399], [60, 300, 430], [60, 500, 430]]); // only the one that ended at the piece is shorter
    expect([ductsInTheWay(now, check(now), "fan1"), check(now).meetings.filter((x) => x.from?.id === "fan1")]).toEqual([[], []]);
    expect(FAN_AIR_MM).toBe(5);
    expect(now.ducts.find((d) => d.y_mm === 300 && d.rot_deg === 90)!.id).toBe("d1"); // what stays is still the same duct
    expect(new Set(now.ducts.map((d) => d.id)).size).toBe(now.ducts.length);
  });

  it("on the left side it is the same in a mirror", () => {
    const now = made(layout([fan(200, { side: "left" })], [0, 300]));
    expect([upright(now), flat(now)]).toEqual([[[31, 0, 300], [0, 300, 500], [490, 0, 800]], [[91, 0, 399], [60, 300, 430]]]);
  });

  it("in the middle there are three pieces; without row ducts it is cut once, beside the fan", () => {
    expect(upright(made(layout([fan(400)], [0, 200, 500, 700])))).toEqual([[0, 0, 800], [459, 240, 260], [490, 0, 240], [490, 500, 300]]);
    expect(upright(made(layout([fan(200)])))).toEqual([[0, 0, 800], [459, 0, 241], [490, 241, 559]]);
    expect(upright(made(layout([fan(700)])))).toEqual([[0, 0, 800], [459, 559, 241], [490, 0, 559]]);
  });

  it("a short rest goes with it, and a duct without a rest keeps its name", () => {
    const m = layout([fan(200)], [300]), short = { ...m, ducts: m.ducts.map((d) => (d.id === "d1" ? { ...d, length_mm: 400 } : d)) }, now = made(short);
    expect(upright(now)).toEqual([[0, 0, 800], [459, 0, 400]]);
    expect(now.ducts.map((d) => d.id)).toEqual(["d0", "d1", "d2"]);
    expect(flat(now)).toEqual([[60, 300, 399]]);
  });

  it("the depth that somebody typed counts, and without anything in the way nothing changes", () => {
    expect(upright(made(layout([fan(200, { inch: 4, depth_mm: 30 })], [300])))[1]).toEqual([480, 0, 300]);
    for (const m of [layout([fan(200, { depth_mm: 20 })], [300]), layout([fan(200)], [300])]) expect(makeRoomFor(m, check(m), "fan2")).toBe(m);
    const free = layout([fan(200, { depth_mm: 20 })]);
    expect(made(free)).toBe(free);
    expect(makeRoomFor({ ...free, cabinet: undefined }, check(free), "fan1").ducts).toBe(free.ducts);
  });
});
