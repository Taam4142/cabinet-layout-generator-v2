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

  it("two parts of the window ask at once: one request, and the answer counts for both", async () => {
    db.tables.cabinets = [{ id: cabinet.id, pictures }];
    const app = await start(), seen: unknown[] = [], stop = app.watchPictures(() => seen.push(app.knownPictures(cabinet.id)));
    expect(app.knownPictures(cabinet.id)).toBeUndefined(); // on their way
    expect(await Promise.all([app.picturesOf(cabinet.id), app.picturesOf(cabinet.id)])).toEqual([pictures, pictures]);
    expect(db.log).toEqual(["select cabinets"]);
    expect(seen).toEqual([pictures]);
    stop();
    app.rememberPictures("another one", pictures);
    expect(seen).toHaveLength(1);
  });

  it("whoever asks again, all others get the answer, too", async () => {
    const app = await start(), seen: unknown[] = [];
    app.watchPictures(() => seen.push(app.knownPictures(cabinet.id)));
    db.down = () => true;
    await app.picturesOf(cabinet.id);
    expect(app.knownPictures(cabinet.id)).toBeNull();
    db.down = () => false;
    db.tables.cabinets = [{ id: cabinet.id, pictures }];
    await app.picturesOf(cabinet.id);
    expect(seen).toEqual([null, pictures]);
    app.rememberPictures(cabinet.id, { front: "M0 0L1 1" }); // out of a file: the ones that are here stay
    expect(app.knownPictures(cabinet.id)).toEqual(pictures);
  });
});

describe("the list", () => {
  const row = (n: number, more: object = {}) => ({ ...cabinet, id: cabinet.id.replace(/1$/, String(n)), model: `EX-${n}`, created_at: `2026-12-0${n}`, hidden_at: null, pictures, ...more });
  const names = (list: { model: string }[] | null) => list?.map((c) => c.model);

  it("has the newest first, without the hidden ones and without damaged ones", async () => {
    db.tables.cabinets = [row(1), row(3), row(2, { hidden_at: "2026-12-05" }), row(4, { geometry: {} })];
    const { listCabinets } = await start();
    expect(names(await listCabinets())).toEqual(["EX-3", "EX-1"]);
    db.down = () => true;
    expect(await listCabinets()).toBeNull();
  });

  describe("a new one", () => {
    /** Another cabinet, sent by "anna"; `n` is its id. */
    const add = (app: Awaited<ReturnType<typeof start>>, n: number, model: string, replaces: number | null = null) => {
      const { id } = row(n), old = replaces === null ? null : { ...cabinet, id: row(replaces).id, model: `EX-${replaces}` };
      return app.addCabinet({ ...cabinet, id, model }, pictures, "anna", old);
    };

    it("is stored with its pictures, and they are here at once", async () => {
      const app = await start();
      expect(await add(app, 5, "EX-5")).toBeNull();
      expect(db.tables.cabinets).toEqual([{ ...cabinet, id: row(5).id, model: "EX-5", pictures, replaces: null, created_by: "anna" }]);
      db.log = [];
      expect(await app.picturesOf(row(5).id)).toEqual(pictures);
      expect(db.log).toEqual([]);
    });

    it("the answer got lost: it looks if the cabinet is there, or the second try finds it", async () => {
      const app = await start();
      db.lost = (_table, op) => op === "insert";
      expect(await add(app, 5, "EX-5")).toBeNull();
      let gone = false; // and from then on nothing comes back
      db.lost = (_table, op) => (gone ||= op === "insert");
      expect(await add(app, 6, "EX-6")).toMatch(/didn't answer/);
      db.lost = () => false;
      expect(await add(app, 6, "EX-6")).toBeNull();
      expect(db.tables.cabinets.map((c) => c.model)).toEqual(["EX-5", "EX-6"]);
    });

    it("with the name of another one: no, unless it takes its place", async () => {
      db.tables.cabinets = [row(1), row(2, { hidden_at: "2026-12-05" })];
      const app = await start();
      expect(await add(app, 5, "ex-1")).toBe('"ex-1" is in the list already.');
      expect(await add(app, 6, "EX-2")).toBeNull(); // the other EX-2 was deleted
      expect(await add(app, 5, "EX-1", 1)).toBeNull();
      expect(db.tables.cabinets.map((c) => c.replaces)).toEqual([undefined, undefined, null, row(1).id]); // the database hides the old one
    });

    it("in place of one that somebody else has changed meanwhile: no", async () => {
      db.tables.cabinets = [row(1, { hidden_at: "2026-12-05" })];
      const app = await start();
      expect(await add(app, 5, "EX-1", 1)).toMatch(/^Somebody else has changed or deleted "EX-1"/);
      expect(db.tables.cabinets).toHaveLength(1);
    });

    it("no answer: it says why, and nothing is stored", async () => {
      const app = await start();
      db.down = () => true;
      expect(await add(app, 5, "EX-5")).toMatch(/didn't answer/);
      db.down = (_table, op) => op === "insert";
      expect(await add(app, 5, "EX-5")).toMatch(/didn't answer/);
      expect(db.tables.cabinets).toEqual([]);
    });
  });

  it("deleting only hides, and only where it is allowed", async () => {
    db.tables.cabinets = [row(1), row(2)];
    const { hideCabinet, listCabinets, picturesOf } = await start();
    expect(await hideCabinet(row(1).id)).toBe(true);
    expect(names(await listCabinets())).toEqual(["EX-2"]);
    expect(await picturesOf(row(1).id)).toEqual(pictures); // for the layouts that use it
    db.may = () => false;
    expect(await hideCabinet(row(2).id)).toBe(false);
    expect(names(await listCabinets())).toEqual(["EX-2"]);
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
