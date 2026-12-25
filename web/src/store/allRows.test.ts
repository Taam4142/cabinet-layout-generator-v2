import { describe, expect, it, vi } from "vitest";
import { db } from "./testDb";
vi.mock("../lib/supabaseClient", async () => (await import("./testDb")).supabaseClientMock);

import { listLibraryItems } from "./libraryStore";
import { listFolders, listProjects } from "./projectStore";

const many = (n: number, row: (i: string) => Record<string, unknown>) => Array.from({ length: n }, (_, i) => row(String(i).padStart(4, "0")));

describe("lists that don't fit in one answer of the server (1,000 rows)", () => {
  it("every layout, once, the newest first; many were saved at the same time", async () => {
    db.reset({ projects: many(2500, (i) => ({ id: i, updated_at: `2026-12-${10 + (Number(i) % 3)}` })) });
    const all = (await listProjects())!;
    expect(new Set(all.map((p) => p.id)).size).toBe(2500);
    expect(all.map((p) => p.updated_at)).toEqual(all.map((p) => p.updated_at).sort().reverse());
    expect(db.log).toHaveLength(3);
  });

  it("every shared part and every folder, and no request too many", async () => {
    db.reset({ library_items: many(1001, (i) => ({ lib_key: `up_${i}`, name: i })), folders: many(1000, (i) => ({ id: i, name: i })) });
    const parts = (await listLibraryItems())!;
    expect([Object.keys(parts).length, parts.up_1000.name, db.log.length]).toEqual([1001, "1000", 2]);
    expect([(await listFolders())!.length, db.log.length]).toEqual([1000, 3]);
  });

  it("one part of it without an answer: no answer, not half a list", async () => {
    db.reset({ library_items: many(1001, (i) => ({ lib_key: `up_${i}` })) });
    db.down = () => db.log.length === 2;
    expect(await listLibraryItems()).toBeNull();
    db.reset({ library_items: [] });
    expect(await listLibraryItems()).toEqual({});
  });
});
