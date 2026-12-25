/**
 * The shared parts (`library_items`) of this page, and whether they are really here. Without them every
 * shared part in a layout would look like a mistake, so nothing opens before its parts are known.
 */
import { missingKeys } from "../model/resolve";
import type { LayoutModel, Library } from "../model/types";
import { listLibraryItems } from "./libraryStore";

export interface SharedParts {
  state: "loading" | "ready" | "failed";
  lib: Library;
}

export function sharedParts(ask: () => Promise<Library | null> = listLibraryItems) {
  let now: SharedParts = { state: "loading", lib: {} };
  let running: Promise<boolean> | null = null;
  const watchers = new Set<() => void>();
  const put = (next: SharedParts) => { now = next; watchers.forEach((w) => w()); };

  /** Ask the server; false = no answer. Everybody who asks meanwhile gets the same answer. */
  function load(): Promise<boolean> {
    running ??= ask().then((items) => {
      running = null;
      // merged: a part that was added here while the answer was on its way isn't in it
      if (items) put({ state: "ready", lib: { ...now.lib, ...items } });
      else if (now.state !== "ready") put({ ...now, state: "failed" });
      return items !== null;
    });
    return running;
  }

  return {
    get: () => now,
    watch(w: () => void) { watchers.add(w); return () => { watchers.delete(w); }; },
    load,
    /** The "Try now" button. */
    retry() { put({ ...now, state: "loading" }); void load(); },
    /** Before a layout opens: are its parts known? If it uses one that this page doesn't know, the server
     *  is asked again (a colleague may have added it since). false = no answer, so nobody can tell. */
    async knows(model: LayoutModel, parts: Library): Promise<boolean> {
      return missingKeys(model, { ...now.lib, ...parts }).length === 0 || load();
    },
    /** A part was added, changed or deleted here. */
    change(f: (lib: Library) => Library) { put({ ...now, lib: f(now.lib) }); },
  };
}

export type SharedPartsStore = ReturnType<typeof sharedParts>;
