import { describe, it, expect } from "vitest";
import { lastOpen } from "./lastOpen";

/** One tab: its storage stays when the page is loaded again. */
function tab() {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
  return { page: () => lastOpen(() => store) };
}

describe("a refresh brings the open layout back", () => {
  it("the one that was open, also after two quick refreshes", () => {
    const t = tab();
    t.page().remember("rtu-07", "anna");
    t.page().alive(); // the page closes
    expect(t.page().take("anna")).toBe("rtu-07");
    t.page().alive(); // closed again before it had opened
    expect(t.page().take("anna")).toBe("rtu-07");
  });

  it("nothing after New, in another tab, or for somebody else", () => {
    const t = tab(), p = t.page();
    p.remember("rtu-07", "anna");
    p.alive();
    expect(tab().page().take("anna")).toBeNull();
    expect(t.page().take("ben")).toBeNull();
    p.remember(null, "anna");
    p.alive();
    expect(t.page().take("anna")).toBeNull();
  });

  it("a layout that stops the app doesn't come back again and again", () => {
    const t = tab(), p = t.page();
    p.remember("bad", "anna"); // it opens, the app stops: nobody says "alive"
    expect(t.page().take("anna")).toBeNull();
    p.remember("bad", "anna");
    p.alive(); // the tab was in the background for a moment, and stops later
    expect(t.page().take("anna")).toBe("bad"); // one more time
    expect(t.page().take("anna")).toBeNull();
  });

  it("a browser without a storage starts empty", () => {
    const p = lastOpen(() => { throw new Error("SecurityError"); });
    p.remember("rtu-07", "anna");
    p.alive();
    expect(p.take("anna")).toBeNull();
  });
});
