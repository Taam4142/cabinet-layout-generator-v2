import { describe, it, expect } from "vitest";
import { commitStep, redoStep, rewriteSteps, startHistory, undoStep, HISTORY_CAP } from "./history";

const run = (...steps: string[]) => steps.reduce(commitStep<string>, startHistory("opened"));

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
