import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);
import { savedLines, saveLines } from "./specLinesStore";
import { db } from "./testDb";

const EX = { brand: "ACME", series: "EX" }, ZZ = { brand: "ACME", series: "ZZ" };
beforeEach(() => db.reset({ cabinet_lines: [] }));

it("nothing is saved yet, which is not the same as no answer", async () => {
  expect(await savedLines(EX)).toEqual([]);
  db.down = () => true;
  expect(await savedLines(EX)).toBeNull();
});

it("one set for each series of a brand, for everybody; saving again replaces it", async () => {
  expect(await saveLines(EX, ["RAL 7032", "", "ขนาด {W} × {H} × {D} mm."], "anna")).toBe(true);
  expect([await savedLines(EX), await savedLines(ZZ), await savedLines({ ...EX, brand: "Bolt" })]).toEqual([["RAL 7032", "", "ขนาด {W} × {H} × {D} mm."], [], []]);
  expect(await saveLines(EX, ["RAL 7035"], "ben")).toBe(true);
  expect(db.tables.cabinet_lines).toEqual([{ id: "new-0", ...EX, lines: ["RAL 7035"], updated_by: "ben", updated_at: expect.any(String) }]);
  await saveLines(ZZ, ["a"], "anna");
  await saveLines({ ...EX, brand: "Bolt" }, ["b"], "anna"); // another maker can have a series with the same name
  expect([await savedLines(EX), await savedLines(ZZ), await savedLines({ ...EX, brand: "Bolt" })]).toEqual([["RAL 7035"], ["a"], ["b"]]);
});

it("not allowed, or no answer: it says so, and the old ones are still there", async () => {
  await saveLines(EX, ["RAL 7032"], "anna");
  db.may = () => false;
  expect(await saveLines(EX, ["x"], "ben")).toBe(false);
  db.may = () => true;
  db.down = () => true;
  expect(await saveLines(EX, ["x"], "ben")).toBe(false);
  db.down = () => false;
  expect(await savedLines(EX)).toEqual(["RAL 7032"]);
});

it("something else in the database does no harm", async () => {
  db.tables.cabinet_lines = [{ ...EX, lines: "RAL 7032" }, { ...ZZ, lines: ["a", 5, null] }];
  expect([await savedLines(EX), await savedLines(ZZ)]).toEqual([[], ["a", "5", "null"]]);
});
