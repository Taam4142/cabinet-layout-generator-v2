import { beforeEach, describe, expect, it, vi } from "vitest";

/** The projects table with one saved layout, as far as saveProject uses it. */
const cloud = vi.hoisted(() => {
  type Row = { id: string; updated_at: string; name: string };
  const state = { rows: [] as Row[], failRead: false };
  const from = (table: string) => {
    const eq: Record<string, string> = {};
    let op = "select";
    let body: Partial<Row> = {};
    const answer = async () => {
      if (table !== "projects") return { data: null, error: null }; // history, activity: best effort
      if (op === "insert") {
        const row = { ...(body as Row), id: `new-${state.rows.length}` };
        state.rows.push(row);
        return { data: row, error: null };
      }
      if (op === "select" && state.failRead) return { data: null, error: { message: "Failed to fetch" } };
      const hit = state.rows.find((r) => Object.entries(eq).every(([k, v]) => r[k as keyof Row] === v)) ?? null;
      if (op === "update" && hit) Object.assign(hit, body);
      return { data: hit && { ...hit, updater: { display_name: "Ben" } }, error: null };
    };
    const q = {
      select: () => q,
      eq: (k: string, v: string) => { eq[k] = v; return q; },
      update: (v: Partial<Row>) => { op = "update"; body = v; return q; },
      insert: (v: Partial<Row>) => { op = "insert"; body = v; return q; },
      single: answer, maybeSingle: answer,
      then: (...a: Parameters<Promise<unknown>["then"]>) => answer().then(...a),
    };
    return q;
  };
  return { state, client: { from, auth: { getSession: async () => ({ data: { session: null } }) } } };
});
vi.mock("../lib/supabaseClient", () => ({ supabase: cloud.client, cloudEnabled: true }));

import { newModel } from "../model/factory";
import { getProjectVersion, saveProject, type RowVersion } from "./projectStore";

const ID = "00000000-0000-4000-8000-000000000001";
const T1 = "2026-12-25T06:00:00.000Z";
const T2 = "2026-12-25T07:00:00.000Z";
const save = (name: string, id: string | null, base: RowVersion | null) => saveProject(newModel(name), {}, new Set(), "anna", id, base);
const at = (updatedAt: string): RowVersion => ({ updatedAt, updatedByName: "Ben" });

describe("saveProject never overwrites a version it doesn't know", () => {
  beforeEach(() => {
    cloud.state.rows = [{ id: ID, updated_at: T1, name: "saved" }];
    cloud.state.failRead = false;
  });

  it("stores when the server still has the version we opened", async () => {
    expect(await save("mine", ID, at(T1))).toHaveProperty("id", ID);
    expect(cloud.state.rows.map((r) => r.name)).toEqual(["mine"]);
  });

  it("somebody saved in between: a conflict, nothing stored; with that version as base it overwrites", async () => {
    cloud.state.rows[0].updated_at = T2;
    const r = await save("mine", ID, at(T1));
    expect(r).toEqual({ conflict: at(T2) });
    expect(cloud.state.rows.map((x) => x.name)).toEqual(["saved"]);
    expect(await save("mine", ID, at(T2))).toHaveProperty("id", ID);
  });

  it("an unknown base (an old draft) is a conflict too", async () => {
    expect(await save("mine", ID, null)).toEqual({ conflict: at(T1) });
    expect(cloud.state.rows.map((r) => r.name)).toEqual(["saved"]);
  });

  it("when the server doesn't answer it is an error, not a second copy", async () => {
    cloud.state.rows[0].updated_at = T2;
    cloud.state.failRead = true;
    expect(await save("mine", ID, at(T1))).toEqual({ error: "Failed to fetch" });
    expect(cloud.state.rows).toHaveLength(1);
    expect(await getProjectVersion(ID)).toBeNull(); // unknown: the next save asks
  });

  it("a layout that somebody deleted is stored again as a new one", async () => {
    cloud.state.rows = [];
    expect(await save("mine", ID, at(T1))).toHaveProperty("id", "new-0");
  });
});
