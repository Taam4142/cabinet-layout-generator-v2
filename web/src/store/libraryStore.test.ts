import { beforeEach, describe, expect, it, vi } from "vitest";

/** Two tables as far as the shared library uses them. */
const db = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const state = { projects: [] as Row[], library_items: [] as Row[], admin: true, failAt: 0 };
  let asked = 0;
  /** Postgres' `jsonb @> jsonb`. */
  const has = (a: unknown, b: unknown): boolean => {
    if (Array.isArray(b)) return Array.isArray(a) && b.every((y) => a.some((x) => has(x, y)));
    if (typeof b === "object" && b !== null) return typeof a === "object" && a !== null && Object.entries(b).every(([k, v]) => has((a as Row)[k], v));
    return a === b;
  };
  const from = (table: "projects" | "library_items") => {
    const query = () => {
      const tests: ((r: Row) => boolean)[] = [];
      let remove = false;
      const q = {
        select: () => q,
        delete: () => { remove = true; return q; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
        contains: (k: string, v: unknown) => { tests.push((r) => has(r[k], v)); return q; },
        then: (done: (a: unknown) => unknown) => {
          if (++asked === state.failAt) return done({ data: null, error: { message: "no answer" } });
          // the access rules hide the rows from somebody who may not delete them: no error, nothing deleted
          const hit = state[table].filter((r) => tests.every((t) => t(r)) && (!remove || state.admin));
          if (remove) state[table] = state[table].filter((r) => !hit.includes(r));
          return done({ data: hit, error: null });
        },
      };
      return q;
    };
    return { select: () => query().select(), delete: () => query().delete() };
  };
  return { state, client: { from }, restart: () => { asked = 0; } };
});
vi.mock("../lib/supabaseClient", () => ({ supabase: db.client, cloudEnabled: true }));

import { addElement, addSet } from "../model/edit";
import { newModel } from "../model/factory";
import type { LayoutModel } from "../model/types";
import { deleteLibraryItem, layoutsUsing } from "./libraryStore";

const saved = (name: string, layout: LayoutModel) => ({ id: `id-${name}`, name, layout });
const loose = (...keys: string[]) => keys.reduce((m, k) => addElement(m, k, {}).model, newModel("T"));
const set = (key: string, caps: { cap_start_key?: string; cap_end_key?: string } = {}) => addSet(newModel("T"), key, 3, caps).model;

beforeEach(() => {
  db.restart();
  Object.assign(db.state, {
    admin: true, failAt: 0,
    library_items: [{ lib_key: "relay" }, { lib_key: "relay_2" }],
    projects: [
      saved("Two relays", loose("relay", "psu", "relay")), saved("Set", set("relay")), saved("Start cap", set("term", { cap_start_key: "relay" })),
      saved("End cap", set("term", { cap_end_key: "relay" })), saved("Everywhere", set("relay", { cap_start_key: "relay", cap_end_key: "relay" })),
      saved("Other relay", loose("relay_2")), saved("Empty", newModel("T")),
    ],
  });
});

describe("who still uses a shared part", () => {
  it("every saved layout with it, loose, in a set or as a cap, once and by name", async () => {
    expect((await layoutsUsing("relay"))!.map((p) => p.name)).toEqual(["End cap", "Everywhere", "Set", "Start cap", "Two relays"]);
    expect(await layoutsUsing("nobody")).toEqual([]);
  });

  it("one question without an answer: unknown, not 'nobody'", async () => {
    db.state.failAt = 3;
    expect(await layoutsUsing("nobody")).toBeNull();
  });
});

describe("deleting a shared part", () => {
  it("counts only when the server really deleted it", async () => {
    expect(await deleteLibraryItem("relay")).toBe(true);
    expect(db.state.library_items).toEqual([{ lib_key: "relay_2" }]);
    db.state.admin = false;
    expect(await deleteLibraryItem("relay_2")).toBe(false); // refused without an error
    expect(db.state.library_items).toHaveLength(1);
  });
});
