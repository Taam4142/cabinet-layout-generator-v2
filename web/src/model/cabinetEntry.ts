/**
 * A cabinet on its way into the list (pure): what a person types beside the picture, and what is still missing. And the
 * way back, from a cabinet of the list to a drawing that can be checked again.
 */
import { VIEW_NAME, VIEWS } from "./cabinet";
import { drawnCabinet, inside, type CabinetDrawing, type FoundCabinet, type FoundSize, type Marks } from "./cabinetFinder";
import { moveLine } from "./cabinetLines";
import { toMark } from "./cabinetMarks";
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
  /** The mounting plate, so many mm behind the front. Only what somebody typed: the app finds it in most side views (cabinetDepth.ts). */
  plateAt?: number;
  /** How thick its steel is, in mm. */
  steel?: number;
}

/** The parts that somebody can count in the drawing. */
const DRAWN = ["FAN", "FILTER", "LED", "LIMIT SWITCH"];
const counted = (drawn: CabinetForm["drawn"] = []): CabinetForm["drawn"] =>
  [...DRAWN.filter((name) => !drawn.some((p) => p.description === name)).map((description) => ({ description, qty: 0 })), ...drawn];

/** How thick the steel is, as a maker writes it into the title block: "PLATE-1.4 mm.t". Two different numbers: nobody knows which one. */
export function steelIn(texts: CabinetDrawing["texts"]): number | undefined {
  const found = new Set(texts.flatMap(({ text }) => [...text.matchAll(/(?<![\d.,])(\d(?:\.\d+)?)\s*mm\.?\s*t\b/gi)].map((m) => Number(m[1]))).filter((mm) => mm > 0));
  return found.size === 1 ? [...found][0] : undefined;
}

/** What is known before anybody types: the file has the name of the cabinet ("EX-13.dxf"), and a series is of one brand
 *  and one type. `list` has the newest first, `texts` are those of the drawing. */
export function formFor(file: string, list: readonly Cabinet[], texts: CabinetDrawing["texts"] = []): CabinetForm {
  const model = file.replace(/\.dxf$/i, "").trim(), series = /^(\D*?)[\s_-]*\d/.exec(model)?.[1] ?? "";
  const like = list.find((c) => same(c.series, series)), steel = steelIn(texts);
  return { brand: (like ?? list[0])?.brand ?? "", series, model, type: like?.type ?? "", size: {}, drawn: counted(), ...(steel && { steel }) };
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The cabinet of the list with this name. */
export const namesake = (list: readonly Cabinet[], { brand, model }: Pick<Cabinet, "brand" | "model">): Cabinet | undefined =>
  list.find((c) => same(c.brand, brand) && same(c.model, model));

const round = (mm: number): number => Math.round(mm / 10) * 10;

/** The size for the list: what somebody typed, else as it is drawn, rounded to 10 mm. */
export function listSize({ size, mm }: FoundCabinet, form: CabinetForm): FoundSize {
  const of = (k: keyof FoundSize) => form.size[k] ?? (size?.[k] && mm ? round(size[k] * mm) : null);
  return { w: of("w"), h: of("h"), d: of("d") };
}

/** The view from which the place of the panel counts. */
const panelOn = ({ views }: FoundCabinet) => views.find((v) => v.view === "inner") ?? views.find((v) => v.view === "front");

/** The panel in mm from the top left corner of the cabinet. {} = not known yet. */
export function panelMm(found: FoundCabinet): Partial<Rect> {
  const { panel, mm } = found, on = panelOn(found), n = (v: number) => +(v * mm!).toFixed(2);
  if (!on || !panel || !mm) return {};
  return { x_mm: n(panel.box.x - on.body.x), y_mm: n(panel.box.y - on.body.y), width_mm: n(panel.box.w), height_mm: n(panel.box.h) };
}

/** The same the other way round, for the marks. null = one of the four numbers isn't known yet. */
export function panelBox(found: FoundCabinet, { x_mm, y_mm, width_mm, height_mm }: Partial<Rect>): Box | null {
  const { mm } = found, on = panelOn(found);
  if (!on || !mm || x_mm === undefined || y_mm === undefined || !width_mm || !height_mm) return null;
  return { x: on.body.x + x_mm / mm, y: on.body.y + y_mm / mm, w: width_mm / mm, h: height_mm / mm };
}

/** What has to be done before the cabinet can be saved, or null. The first thing only: one after the other. */
export function missing(found: FoundCabinet, marks: Marks, form: CabinetForm): string | null {
  const { size, mm, panel } = found, next = toMark({ marks, found });
  if (marks.views?.front === null && marks.views.inner === null) return "Mark the front view or the plate view. One of them is needed.";
  if (next && next !== "panel") return `The ${next === "inner" ? "plate" : next} view is missing. Mark it by hand.`;
  if (!mm) return "The file doesn't say how big the cabinet is. Type the width.";
  if (!size?.d) return "Type the depth. The file has no side view.";
  if (!panel) return next ? "The panel is missing. Mark it by hand, or type its size." : "Type the size and the place of the panel. The file has no plate view.";
  if (panel.box.w > size.w! || panel.box.h > size.h!) return "The panel is bigger than the cabinet. Check the sizes.";
  const { body } = panelOn(found)!;
  if (!inside(body, panel.box, body.w / 100)) return "The panel is partly outside of the cabinet. Check its place.";
  const listed = listSize(found, form), far = (["w", "h", "d"] as const).some((k) => Math.abs(listed[k]! / (size[k]! * mm) - 1) > 0.2);
  if (far) return "The size in the list is far from the size of the drawing. Check it.";
  if (!form.brand.trim()) return "Type the brand first.";
  if (!form.series.trim()) return "Type the series first.";
  if (!form.model.trim()) return "Type the model first.";
  if (!form.type) return "Choose the type first.";
  return null;
}

/** For the table of files: "Front, plate, right side", or which of them the app didn't find. */
export function viewsFound({ views }: FoundCabinet, marks: Marks): { ok: boolean; text: string } {
  const has = (...some: CabinetView[]) => views.some((v) => some.includes(v.view)) || some.every((v) => marks.views?.[v] === null);
  const gone = [!has("front") && "front", !has("inner") && "plate", !has("left", "right") && "side"].filter((v) => v !== false);
  const names = VIEWS.filter((v) => views.some((o) => o.view === v)).map((v) => VIEW_NAME[v].toLowerCase());
  const text = gone.length ? `${gone.join(", ").replace(/, (?=\w+$)/, " and ")} not found` : names.join(", ");
  return { ok: !gone.length, text: text[0].toUpperCase() + text.slice(1) };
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
      geometry: { ...drawn.geometry, ...(parts.length && { drawn: parts.map((p) => ({ ...p, description: p.description.trim() })) }), ...(form.plateAt && { plate_at_mm: form.plateAt }), ...(form.steel && { steel_mm: form.steel }) },
    },
    pictures: drawn.pictures,
  };
}

/** A cabinet of the list as a drawing again: its views side by side, in mm, with everything marked the way it was saved.
 *  null = its pictures are made of something else than the lines that the DXF service writes. */
export function reopen(cabinet: Cabinet, pictures: CabinetPictures): { drawing: CabinetDrawing; marks: Marks; form: CabinetForm } | null {
  const { body, views, panel, nuts, drawn, plate_at_mm, steel_mm } = cabinet.geometry;
  if (!Object.values(pictures).every((d) => /^[MLAZ\d\s.-]*$/.test(d))) return null;
  const boxes: Partial<Record<CabinetView, Box | null>> = {}, bodies: Partial<Record<CabinetView, Box>> = {}, lines: string[] = [];
  let x = 0;
  for (const v of VIEWS) {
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
  const box = moved(panel, on), listed = { w: cabinet.width_mm, h: cabinet.height_mm, d: cabinet.depth_mm };
  const real = { w: body.width_mm, h: body.height_mm, d: body.depth_mm }, typed = (["w", "h", "d"] as const).filter((k) => listed[k] !== round(real[k]));
  return {
    drawing: { units: "mm", lines, texts: [], dimensions: [], unread: 0 },
    marks: {
      views: boxes, bodies: Object.values(bodies), panel: box, nuts: nuts.map((n) => ({ x: box.x + n.x_mm, y: box.y + n.y_mm, d: n.d_mm })),
      lines: new Map(lines.map((l) => [l, true])), real,
    },
    form: { brand: cabinet.brand, series: cabinet.series, model: cabinet.model, type: cabinet.type, size: Object.fromEntries(typed.map((k) => [k, listed[k]])), drawn: counted(drawn), ...(plate_at_mm && { plateAt: plate_at_mm }), ...(steel_mm && { steel: steel_mm }) },
  };
}
const moved = (r: Rect, by: { x: number; y: number }): Box => ({ x: r.x_mm + by.x, y: r.y_mm + by.y, w: r.width_mm, h: r.height_mm });
