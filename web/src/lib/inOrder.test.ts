import { describe, expect, it } from "vitest";
import { inOrder } from "./inOrder";

/** Three questions, answered in the given order; what was shown. */
async function shown(order: number[]) {
  const ask = inOrder(), answers: (() => void)[] = [], seen: number[] = [];
  const all = [0, 1, 2].map((i) => ask(new Promise<number>((r) => { answers[i] = () => r(i); }), (a) => { seen.push(a); }));
  for (const i of order) { answers[i](); await all[i]; }
  return seen;
}

describe("answers in another order than their questions", () => {
  it("an older answer never replaces a newer one", async () => {
    expect(await shown([0, 1, 2])).toEqual([0, 1, 2]);
    expect(await shown([2, 0, 1])).toEqual([2]);
    expect(await shown([1, 0, 2])).toEqual([1, 2]);
  });

  it("a slow answer counts although the next question is on its way", async () => {
    expect(await shown([0])).toEqual([0]);
  });
});
