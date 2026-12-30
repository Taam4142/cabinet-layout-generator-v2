/**
 * A cabinet on its way into the list (pure): what a person types beside the picture, and what is still missing. And the
 * way back, from a cabinet of the list to a drawing that can be checked again.
 */
import { drawnCabinet, type CabinetDrawing, type FoundCabinet, type FoundSize, type Marks } from "./cabinetFinder";
import { moveLine } from "./cabinetLines";
import type { Box } from "./geometry";
import type { Cabinet, CabinetPictures, CabinetView, Rect } from "./types";

export interface CabinetForm {
  brand: string;
  series: string;
  model: string;
  /** "" = nobody has chosen it yet */
  type: Cabinet["type"] | "";
  /** The size in the list, where it isn't the drawn one rounded to 10 mm. */
  size: Partial<Record<keyof FoundSize, number>>;
  /** What the maker has drawn already. It goes into the list of materials, and is never drawn a second time. */
  drawn: { description: string; qty: number }[];
}

/** The parts that somebody can count in the drawing. */
const DRAWN = ["FAN", "FILTER", "LED", "LIMIT SWITCH"];
const counted = (drawn: CabinetForm["drawn"] = []): CabinetForm["drawn"] =>
  [...DRAWN.filter((name) => !drawn.some((p) => p.description === name)).map((description) => ({ description, qty: 0 })), ...drawn];

/** What is known before anybody types: the file has the name of the cabinet ("EX-13.dxf"), and a series is of one brand
 *  and one type. `list` has the newest first. */
export function formFor(file: string, list: readonly Cabinet[]): CabinetForm {
  const model = file.replace(/\.dxf$/i, "").trim(), series = /^(\D*?)[\s_-]*\d/.exec(model)?.[1] ?? "";
  const like = list.find((c) => same(c.series, series));
  return { brand: (like ?? list[0])?.brand ?? "", series, model, type: like?.type ?? "", size: {}, drawn: counted() };
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The cabinet of the list with this name. */
export const namesake = (list: readonly Cabinet[], { brand, model }: Pick<Cabinet, "brand" | "model">): Cabinet | undefined =>
  list.find((c) => same(c.brand, brand) && same(c.model, model));

/** The size for the list: what somebody typed, else as it is drawn, rounded to 10 mm. */
export function listSize({ size, mm }: FoundCabinet, form: CabinetForm): FoundSize {
  const of = (k: keyof FoundSize) => form.size[k] ?? (size?.[k] && mm ? Math.round((size[k] * mm) / 10) * 10 : null);
  return { w: of("w"), h: of("h"), d: of("d") };
}

/** What has to be done before the cabinet can be saved, or null. The first thing only: one after the other. */
export function missing(found: FoundCabinet, marks: Marks, form: CabinetForm): string | null {
  const has = (...views: CabinetView[]) => found.views.some((v) => views.includes(v.view)), none = (v: CabinetView) => marks.views?.[v] === null;
  const { size, mm, panel } = found;
  if (!has("front") && !none("front")) return "The front view is missing. Mark it by hand.";
  if (!has("inner") && !none("inner")) return "The inside view is missing. Mark it by hand.";
  if (!has("front", "inner")) return "Mark the front view or the inside view. One of them is needed.";
  if (!has("left", "right") && !(none("left") && none("right"))) return "The side view is missing. Mark it by hand.";
  if (!mm) return "The file doesn't say how big the cabinet is. Type the width.";
  if (!size?.d) return "Type the depth. The file has no side view.";
  if (!panel) return has("inner") ? "The panel is missing. Mark it by hand, or type its size." : "Type the size of the panel. The file has no inside view.";
  if (panel.box.w > size.w! || panel.box.h > size.h!) return "The panel is bigger than the cabinet. Check the sizes.";
  const listed = listSize(found, form), far = (["w", "h", "d"] as const).some((k) => Math.abs(listed[k]! / (size[k]! * mm) - 1) > 0.2);
  if (far) return "The size in the list is far from the size of the drawing. Check it.";
  if (!form.brand.trim()) return "Type the brand first.";
  if (!form.series.trim()) return "Type the series first.";
  if (!form.model.trim()) return "Type the model first.";
  if (!form.type) return "Choose the type first.";
  return null;
}

export type NewCabinet = Omit<Cabinet, "id">;

/** The cabinet for the list, or null while something is `missing`. */
export function entryOf(found: FoundCabinet, marks: Marks, form: CabinetForm): { cabinet: NewCabinet; pictures: CabinetPictures } | null {
  const drawn = drawnCabinet(found), { w, h, d } = listSize(found, form), parts = form.drawn.filter((p) => p.qty > 0 && p.description.trim());
  if (missing(found, marks, form) || !drawn || !w || !h || !d || !form.type) return null;
  const { brand, series, model, type } = form;
  return {
    cabinet: {
      brand: brand.trim(), series: series.trim(), model: model.trim(), type, width_mm: w, height_mm: h, depth_mm: d,
      geometry: { ...drawn.geometry, ...(parts.length && { drawn: parts.map((p) => ({ ...p, description: p.description.trim() })) }) },
    },
    pictures: drawn.pictures,
  };
}

/** A cabinet of the list as a drawing again: its views side by side, in mm, with everything marked the way it was saved.
 *  null = its pictures are made of something else than the lines that the DXF service writes. */
export function reopen(cabinet: Cabinet, pictures: CabinetPictures): { drawing: CabinetDrawing; marks: Marks; form: CabinetForm } | null {
  const { body, views, panel, nuts, drawn } = cabinet.geometry, names = (["front", "door2", "inner", "left", "right"] as const);
  if (!Object.values(pictures).every((d) => /^[MLAZ\d\s.-]*$/.test(d))) return null;
  const boxes: Partial<Record<CabinetView, Box | null>> = {}, bodies: Partial<Record<CabinetView, Box>> = {}, lines: string[] = [];
  let x = 0;
  for (const v of names) {
    const box = views[v];
    boxes[v] = null;
    if (!box || !pictures[v]) continue;
    const zero = { x: Math.ceil(x - box.x_mm), y: 0 }; // whole numbers: nothing is rounded a second time
    boxes[v] = moved(box, zero);
    // a size can be a little bigger than the lines
    const wide = v === "left" || v === "right" ? body.depth_mm : body.width_mm;
    bodies[v] = { ...zero, w: Math.min(wide, box.x_mm + box.width_mm), h: Math.min(body.height_mm, box.y_mm + box.height_mm) };
    lines.push(...(pictures[v].match(/M[^M]+/g) ?? []).map((d) => moveLine(d, { x: -zero.x, y: 0 }, 1)));
    x = zero.x + box.x_mm + box.width_mm + body.height_mm / 4;
  }
  const on = bodies.inner ?? bodies.front;
  if (!on) return null;
  const box = moved(panel, on), w = cabinet.width_mm, h = cabinet.height_mm, d = cabinet.depth_mm;
  return {
    drawing: { units: "mm", lines, texts: [], dimensions: [], unread: 0 },
    marks: {
      views: boxes, bodies: Object.values(bodies), panel: box, nuts: nuts.map((n) => ({ x: box.x + n.x_mm, y: box.y + n.y_mm, d: n.d_mm })),
      lines: new Map(lines.map((l) => [l, true])), real: { w: body.width_mm, h: body.height_mm, d: body.depth_mm },
    },
    form: { brand: cabinet.brand, series: cabinet.series, model: cabinet.model, type: cabinet.type, size: { w, h, d }, drawn: counted(drawn) },
  };
}
const moved = (r: Rect, by: { x: number; y: number }): Box => ({ x: r.x_mm + by.x, y: r.y_mm + by.y, w: r.width_mm, h: r.height_mm });
