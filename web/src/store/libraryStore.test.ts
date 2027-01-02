import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./testDb";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);

import { exampleCabinet } from "../model/cabinet.example";
import { addDoorPart } from "../model/doorParts";
import { addElement, addSet } from "../model/edit";
import { newModel } from "../model/factory";
import type { LayoutModel } from "../model/types";
import type { DxfLibItem } from "../model/types";
import { addLibraryItem, deleteLibraryItem, layoutsUsing, listLibraryItems, updateLibraryItem } from "./libraryStore";

const saved = (name: string, layout: LayoutModel) => ({ id: `id-${name}`, name, layout });
const loose = (...keys: string[]) => keys.reduce((m, k) => addElement(m, k, {}).model, newModel("T"));
const set = (key: string, caps: { cap_start_key?: string; cap_end_key?: string } = {}) => addSet(newModel("T"), key, 3, caps).model;

const door = (lib_key: string) => addDoorPart({ drawing: exampleCabinet() }, {}, "front", { kind: "own", lib_key }, { mm: 8 });
beforeEach(() => db.reset({
  library_items: [{ lib_key: "relay" }, { lib_key: "relay_2" }],
  projects: [
    saved("Two relays", loose("relay", "psu", "relay")), saved("Set", set("relay")), saved("Start cap", set("term", { cap_start_key: "relay" })),
    saved("End cap", set("term", { cap_end_key: "relay" })), saved("Everywhere", set("relay", { cap_start_key: "relay", cap_end_key: "relay" })),
    saved("Other relay", loose("relay_2")), saved("Empty", newModel("T")), saved("On a door", { ...newModel("T"), cabinet: door("relay").cabinet }), saved("Only a cabinet", newModel("T", "tall_floor", exampleCabinet())),
  ],
}));

describe("who still uses a shared part", () => {
  it("every saved layout with it, loose, in a set, as a cap or on a door, once and by name", async () => {
    expect((await layoutsUsing("relay"))!.map((p) => p.name)).toEqual(["End cap", "Everywhere", "On a door", "Set", "Start cap", "Two relays"]);
    expect(await layoutsUsing("nobody")).toEqual([]);
  });

  it("one question without an answer: unknown, not 'nobody'", async () => {
    db.down = () => db.log.length === 3;
    expect(await layoutsUsing("nobody")).toBeNull();
  });
});

describe("changing and deleting a shared part count only when the server really did it", () => {
  it("done", async () => {
    expect(await updateLibraryItem("relay", { model: "RJ2S", rail_offset_mm: 45 })).toBe(true);
    expect(db.tables.library_items[0]).toEqual({ lib_key: "relay", model: "RJ2S", rail_offset_mm: 45 });
    expect(await deleteLibraryItem("relay")).toBe(true);
    expect(db.tables.library_items).toEqual([{ lib_key: "relay_2" }]);
  });

  it("not an admin: refused, and that is no error for the server", async () => {
    db.may = () => false;
    expect(await updateLibraryItem("relay", { model: "RJ2S" })).toBe(false);
    expect(await deleteLibraryItem("relay")).toBe(false);
    expect(db.tables.library_items).toEqual([{ lib_key: "relay" }, { lib_key: "relay_2" }]);
  });
});

describe("how deep a part is", () => {
  const row = { lib_key: "psu", name: "PSU", width_mm: 40, height_mm: 125, block_ref: "b1", svg_ref: null, rail_offset_mm: null, band: 1, manufacturer: null, model: null, description: null };
  const part: DxfLibItem = { lib_key: "new", source: "dxf", name: "New", width_mm: 10, height_mm: 20, block_ref: "b2", svg_ref: "" };

  it("comes along. Without the number, or without a place for it in the database, the part is there all the same", async () => {
    db.reset({ library_items: [{ ...row, depth_mm: 125 }, { ...row, lib_key: "a", depth_mm: null }, { ...row, lib_key: "b" }] });
    const all = (await listLibraryItems())!;
    expect([all.psu, all.a, all.b].map((i) => [i.name, i.depth_mm])).toEqual([["PSU", 125], ["PSU", undefined], ["PSU", undefined]]);
  });

  it("is only sent when somebody typed it: an older database has no place for it", async () => {
    db.reset({ library_items: [] });
    await addLibraryItem(part, "anna");
    await addLibraryItem({ ...part, lib_key: "deep", depth_mm: 44 }, "anna");
    expect(db.tables.library_items.map((r) => ["depth_mm" in r, r.depth_mm])).toEqual([[false, undefined], [true, 44]]);
    await updateLibraryItem("deep", { depth_mm: null });
    expect(db.tables.library_items[1].depth_mm).toBeNull();
  });

  it("whether it sits on a DIN rail: what nobody said is not there, also not in a database that has no place for it", async () => {
    db.reset({ library_items: [{ ...row, off_rail: true }, { ...row, lib_key: "a", off_rail: null }, { ...row, lib_key: "b", off_rail: false }, { ...row, lib_key: "c" }] });
    const all = (await listLibraryItems())!;
    expect([all.psu, all.a, all.b, all.c].map((i) => ("off_rail" in i ? i.off_rail : "-"))).toEqual([true, "-", false, "-"]);
    db.reset({ library_items: [] });
    await addLibraryItem(part, "anna");
    await addLibraryItem({ ...part, lib_key: "rcp", off_rail: true }, "anna");
    expect(db.tables.library_items.map((r) => ["off_rail" in r, r.off_rail])).toEqual([[false, undefined], [true, true]]);
  });
});
