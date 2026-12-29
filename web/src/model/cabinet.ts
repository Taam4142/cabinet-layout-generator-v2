/**
 * The cabinet a panel is built into: what counts as one, and what can be wrong with it (pure).
 * It is optional. Nothing that draws or counts the panel reads it, so a layout gives the same files with and without one.
 */
import { hasNumbers, isObject } from "./json";
import type { Cabinet, CabinetPictures, CabinetView } from "./types";

const VIEWS: readonly CabinetView[] = ["front", "door2", "inner", "left", "right"];
const TYPES: readonly string[] = ["floor", "wall", "pole"] satisfies Cabinet["type"][];
const RECT = ["x_mm", "y_mm", "width_mm", "height_mm"];
const SIZE = ["width_mm", "height_mm", "depth_mm"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Path data and nothing else. The pictures come from files, the database and share links, and go into a drawing. */
const PATH = /^[MLHVCQAZmlhvcqaz\d\s.,+-]*$/;

const each = (v: unknown, good: (item: unknown) => boolean): boolean => Array.isArray(v) && v.every(good);

/** What is missing in the `cabinet` of a layout, or null. Only damage: a cabinet with a wrong size is none. */
export function cabinetDamage(c: unknown): string | null {
  const d = isObject(c) ? c.drawing : null;
  if (!isObject(d) || !isObject(d.geometry) || !["brand", "series", "model"].every((k) => typeof d[k] === "string")
    || !UUID.test(String(d.id)) || !TYPES.includes(String(d.type))) return "cabinet";
  const { body, views, panel, nuts, side_area, drawn } = d.geometry;
  if (!hasNumbers(d, SIZE) || !hasNumbers(body, SIZE)) return "cabinet size";
  if (!isObject(views) || !Object.values(views).every((v) => hasNumbers(v, RECT))) return "cabinet views";
  if (!hasNumbers(panel, RECT)) return "cabinet panel";
  if (!each(nuts, (n) => hasNumbers(n, ["x_mm", "y_mm", "d_mm"]))) return "cabinet nuts";
  if (side_area !== undefined && !hasNumbers(side_area, RECT)) return "cabinet side";
  if (drawn !== undefined && !each(drawn, (p) => hasNumbers(p, ["qty"]) && isObject(p) && typeof p.description === "string")) return "cabinet parts";
  return null;
}

/** Sizes that can't be drawn, in words for people. */
export function cabinetProblems(c: Cabinet): string[] {
  const name = `the cabinet ${c.model || "without a name"}`;
  const size = (what: string, ...mm: number[]) => (mm.every((n) => n > 0) ? [] : [`${what} is ${mm.join(" × ")} mm`]);
  const { body, views, panel } = c.geometry;
  return [
    ...size(name, c.width_mm, c.height_mm, c.depth_mm),
    ...size(`the drawing of ${name}`, body.width_mm, body.height_mm, body.depth_mm),
    ...size(`the panel of ${name}`, panel.width_mm, panel.height_mm),
    ...VIEWS.flatMap((v) => { const r = views[v]; return r ? size(`a view of ${name}`, r.width_mm, r.height_mm) : []; }),
  ];
}

/** The pictures out of a file or a database; null = there are none, or something else than lines is in them. */
export function readPictures(x: unknown): CabinetPictures | null {
  if (!isObject(x)) return null;
  const views = VIEWS.filter((v) => x[v] !== undefined);
  if (!views.length || !views.every((v) => typeof x[v] === "string" && PATH.test(x[v]))) return null;
  return Object.fromEntries(views.map((v) => [v, x[v]]));
}
