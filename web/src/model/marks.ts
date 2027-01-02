/**
 * Mistakes on the drawing: what can't be drawn (its part is missing from the library, a size of 0, a set
 * of 0 parts) gets a red box in its place that says why. It used to be left out without a word, or the
 * whole layout was refused. The box always has the same size, because the real one isn't known.
 *
 * One function for the canvas, SVG/PDF/PNG and the DXF: the service gets these boxes as they are.
 * `validate` lists the same mistakes in words.
 */
import type { LayoutModel, LibItem, Library } from "./types";
import type { Box } from "./geometry";
import type { EntityKind } from "./edit";
import { setTags } from "./tags";
import { RAIL_MM } from "./railShape";
import { countDrawable, drawable, ductDrawable, railDrawable } from "./resolve";
import { groupLayout } from "./sets";

export const MARK_MM = 40;
const TEXT_MM = 6;
const LINE_MM = 9;

/** A red box, and why something isn't drawn there. */
export interface RedBox {
  box: Box;
  /** Middle of each line of text; `em` = font size. */
  texts: { text: string; cx: number; cy: number; em: number }[];
}

export interface Mark extends RedBox {
  kind: EntityKind;
  id: string;
  /** true: it stands for the whole thing. false: for one cap of a set that is drawn. */
  whole: boolean;
}

/** Its letters are as large as the box allows. */
export function redBox(box: Box, lines: string[]): RedBox {
  const shown = lines.filter(Boolean), k = Math.min(box.w, box.h) / MARK_MM;
  return {
    box,
    texts: shown.map((text, i) => ({
      text,
      cx: box.x + box.w / 2,
      cy: box.y + box.h / 2 + (i - (shown.length - 1) / 2) * LINE_MM * k,
      em: Math.min(TEXT_MM * k, (0.92 * box.w) / (text.length * 0.62)), // 0.62 em per letter, like every fitted text
    })),
  };
}
const size = (w: number, h: number) => `SIZE ${w} X ${h}`;
/** What is wrong with a part, for its red box. */
export const partProblem = (item: LibItem | undefined): string => (item ? size(item.width_mm, item.height_mm) : "MISSING");

export function marks(model: LayoutModel, library: Library): Mark[] {
  const out: Mark[] = [];
  const add = (kind: EntityKind, id: string, x: number, y: number, lines: string[], whole = true) =>
    out.push({ kind, id, whole, ...redBox({ x, y, w: MARK_MM, h: MARK_MM }, lines) });
  const problem = (libKey: string) => partProblem(library[libKey]);

  for (const e of model.elements) {
    if (!drawable(library[e.lib_key])) add("element", e.id, e.x_mm, e.y_mm, [e.tag, "PART", problem(e.lib_key)]);
  }
  for (const g of model.groups) {
    const run = groupLayout(g, library);
    if (!run) {
      add("group", g.id, g.x_mm, g.y_mm, countDrawable(g)
        ? [setTags(g), g.count === 1 ? "PART" : `${g.count} PARTS`, problem(g.lib_key)]
        : [setTags(g), "SET OF", `${g.count} PARTS`]);
      continue;
    }
    const { railX, railY, bbox: b } = run, at = (before: boolean): [number, number] => (railX === null
      ? [before ? b.x - MARK_MM : b.x + b.w, railY - MARK_MM / 2] : [railX - MARK_MM / 2, before ? b.y - MARK_MM : b.y + b.h]);
    for (const [key, name, [x, y]] of [
      [g.cap_start_key, "START CAP", at(true)],
      [g.cap_end_key, "END CAP", at(false)],
    ] as const) if (key && !drawable(library[key])) add("group", g.id, x, y, [name, problem(key)], false);
  }
  for (const d of model.ducts) {
    if (!ductDrawable(d)) add("duct", d.id, d.x_mm, d.y_mm, ["WIRE DUCT", size(d.length_mm, d.width_mm)]);
  }
  for (const r of model.rails ?? []) if (!railDrawable(r)) add("rail", r.id, r.x_mm, r.y_mm, ["DIN RAIL", size(r.length_mm, RAIL_MM)]);
  return out;
}
