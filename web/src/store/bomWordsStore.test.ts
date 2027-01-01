import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);
import { typedBefore } from "./bomWordsStore";
import { db } from "./testDb";

/** `bom` is what the server picks out of the layout. */
const layout = (updated_at: string, bom?: unknown) => ({ updated_at, layout: bom ? { cabinet: { bom } } : {}, bom });
beforeEach(() => db.reset({ projects: [] }));

it("the newest layout first, and only those where somebody typed something", async () => {
  db.tables.projects = [layout("2027-01-01", { "lamp Red": { model: "old" } }), layout("2027-01-03"), layout("2027-01-02", { "lamp Red": { model: "new" } })];
  const both = [{ "lamp Red": { model: "new" } }, { "lamp Red": { model: "old" } }];
  expect(await typedBefore()).toEqual(both);
  db.tables.projects.push(...Array.from({ length: 60 }, () => layout("2027-01-04"))); // more than it asks for
  expect(await typedBefore()).toEqual(both);
});

it("no answer is not the same as nothing, and what is no text is left out", async () => {
  db.tables.projects = [layout("2027-01-01", { a: { model: 5 }, b: "x", c: null, d: { model: "fine" } }), layout("2027-01-02", ["x"])];
  expect(await typedBefore()).toEqual([{ d: { model: "fine" } }]);
  db.down = () => true;
  expect(await typedBefore()).toBeNull();
});
