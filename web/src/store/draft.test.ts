import { describe, it, expect } from "vitest";
import { draftSlot, type Draft } from "./draft";
import { newModel } from "../model/factory";

const tick = () => new Promise((r) => setTimeout(r, 5));

/** One browser: a storage and the locks that all its tabs share. */
function browser(space = Infinity) {
  const data = new Map<string, string>();
  const locks = new Set<string>();
  const store = {
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => { data.delete(k); },
    setItem: (k: string, v: string) => { if (v.length > space) throw new Error("QuotaExceededError"); data.set(k, v); },
  };
  const hold = async (name: string) => {
    if (locks.has(name)) await tick(); // the real one waits a second for a tab that is just closing
    if (locks.has(name)) return null;
    locks.add(name);
    return () => { locks.delete(name); };
  };
  return { data, store, tab: () => draftSlot(() => store, hold) };
}
const work = (name: string, more: Partial<Draft> = {}) =>
  ({ model: newModel(name), library: {}, row: null, userId: "anna", ...more });
const nameOf = (f: { draft: Draft } | null) => f?.draft.model.project.name;

describe("safety copy (draft)", () => {
  it("every tab has its own: clearing one leaves the other", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.save(work("one"));
    two.save(work("two"));
    two.clear();
    one.close();
    expect(nameOf(await b.tab().next("anna"))).toBe("one");
  });

  it("the draft of an open tab is not offered, the one of a closed tab is", async () => {
    const b = browser(), one = b.tab();
    one.save(work("one"));
    expect(await b.tab().next("anna")).toBeNull();
    one.close();
    expect(nameOf(await b.tab().next("anna"))).toBe("one");
  });

  it("after a crash of two tabs, two new tabs offer two different drafts, the newest first", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.save(work("older"));
    await tick();
    two.save(work("newer"));
    one.close();
    two.close();
    expect(nameOf(await b.tab().next("anna"))).toBe("newer");
    expect(nameOf(await b.tab().next("anna"))).toBe("older");
    expect(await b.tab().next("anna")).toBeNull();
  });

  it("discard goes to the next one, leave keeps it for the next start", async () => {
    const b = browser(), one = b.tab(), two = b.tab();
    one.save(work("older"));
    await tick();
    two.save(work("newer"));
    one.close();
    two.close();
    const now = b.tab();
    (await now.next("anna"))!.discard();
    const f = await now.next("anna");
    expect(nameOf(f)).toBe("older");
    f!.leave();
    expect(nameOf(await b.tab().next("anna"))).toBe("older");
    expect(b.data.size).toBe(1);
  });

  it("a restored draft stays one draft: the tab goes on in its slot", async () => {
    const b = browser(), old = b.tab();
    old.save(work("one"));
    old.close();
    const now = b.tab();
    (await now.next("anna"))!.adopt();
    now.save(work("one, changed"));
    expect(b.data.size).toBe(1);
    expect(await b.tab().next("anna")).toBeNull(); // open here
    now.close(); // signed out, or the editor closed
    expect(nameOf(await b.tab().next("anna"))).toBe("one, changed");
  });

  it("remembers the saved version that the work started from", async () => {
    const row = { id: "r1", folderId: "f1", base: { updatedAt: "2026-12-25T06:00:00Z", updatedByName: "Ben" } };
    const b = browser(), one = b.tab();
    one.save(work("one", { row }));
    one.close();
    expect((await b.tab().next("anna"))!.draft.row).toEqual(row);
  });

  it("finds a draft of the app before December 2026: its saved version is unknown", async () => {
    const b = browser();
    b.store.setItem("clg.draft.v1", JSON.stringify({ model: newModel("old"), library: {}, projectId: "r1", savedAt: "2026-12-20T06:00:00Z" }));
    const f = await b.tab().next("anna");
    expect(nameOf(f)).toBe("old");
    expect(f!.draft.row).toEqual({ id: "r1", folderId: null, base: null });
  });

  it("is not offered to somebody else on the same computer", async () => {
    const b = browser(), one = b.tab();
    one.save(work("one"));
    one.close();
    expect(await b.tab().next("ben")).toBeNull();
    expect(nameOf(await b.tab().next("anna"))).toBe("one");
  });

  it("a full storage or a broken entry is no error", async () => {
    const full = browser(10), one = full.tab();
    expect(() => one.save(work("one"))).not.toThrow();
    expect(await full.tab().next("anna")).toBeNull();
    const b = browser();
    b.store.setItem("clg.draft.v2:x", "{not json");
    b.store.setItem("clg.draft.v2:y", '{"model":null}');
    expect(await b.tab().next("anna")).toBeNull();
    const blocked = draftSlot(() => { throw new Error("SecurityError"); });
    expect(() => blocked.clear()).not.toThrow();
  });
});
