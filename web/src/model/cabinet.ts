/**
 * The cabinet a panel is built into: what counts as one, and what can be wrong with it (pure).
 * It is optional. Nothing that draws the panel reads it, so the files with only the panel are the same with and without one.
 */
import { hasNumbers, isObject } from "./json";
import type { Cabinet, CabinetGeometry, CabinetPictures, CabinetView, Rect } from "./types";

/** In the order in which they stand beside each other. */
export const VIEWS: readonly CabinetView[] = ["front", "door2", "inner", "left", "right"];
/** The engineer's words (2026-12-31), on the screen and on paper. Careful: "Inner" is `door2`, and `inner` is the plate. */
export const VIEW_NAME: Record<CabinetView, string> = { front: "Front", door2: "Inner", inner: "Plate", left: "Left side", right: "Right side" };
const TYPES: readonly string[] = ["floor", "wall", "pole"] satisfies Cabinet["type"][];
const RECT = ["x_mm", "y_mm", "width_mm", "height_mm"];
const SIZE = ["width_mm", "height_mm", "depth_mm"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Path data and nothing else. The pictures come from files, the database and share links, and go into a drawing. */
const PATH = /^[MLHVCQAZmlhvcqaz\d\s.,+-]*$/;

const each = (v: unknown, good: (item: unknown) => boolean): boolean => Array.isArray(v) && v.every(good);

/** These can be there. Then they are numbers. */
const mayHave = (o: Record<string, unknown>, ...keys: string[]): boolean => keys.every((k) => o[k] === undefined || Number.isFinite(o[k]));

/** A part on a door. One of a kind that this app doesn't know is no damage, it is shown as a mistake. */
const doorPart = (p: unknown): boolean => isObject(p) && ["id", "kind", "on", "tag", "text"].every((k) => typeof p[k] === "string")
  && hasNumbers(p, ["x_mm", "y_mm", "width_mm", "height_mm"]) && ["brand", "model", "unit", "colour", "lib_key"].every((k) => p[k] === undefined || typeof p[k] === "string") && mayHave(p, "depth_mm");

/** The same for a fan or a filter. */
const cover = (o: unknown): boolean => isObject(o) && typeof o.side === "string" && hasNumbers(o, ["inch", "y_mm"]) && mayHave(o, "depth_mm");

/** What somebody typed in the parts list, each line by its key. */
export const bomTexts = (bom: unknown): boolean => isObject(bom) && Object.values(bom).every((row) => isObject(row) && Object.values(row).every((t) => typeof t === "string"));

/** What is missing in the `cabinet` of a layout, or null. Only damage: a cabinet with a wrong size is none. */
export function cabinetDamage(c: unknown): string | null {
  const d = isObject(c) ? c.drawing : null;
  if (!isObject(d) || !isObject(d.geometry) || !["brand", "series", "model"].every((k) => typeof d[k] === "string")
    || !UUID.test(String(d.id)) || !TYPES.includes(String(d.type))) return "cabinet";
  const { body, views, panel, nuts, drawn } = d.geometry;
  if (!hasNumbers(d, SIZE) || !hasNumbers(body, SIZE)) return "cabinet size";
  if (!isObject(views) || !Object.values(views).every((v) => hasNumbers(v, RECT))) return "cabinet views";
  if (!hasNumbers(panel, RECT)) return "cabinet panel";
  if (!each(nuts, (n) => hasNumbers(n, ["x_mm", "y_mm", "d_mm"]))) return "cabinet nuts";
  if (drawn !== undefined && !each(drawn, (p) => hasNumbers(p, ["qty"]) && isObject(p) && typeof p.description === "string")) return "cabinet parts";
  if (!mayHave(d.geometry, "steel_mm")) return "steel of the cabinet";
  if (!mayHave(d.geometry, "plate_at_mm") || (isObject(c) && !mayHave(c, "plate_at_mm", "door2_at_mm"))) return "place of the plate in the cabinet";
  if (isObject(c) && c.parts !== undefined && !each(c.parts, doorPart)) return "parts on the doors";
  if (isObject(c) && ![c.fans, c.filters].every((list) => list === undefined || each(list, cover))) return "fans and filters";
  if (isObject(c) && c.lines !== undefined && !each(c.lines, (l) => typeof l === "string")) return "spec lines";
  if (isObject(c) && c.bom !== undefined && !bomTexts(c.bom)) return "texts in the parts list";
  return null;
}

/** Sizes that can't be drawn, in words for people. */
export function cabinetProblems(c: Cabinet): string[] {
  const name = `the cabinet ${c.model || "without a name"}`;
  const size = (what: string, ...mm: number[]) => (mm.every((n) => n > 0) ? [] : [`${what} is ${mm.join(" × ")} mm`]);
  const { body, views, panel, nuts } = c.geometry;
  return [
    ...size(name, c.width_mm, c.height_mm, c.depth_mm),
    ...size(`the drawing of ${name}`, body.width_mm, body.height_mm, body.depth_mm),
    ...size(`the panel of ${name}`, panel.width_mm, panel.height_mm),
    ...size(`a nut of ${name}`, Math.min(...nuts.map((n) => n.d_mm))),
    ...VIEWS.flatMap((v) => { const r = views[v]; return r ? size(`a view of ${name}`, r.width_mm, r.height_mm) : []; }),
  ];
}

/** The cabinet itself in one of its views, without what sticks out. */
export const bodyIn = (view: CabinetView, { width_mm, height_mm, depth_mm }: CabinetGeometry["body"]): Pick<Rect, "width_mm" | "height_mm"> =>
  ({ width_mm: view === "left" || view === "right" ? depth_mm : width_mm, height_mm });

export interface Placed { view: CabinetView; /** where the left edge of the cabinet itself is */ x: number; box: Rect; body: { width_mm: number; height_mm: number } }

/** The views beside each other, `gap` mm apart; the first one starts at 0. The inside is always there: a cabinet without a
 *  drawing of it has a plain outline. */
export function sideBySide({ views, body }: CabinetGeometry, gap: number): Placed[] {
  const out: Placed[] = [];
  let end = 0;
  for (const view of VIEWS) {
    const own = bodyIn(view, body);
    const box = views[view] ?? (view === "inner" ? { x_mm: 0, y_mm: 0, ...own } : null);
    if (!box) continue;
    out.push({ view, x: end - box.x_mm, box, body: own });
    end += box.width_mm + gap;
  }
  return out;
}

/** The pictures out of a file or a database; null = there are none, or something else than lines is in them. */
export function readPictures(x: unknown): CabinetPictures | null {
  if (!isObject(x)) return null;
  const views = VIEWS.filter((v) => x[v] !== undefined);
  if (!views.length || !views.every((v) => typeof x[v] === "string" && PATH.test(x[v]))) return null;
  return Object.fromEntries(views.map((v) => [v, x[v]]));
}
