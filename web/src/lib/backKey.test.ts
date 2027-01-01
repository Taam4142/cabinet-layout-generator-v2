import { beforeEach, expect, it, vi } from "vitest";

/** A browser with a history; `back()` answers later, as a real one does. */
const go = { stack: [] as unknown[], at: 0, listeners: [] as (() => void)[] };
const back = () => { setTimeout(() => { if (go.at > 0) { go.at--; go.listeners.forEach((l) => l()); } }); };
const later = () => vi.advanceTimersByTime(20);
let onBackKey: typeof import("./backKey").onBackKey;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  Object.assign(go, { stack: ["page before", null], at: 1, listeners: [] });
  const timers = { setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms) as unknown as number, addEventListener: (_: string, l: () => void) => go.listeners.push(l) };
  vi.stubGlobal("window", timers);
  vi.stubGlobal("history", { get state() { return go.stack[go.at]; }, pushState: (s: unknown) => { go.stack = [...go.stack.slice(0, ++go.at), s]; }, back });
  ({ onBackKey } = await import("./backKey"));
});

it("Back closes the window on top, one after the other, and then it is Back again", () => {
  const closed: string[] = [], open = (name: string) => { const done = onBackKey(() => { closed.push(name); done(); }); };
  open("list"); later(); open("check"); later();
  expect(go.at).toBe(2); // one step for all of them
  back(); later(); expect([closed, go.at]).toEqual([["check"], 2]);
  back(); later(); expect([closed, go.at]).toEqual([["check", "list"], 1]);
  back(); later(); expect([closed.length, go.at]).toEqual([2, 0]);
});

it("a window that is closed with its button leaves nothing behind, and one that follows at once doesn't get closed", () => {
  const again = vi.fn(), first = onBackKey(() => {}); later(); first(); later();
  expect(go.at).toBe(1);
  const a = onBackKey(() => {}); later(); a(); const b = onBackKey(again); later(); later();
  expect([go.at, again.mock.calls.length]).toEqual([2, 0]);
  b(); later(); expect([go.at, again.mock.calls.length]).toEqual([1, 0]);
});

it("a window that asks first and stays can be asked again", () => {
  const stay = vi.fn(); onBackKey(stay); later();
  for (const n of [1, 2, 3]) { back(); later(); expect([stay.mock.calls.length, go.at]).toEqual([n, 2]); }
});
