import { describe, it, expect } from "vitest";
import { commitStep, redoStep, rewriteSteps, startHistory, undoStep, HISTORY_CAP } from "./history";

const run = (...steps: string[]) => steps.reduce((h, s) => commitStep(h, s), startHistory("opened"));

describe("undo history", () => {
  it("goes back and forward one step at a time", () => {
    const h = undoStep(run("moved", "renamed"));
    expect(h.present).toBe("moved");
    expect(redoStep(h).present).toBe("renamed");
  });

  it("stops at the layout that was opened (it must never reach the one before)", () => {
    let h = run("moved");
    for (let i = 0; i < 5; i += 1) h = undoStep(h);
    expect(h.present).toBe("opened");
    expect(h.past).toEqual([]);
  });

  it("a new step drops what was undone", () => {
    const h = commitStep(undoStep(run("a", "b")), "c");
    expect(h.present).toBe("c");
    expect(redoStep(h).present).toBe("c");
  });

  it("the same state again is not a step", () => {
    const h = run("a");
    expect(commitStep(h, "a")).toBe(h);
  });

  it("a held key is one step, however long it is held", () => {
    let h = run("renamed", "x 71");
    for (const s of ["x 72", "x 73", "x 74"]) h = commitStep(h, s, true);
    expect(h.present).toBe("x 74");
    expect(undoStep(h).present).toBe("renamed");
  });

  it("a held key never changes what was opened", () => {
    expect(undoStep(commitStep(startHistory("opened"), "x 71", true)).present).toBe("opened");
  });

  it("keeps a limited number of steps, the newest ones", () => {
    const h = run(...Array.from({ length: HISTORY_CAP + 20 }, (_, i) => `s${i}`));
    expect(h.past).toHaveLength(HISTORY_CAP);
    expect(undoStep(h).present).toBe(`s${HISTORY_CAP + 18}`);
  });

  it("rewriteSteps changes every step, so Undo can't bring the old value back", () => {
    const h = rewriteSteps(undoStep(run("a", "b")), (s) => `copy:${s}`);
    expect(h.present).toBe("copy:a");
    expect(undoStep(h).present).toBe("copy:opened");
    expect(redoStep(h).present).toBe("copy:b");
  });
});
