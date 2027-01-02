/**
 * How many pieces the shop has to buy, and how to cut them (pure). Wire ducts are sold in 2 m. Adding up the lengths is not enough: a rest
 * that is too short for the next piece is lost, and nobody joins two short ones to a long one (the engineer, 2027-01-02).
 */
import { ROUNDING_MM } from "./geometry";

/** So much stays free in one that is cut into so many pieces: the saw takes 2 to 3 mm each time, and a cut can go wrong. */
export const spareMm = (pieces: number): number => (pieces < 2 ? 0 : pieces === 2 ? 20 : 50);

export interface Cut {
  /** The longest first. */
  pieces: number[];
  /** What comes out of each one that is bought. */
  units: number[][];
  /** Longer than what the shop can buy: it needs a joint. It counts as whole ones and a rest. */
  tooLong: number[];
}

/** Enough for every real cabinet. Beyond it the answer can be too many, never too few. */
const TRIES = 20_000, MANY = 60;
/** A damaged file can have a duct as long as the way to the moon: no more of them for one piece. */
const MOST = 1000;

interface Open { cut: number[]; used: number }
const fits = ({ cut, used }: Open, piece: number, unit: number): boolean => used + piece + spareMm(cut.length + 1) <= unit + ROUNDING_MM;

export function cutOut(lengths: readonly number[], unit: number): Cut {
  const pieces = lengths.filter((mm) => mm > 0 && Number.isFinite(mm)).sort((a, b) => b - a), tooLong = pieces.filter((mm) => mm > unit + ROUNDING_MM);
  const whole: number[][] = [], rest: number[] = [];
  for (const mm of pieces) {
    const n = Math.max(0, Math.ceil((mm - ROUNDING_MM) / unit) - 1);
    for (let i = 0; i < Math.min(n, MOST); i += 1) whole.push([unit]);
    rest.push(+(mm - n * unit).toFixed(2));
  }
  rest.sort((a, b) => b - a);
  return { pieces, units: [...whole, ...fewest(rest, unit)], tooLong };
}

/** The fewest that are enough. Each piece goes into the first one with room, and only if that could be one too many, all ways are tried. */
function fewest(pieces: readonly number[], unit: number): number[][] {
  const first: Open[] = [];
  for (const mm of pieces) {
    const open = first.find((u) => fits(u, mm, unit));
    if (open) { open.cut.push(mm); open.used += mm; } else first.push({ cut: [mm], used: mm });
  }
  let best = first.map((u) => u.cut);
  const sum = pieces.reduce((a, b) => a + b, 0), alone = pieces.filter((mm) => 2 * mm + spareMm(2) > unit + ROUNDING_MM).length; // two of these never fit into one
  const least = Math.max(Math.ceil((sum - ROUNDING_MM) / unit), alone);

  let tries = 0;
  const go = (i: number, open: Open[]): void => {
    if (best.length <= least || open.length >= best.length || (tries += 1) > TRIES) return;
    if (i === pieces.length) { best = open.map((u) => [...u.cut]); return; }
    const mm = pieces[i], seen = new Set<string>();
    for (const u of open) {
      const same = `${u.used.toFixed(2)} ${u.cut.length}`; // another one that is as full gives the same answer
      if (seen.has(same) || !fits(u, mm, unit)) continue;
      seen.add(same);
      u.cut.push(mm); u.used += mm;
      go(i + 1, open);
      u.cut.pop(); u.used -= mm;
    }
    open.push({ cut: [mm], used: mm });
    go(i + 1, open);
    open.pop();
  };
  if (pieces.length && pieces.length <= MANY) go(0, []);
  return best;
}

/* ------------------------- in words, for the editor only ------------------------- */

const mmText = (mm: number): string => String(+mm.toFixed(1));
/** "700, 2 × 655, 240" */
const alike = (lengths: readonly number[], between: string): string => {
  const many = new Map<string, number>();
  for (const mm of lengths) many.set(mmText(mm), (many.get(mmText(mm)) ?? 0) + 1);
  return [...many].map(([mm, n]) => (n > 1 ? `${n} × ${mm}` : mm)).join(between);
};
export const piecesInWords = ({ pieces }: Cut): string => `${alike(pieces, " · ")} mm`;

/** One text for each one that is bought: "1) 700 + 655 + 240, 405 mm left". The same ones together: "2–4) 2 × 655, 690 mm left". */
export function planInWords({ units }: Cut, unit: number): string[] {
  const many = new Map<string, number>();
  for (const cut of units) {
    const left = unit - cut.reduce((a, b) => a + b, 0), text = `${alike(cut, " + ")}, ${left > ROUNDING_MM ? `${mmText(left)} mm left` : "nothing left"}`;
    many.set(text, (many.get(text) ?? 0) + 1);
  }
  let at = 1;
  return [...many].map(([text, n]) => {
    const from = at;
    at += n;
    return `${n > 1 ? `${from}–${at - 1}` : from}) ${text}`;
  });
}
