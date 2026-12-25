import { describe, expect, it, vi } from "vitest";
vi.mock("../lib/supabaseClient", () => ({ supabase: null, cloudEnabled: false }));

import { newModel } from "../model/factory";
import { addElement } from "../model/edit";
import { newCustomPart } from "../model/confirm";
import type { Library } from "../model/types";
import { sharedParts } from "./sharedParts";

const lib = (...keys: string[]): Library => Object.fromEntries(keys.map((k) => [k, { ...newCustomPart(k), name: k }]));
const using = (key: string) => addElement(newModel("T"), key, {}).model;

/** A server whose answers are given by hand. */
function server() {
  const waiting: ((l: Library | null) => void)[] = [];
  return {
    ask: () => new Promise<Library | null>((r) => { waiting.push(r); }),
    get requests() { return waiting.length; },
    answer(l: Library | null) { waiting[waiting.length - 1](l); },
  };
}

describe("shared parts: known, or not known yet", () => {
  it("no answer is not an empty list: a layout that needs a shared part waits", async () => {
    const s = server(), store = sharedParts(s.ask);
    const opening = store.knows(using("relay"), {});
    s.answer(null);
    expect(await opening).toBe(false);
    expect(store.get().state).toBe("failed");

    const again = store.knows(using("relay"), {});
    s.answer(lib("relay"));
    expect(await again).toBe(true);
    expect(store.get()).toEqual({ state: "ready", lib: lib("relay") });
  });

  it("opening while the first request is still running waits for that one", async () => {
    const s = server(), store = sharedParts(s.ask);
    const first = store.load(), opening = store.knows(using("relay"), {});
    expect(s.requests).toBe(1);
    s.answer(lib("relay"));
    expect(await Promise.all([first, opening])).toEqual([true, true]);
  });

  it("a layout that brings all its parts doesn't need the list", async () => {
    const s = server(), store = sharedParts(s.ask);
    expect(await store.knows(using("mine"), lib("mine"))).toBe(true);
    expect(s.requests).toBe(0);
  });

  it("asks again for a part that a colleague added since", async () => {
    const s = server(), store = sharedParts(s.ask);
    const first = store.load();
    s.answer(lib("relay"));
    await first;
    expect(await store.knows(using("relay"), {})).toBe(true);
    expect(s.requests).toBe(1);

    const opening = store.knows(using("new-plc"), {});
    s.answer(lib("relay", "new-plc"));
    expect(await opening).toBe(true);
    expect(store.get().lib).toHaveProperty("new-plc");
  });

  it("when that second question gets no answer, the parts that are here stay", async () => {
    const s = server(), store = sharedParts(s.ask);
    const first = store.load();
    s.answer(lib("relay"));
    await first;
    const opening = store.knows(using("new-plc"), {});
    s.answer(null);
    expect(await opening).toBe(false);
    expect(store.get()).toEqual({ state: "ready", lib: lib("relay") });
  });

  it("a part that was added here while the answer was on its way isn't lost", async () => {
    const s = server(), store = sharedParts(s.ask);
    const first = store.load();
    store.change((l) => ({ ...l, ...lib("uploaded") }));
    s.answer(lib("relay"));
    await first;
    expect(Object.keys(store.get().lib).sort()).toEqual(["relay", "uploaded"]);
  });

  it("tells the page about every change, until it stops watching", async () => {
    const s = server(), store = sharedParts(s.ask), seen: string[] = [];
    const stop = store.watch(() => seen.push(store.get().state));
    const first = store.load();
    s.answer(null);
    await first;
    store.retry();
    s.answer(lib("relay"));
    await store.load();
    stop();
    store.change((l) => l);
    expect(seen).toEqual(["failed", "loading", "ready"]);
  });
});
