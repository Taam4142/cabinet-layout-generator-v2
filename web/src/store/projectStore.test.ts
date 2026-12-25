import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./testDb";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);

import { newModel } from "../model/factory";
import {
  getProjectVersion, getShareToken, listFolders, listProjectEvents, listProjects, listRevisions, loadSharedProject,
  saveProject, shareProject, unshareProject, type RowVersion,
} from "./projectStore";

const ID = "00000000-0000-4000-8000-000000000001";
const T1 = "2026-12-25T06:00:00.000Z";
const T2 = "2026-12-25T07:00:00.000Z";
const updater = { display_name: "Ben" };
const save = (name: string, id: string | null, base: RowVersion | null) => saveProject(newModel(name), {}, new Set(), "anna", id, base);
const at = (updatedAt: string): RowVersion => ({ updatedAt, updatedByName: "Ben" });
const names = () => db.tables.projects.map((r) => r.name);
const events = () => (db.tables.project_events ?? []).map((e) => `${e.action} ${e.project_name}`);

beforeEach(() => db.reset({ projects: [{ id: ID, updated_at: T1, name: "saved", updater, share_token: null }] }));

describe("saveProject never overwrites a version it doesn't know", () => {
  it("stores when the server still has the version we opened", async () => {
    expect(await save("mine", ID, at(T1))).toHaveProperty("id", ID);
    expect(names()).toEqual(["mine"]);
  });

  it("somebody saved in between: a conflict, nothing stored; with that version as base it overwrites", async () => {
    db.tables.projects[0].updated_at = T2;
    const r = await save("mine", ID, at(T1));
    expect(r).toEqual({ conflict: at(T2) });
    expect(names()).toEqual(["saved"]);
    expect(await save("mine", ID, at(T2))).toHaveProperty("id", ID);
  });

  it("an unknown base (an old draft) is a conflict too", async () => {
    expect(await save("mine", ID, null)).toEqual({ conflict: at(T1) });
    expect(names()).toEqual(["saved"]);
  });

  it("when the server doesn't answer it is an error, not a second copy", async () => {
    db.tables.projects[0].updated_at = T2;
    db.down = (table, op) => table === "projects" && op === "select";
    expect(await save("mine", ID, at(T1))).toEqual({ error: "Failed to fetch" });
    expect(db.tables.projects).toHaveLength(1);
    expect(await getProjectVersion(ID)).toBeNull(); // unknown: the next save asks
  });

  it("a layout that somebody deleted is stored again as a new one", async () => {
    db.tables.projects = [];
    expect(await save("mine", ID, at(T1))).toHaveProperty("id", "new-0");
  });
});

describe("no answer is not 'there is none'", () => {
  const reads = {
    layouts: () => listProjects(), folders: () => listFolders(), history: () => listRevisions(ID), activity: () => listProjectEvents(ID),
  };
  it.each(Object.entries(reads))("%s: an empty list only when the server says so", async (_name, read) => {
    db.tables.projects = [];
    expect(await read()).toEqual([]);
    db.down = () => true;
    expect(await read()).toBeNull();
  });

  it("a share link, and the page behind it", async () => {
    db.rpc.shared_project = ({ token }) => (token === "good" ? [{ name: "RTU", layout: newModel("RTU"), library: {}, catalog: {}, updated_at: T1 }] : []);
    expect(await getShareToken(ID)).toEqual({ value: null });
    expect(await loadSharedProject("revoked")).toEqual({ value: null });
    expect(await loadSharedProject("good")).toMatchObject({ value: { name: "RTU" } });
    db.down = () => true;
    expect(await getShareToken(ID)).toBeNull();
    expect(await loadSharedProject("good")).toBeNull();
  });
});

describe("a share link that somebody uses stays alive", () => {
  it("sharing twice gives the same link", async () => {
    expect(await shareProject(ID, "first")).toEqual({ value: "first" });
    expect(await shareProject(ID, "second")).toEqual({ value: "first" });
    expect(db.tables.projects[0].share_token).toBe("first");
    expect(events()).toEqual(["shared saved"]);
  });

  it("only revoking ends it; after that a new one is possible", async () => {
    await shareProject(ID, "first");
    expect(await unshareProject(ID)).toBe(true);
    expect(await shareProject(ID, "second")).toEqual({ value: "second" });
    expect(events()).toEqual(["shared saved", "unshared saved", "shared saved"]);
  });

  it("nothing is claimed when the server doesn't answer, or the layout is gone", async () => {
    db.down = () => true;
    expect(await shareProject(ID, "first")).toBeNull();
    expect(await unshareProject(ID)).toBe(false);
    db.down = () => false;
    db.tables.projects = [];
    expect(await shareProject(ID, "first")).toBeNull();
    expect(await unshareProject(ID)).toBe(false);
    expect(events()).toEqual([]);
  });
});
