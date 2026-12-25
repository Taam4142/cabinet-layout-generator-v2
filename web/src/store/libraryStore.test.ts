import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./testDb";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);

import { addElement, addSet } from "../model/edit";
import { newModel } from "../model/factory";
import type { LayoutModel } from "../model/types";
import { deleteLibraryItem, layoutsUsing, updateLibraryItem } from "./libraryStore";

const saved = (name: string, layout: LayoutModel) => ({ id: `id-${name}`, name, layout });
const loose = (...keys: string[]) => keys.reduce((m, k) => addElement(m, k, {}).model, newModel("T"));
const set = (key: string, caps: { cap_start_key?: string; cap_end_key?: string } = {}) => addSet(newModel("T"), key, 3, caps).model;

beforeEach(() => db.reset({
  library_items: [{ lib_key: "relay" }, { lib_key: "relay_2" }],
  projects: [
    saved("Two relays", loose("relay", "psu", "relay")), saved("Set", set("relay")), saved("Start cap", set("term", { cap_start_key: "relay" })),
    saved("End cap", set("term", { cap_end_key: "relay" })), saved("Everywhere", set("relay", { cap_start_key: "relay", cap_end_key: "relay" })),
    saved("Other relay", loose("relay_2")), saved("Empty", newModel("T")),
  ],
}));

describe("who still uses a shared part", () => {
  it("every saved layout with it, loose, in a set or as a cap, once and by name", async () => {
    expect((await layoutsUsing("relay"))!.map((p) => p.name)).toEqual(["End cap", "Everywhere", "Set", "Start cap", "Two relays"]);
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
