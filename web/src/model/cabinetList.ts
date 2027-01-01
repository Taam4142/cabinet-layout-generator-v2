/** The cabinets as people look for them: by brand and series, then by size (pure). */
import { finds } from "../lib/finds";
import type { Cabinet } from "./types";

export interface Series { brand: string; series: string; cabinets: Cabinet[] }

/** 7 comes before 13. */
const inOrder = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function seriesIn(cabinets: readonly Cabinet[]): Series[] {
  const out = new Map<string, Series>();
  for (const c of cabinets) {
    const key = `${c.brand}\n${c.series}`.toLowerCase(), old = out.get(key);
    if (old) old.cabinets.push(c); else out.set(key, { brand: c.brand, series: c.series, cabinets: [c] });
  }
  for (const s of out.values()) s.cabinets.sort((a, b) => inOrder(a.model, b.model));
  return [...out.values()].sort((a, b) => inOrder(a.brand, b.brand) || inOrder(a.series, b.series));
}

/** Every word has to be in the name or be its type, or a size has to start with it: "ces 800", "800x1200", "wall 750" for the panel. */
export function lookFor(typed: string, cabinets: readonly Cabinet[]): Cabinet[] {
  const words = typed.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50)).replace(/(\d)\s*mm\b/gi, "$1").replace(/(\d)\s*[x×*]\s*(?=\d)/gi, "$1 ").split(/\s+/).filter(Boolean);
  return cabinets.filter((c) => {
    const { panel } = c.geometry, sizes = [c.width_mm, c.height_mm, c.depth_mm, panel.width_mm, panel.height_mm].map(String);
    return words.every((w) => finds(w, c.brand, c.series, c.model) || w.toLowerCase() === c.type || (/^\d/.test(w) && sizes.some((s) => s.startsWith(w))));
  });
}
