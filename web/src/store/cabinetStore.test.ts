import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, supabaseClientMock } from "./testDb";
vi.mock("../lib/supabaseClient", () => supabaseClientMock); // not a new import: every computer below has the same database

import { buildDemo } from "../demo";
import { exampleCabinet, examplePictures } from "../model/cabinet.example";
import { SEED_LIBRARY } from "../model/library";
import type { CabinetPictures, LayoutModel } from "../model/types";
import type { OpenRow } from "./projectStore";

const cabinet = exampleCabinet(), pictures = examplePictures();
const plain = buildDemo();
const layout: LayoutModel = { ...plain, cabinet: { drawing: cabinet } };
const NEW = null as OpenRow["base"];

/** Another computer: nothing is remembered from before. */
const start = async () => {
  vi.resetModules();
  return { ...(await import("./cabinetStore")), ...(await import("./localFile")), ...(await import("./projectStore")) };
};
beforeEach(() => db.reset({ projects: [], cabinets: [] }));

describe("the pictures of a cabinet", () => {
  it("come from the list once; they never change", async () => {
    db.tables.cabinets = [{ id: cabinet.id, pictures }];
    const app = await start();
    expect(await app.picturesOf(cabinet.id)).toEqual(pictures);
    expect(await app.picturesOf(cabinet.id)).toEqual(pictures);
    expect(db.log).toEqual(["select cabinets"]);
  });

  it("no answer, and no such cabinet: null, and the next time it asks again", async () => {
    const app = await start();
    db.down = () => true;
    expect(await app.picturesOf(cabinet.id)).toBeNull();
    db.down = () => false;
    expect(await app.picturesOf(cabinet.id)).toBeNull();
    db.tables.cabinets = [{ id: cabinet.id, pictures }];
    expect(await app.picturesOf(cabinet.id)).toEqual(pictures);
  });
});

describe("a layout file with a cabinet", () => {
  it("brings the pictures along, and another team can save and open it", async () => {
    const theirs = await start();
    const file = theirs.parseLayoutFile(theirs.layoutEnvelopeJson(layout, SEED_LIBRARY, pictures))!;
    expect(file).toEqual({ model: layout, library: {}, pictures });

    theirs.rememberPictures(cabinet.id, file.pictures!);
    const saved = await theirs.saveProject(file.model, {}, new Set(), "ben", null, NEW) as { id: string };
    expect(saved).not.toHaveProperty("warning");
    // not a cabinet of their list: only for this layout
    expect(db.tables.cabinets).toEqual([{ ...cabinet, pictures, hidden_at: expect.any(String), created_by: "ben" }]);

    const colleague = await start();
    db.tables.projects[0].id = saved.id;
    expect((await colleague.loadProject(saved.id))?.value?.model.cabinet?.drawing).toEqual(cabinet);
    expect(await colleague.picturesOf(cabinet.id)).toEqual(pictures);
  });

  it("without a cabinet the file is the same as before", async () => {
    const { layoutEnvelopeJson, parseLayoutFile } = await start();
    const text = layoutEnvelopeJson(plain, SEED_LIBRARY);
    expect(text).toBe(JSON.stringify({ schema: "clg.layout.v1", model: plain, library: {} }, null, 2));
    expect(parseLayoutFile(text)).toEqual({ model: plain, library: {}, pictures: null });
    expect(parseLayoutFile(JSON.stringify(plain))?.model).toEqual(plain);
    expect(parseLayoutFile("not a file")).toBeNull();
  });
});

describe("saving a layout with a cabinet", () => {
  /** Gives the "save" of somebody who opened a file with these pictures (null: without). */
  const opened = async (from: CabinetPictures | null) => {
    const app = await start();
    if (from) app.rememberPictures(cabinet.id, from);
    return () => app.saveProject(layout, {}, new Set(), "anna", null, NEW);
  };

  it("one that is in the list is not stored again", async () => {
    db.tables.cabinets = [{ id: cabinet.id, pictures }];
    const save = await opened({ front: "M9 9" });
    await save();
    await save();
    expect(db.tables.cabinets).toEqual([{ id: cabinet.id, pictures }]);
    expect(db.log.filter((l) => l.endsWith("cabinets"))).toEqual(["select cabinets"]);
  });

  it("the work is saved although the pictures can't be: it says so, and tries again with the next save", async () => {
    const save = await opened(pictures);
    db.down = (table) => table === "cabinets";
    expect(await save()).toMatchObject({ id: expect.any(String), warning: expect.stringMatching(/^Saved, but without the pictures.*layout file/) });
    expect(db.tables.projects).toHaveLength(1);
    db.down = () => false;
    expect(await save()).not.toHaveProperty("warning");
    expect(db.tables.cabinets).toHaveLength(1);
  });

  it("the pictures are gone, after a reload of the page: it says so, and what to do", async () => {
    const save = await opened(null);
    expect(await save()).toMatchObject({ id: expect.any(String), warning: expect.stringContaining("open the file again, then save") });
    expect(db.tables.cabinets).toEqual([]);
  });

  it("without a cabinet the save asks nothing new", async () => {
    const app = await start();
    await app.saveProject(plain, {}, new Set(), "anna", null, NEW);
    expect(db.log).toEqual(["insert projects", "insert project_revisions", "insert project_events"]);
  });
});
