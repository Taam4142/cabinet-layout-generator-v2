/**
 * The cabinet on the screen (pure): the views of the sheet, and both sides. Where they stand depends on the window: beside
 * each other, or in rows on a phone. The drawing is in mm; titles and sizes are in px and stay as large when somebody
 * zooms in. All px are those of the engineer's design.
 */
import { VIEWS, bodyIn } from "../model/cabinet";
import { areaOf, mirrorLine, readLines } from "../model/cabinetLines";
import { withOptions, type Movable } from "../model/cabinetOptions";
import type { PlateIn } from "../model/cabinetPanel";
import { extent, scaleOnA3, sheetSide, VIEW_TITLE } from "../model/cabinetSheet";
import { rect } from "../model/cabinetSymbols";
import type { Box, Point, Size } from "../model/geometry";
import { libItemSize } from "../model/resolve";
import { widthEm } from "../model/sheet";
import type { CabinetGeometry, CabinetPictures, CabinetView, LayoutModel, Library } from "../model/types";
import { drawnViews, type DrawnView } from "./cabinetPages";
import { svgUrl } from "./embedSvg";
import { painter, renderPlateBody } from "./toSvg";

/** What somebody wants to see. `door2` only where there is a second door. */
export type Show = "all" | "front" | "door2" | "inner" | "sides";

export interface ScreenView extends DrawnView {
  title: string;
  /** The cabinet itself. */
  own: Size;
  /** All of it, from the top left corner of the cabinet itself. */
  reach: ReturnType<typeof extent>;
  /** The white area behind its lines. */
  ground: string;
  /** The side that is not on the sheet. */
  pale: boolean;
  /** What people can move in it. */
  movable: Movable[];
  /** 1:n, the scale of the A3 sheet. Letters that are part of the drawing are as large as there. */
  n: number;
}

const isSide = (v: CabinetView) => v === "left" || v === "right";

/** The maker draws one side only, or both when they differ. The missing one is the mirror image. */
function bothSides({ views, body: { depth_mm } }: CabinetGeometry, pictures: CabinetPictures): { views: CabinetGeometry["views"]; pictures: CabinetPictures } {
  if (!!views.left === !!views.right) return { views, pictures };
  const [own, other] = views.left ? ["left", "right"] as const : ["right", "left"] as const, box = views[own]!;
  const lines = readLines(pictures[own] ?? "").map((l) => mirrorLine(l.d, depth_mm)).join("");
  return {
    views: { ...views, [other]: { ...box, x_mm: depth_mm - box.x_mm - box.width_mm } },
    pictures: lines ? { ...pictures, [other]: lines } : pictures, // can't be read: a plain outline then
  };
}

export function screenViews(layout: PlateIn, drawn: CabinetPictures, show: Show): ScreenView[] {
  const chosen = withOptions(layout, drawn), { drawing } = chosen.model.cabinet, printed = sheetSide(drawing.geometry.views);
  const { views, pictures } = bothSides(drawing.geometry, chosen.pictures), cabinet = { ...drawing, geometry: { ...drawing.geometry, views } };
  const wanted = VIEWS.filter((v) => (v !== "door2" || views.door2) && (show === "all" || show === v || (show === "sides" && isSide(v))));
  const n = scaleOnA3(drawing, layout.plate);
  return drawnViews(layout, pictures, chosen.inFront, { n, views: wanted.map((view) => ({ view, x: 0, y: 0 })) }).map((v) => {
    const own = bodyIn(v.view, cabinet.geometry.body);
    return {
      ...v, n, own: { w: own.width_mm, h: own.height_mm }, reach: extent(v.view, cabinet, layout.plate), pale: isSide(v.view) && v.view !== printed,
      title: VIEW_TITLE[v.view] + (isSide(v.view) ? `, ${v.view.toUpperCase()}` : ""),
      ground: areaOf(readLines(pictures[v.view] ?? "")) || rect(0, 0, own.width_mm, own.height_mm),
      movable: v.view === "front" ? chosen.movable : [],
    };
  });
}

const TITLE_EM = 12, SIZE_EM = 11.5, NOTE_EM = 11;
const TITLE_AT = 50, NOTE_AT = 66, SIZE_AT = 26, HEIGHT_AT = 20; // from the view
const FOOT = 54, HEIGHT_ROOM = 38; // what they need under a view, and left of the front
const GAP = 44, ROW_GAP = 18;
const WORTH_A_ROW = 1.2; // so many times as large, else the row before stays: people know the views beside each other

export interface Arrangement extends Box {
  /** px per mm where all of it is in sight. */
  scale: number;
  /** The top left corner of the cabinet itself in each view, in mm. */
  places: Point[];
}

/** The views in a window with so much room (px), as large as they can be: in one row, or in more where that is a lot larger. */
export function arrange(views: readonly ScreenView[], room: Size): Arrangement {
  if (!views.length) return { x: 0, y: 0, w: 0, h: 0, scale: 1, places: [] };
  const top = Math.min(...views.map((v) => v.reach.top)), high = Math.max(...views.map((v) => v.reach.bottom)) - top;
  const foot = views.some((v) => v.pale) ? FOOT + NOTE_AT - TITLE_AT : FOOT, gap = Math.min(GAP, room.w / 22);

  /** From the middle of the cabinet to both ends of a view, in px. Its title can be wider than the view. */
  const sides = ({ view, own, reach, title }: ScreenView, k: number) => {
    const mid = own.w / 2, text = (widthEm(title) * TITLE_EM) / 2;
    return { left: Math.max((mid - reach.left) * k + (view === "front" ? HEIGHT_ROOM : 0), text), right: Math.max((reach.right - mid) * k, text) };
  };
  const together = views.reduce<ScreenView[][]>((all, v) => { // the two sides are one pair
    if (v.view === "right" && all[all.length - 1]?.[0].view === "left") all[all.length - 1].push(v);
    else all.push([v]);
    return all;
  }, []);
  /** Rows, filled one after the other. `mids` = where the middles of its views are. */
  const rowsAt = (k: number) => {
    const rows: { w: number; mids: number[] }[] = [];
    for (const pair of together) {
      const parts = pair.map((v) => sides(v, k)), wide = parts.reduce((sum, p) => sum + gap + p.left + p.right, 0);
      if (!rows.length || rows[rows.length - 1].w + wide > room.w) rows.push({ w: -gap, mids: [] });
      const row = rows[rows.length - 1];
      for (const { left, right } of parts) { row.mids.push(row.w + gap + left); row.w += gap + left + right; }
    }
    return rows;
  };
  const height = (rows: number, k: number) => rows * (high * k + foot) + (rows - 1) * ROW_GAP;
  /** The largest scale with no more rows than that. */
  const best = (most: number) => {
    const fits = (k: number) => { const rows = rowsAt(k); return rows.length <= most && rows.every((r) => r.w <= room.w) && height(rows.length, k) <= room.h; };
    let k = 0;
    for (let step = 64; step > 1e-5; step /= 2) if (fits(k + step)) k += step;
    return k;
  };
  let k = best(1);
  for (let most = 2; most <= together.length; most++) { const more = best(most); if (more > WORTH_A_ROW * k) k = more; }
  if (!k) k = 0.01; // a window without room for anything

  const rows = rowsAt(k), w = Math.max(...rows.map((r) => r.w)), places: Point[] = [];
  rows.forEach((r, i) => {
    for (const mid of r.mids) places.push({ x: ((w - r.w) / 2 + mid) / k - views[places.length].own.w / 2, y: (i * (high * k + foot + ROW_GAP)) / k - top });
  });
  return { x: 0, y: 0, w: w / k, h: height(rows.length, k) / k, scale: k, places };
}

export interface ScreenText { x: number; y: number; text: string; em: number; bold?: boolean; turn?: number; pale?: boolean }

/** Titles and sizes at `now` px per mm, in px from the zero point of the drawing. The same three sizes as on the sheet. */
export function signs(views: readonly ScreenView[], { scale, places }: Arrangement, now: number): { lines: string; texts: ScreenText[] } {
  const q = Math.min(1, now / scale); // they shrink with a drawing that is smaller than the window, else they would cover each other
  const texts: ScreenText[] = [], parts: string[] = [], px = (v: number) => +v.toFixed(1), bottom = Math.max(...views.map((v) => v.reach.bottom));
  /** One size: `a` and `b` are its ends, `from` the edge of the cabinet, `at` the line with the number. */
  const size = (mm: number, a: number, b: number, from: number, at: number, upright = false) => {
    const out = at > from ? q : -q, place = (p: number, r: number) => (upright ? `${px(r)} ${px(p)}` : `${px(p)} ${px(r)}`);
    parts.push(`M${place(a, at)}L${place(b, at)}`);
    for (const p of [a, b]) parts.push(`M${place(p, from + 3 * out)}L${place(p, at + 5 * out)}`, `M${place(p - 3.4 * q, at + 3.4 * q)}L${place(p + 3.4 * q, at - 3.4 * q)}`);
    const mid = (a + b) / 2, above = at - 4 * q, text = String(+mm.toFixed(1)), em = SIZE_EM * q;
    texts.push(upright ? { x: above, y: mid, text, em, turn: -90 } : { x: mid, y: above, text, em });
  };
  views.forEach(({ view, own, reach, title, pale }, i) => {
    const x = places[i].x * now, y = places[i].y * now, mid = x + (own.w / 2) * now, foot = y + own.h * now, under = y + bottom * now;
    texts.push({ x: mid, y: under + TITLE_AT * q, text: title, em: TITLE_EM * q, bold: true, pale });
    if (pale) texts.push({ x: mid, y: under + NOTE_AT * q, text: "Not printed", em: NOTE_EM * q, pale });
    if (view === "front") size(own.h, y, foot, x, x + reach.left * now - HEIGHT_AT * q, true);
    if (view === "front" || (isSide(view) && !pale)) size(own.w, x, x + own.w * now, foot, under + SIZE_AT * q);
  });
  return { lines: parts.join(""), texts };
}

/** Where a thing comes to lie that somebody drags to `y`, at so many px per mm: in steps of 5 mm, on the door, and its usual
 *  place holds it. */
export function dragTo({ usual, from, to }: Movable, y: number, pxPerMm: number): number {
  if (Math.abs(y - usual) * pxPerMm < 6) return usual;
  return Math.min(Math.floor(to), Math.max(Math.ceil(from), Math.round(y / 5) * 5));
}

/** How many times as thick as on a sheet the lines of the panel are at so many px per mm: about 0.7 px, always. In steps, so
 *  that a small zoom doesn't need a new picture. */
export const boldAt = (pxPerMm: number): number => 1.75 / 2 ** (Math.round(2 * Math.log2(pxPerMm)) / 2);

/** So far beside the plate the picture goes on: something can stand over its edge. */
const AIR = 1000;

/** The panel, as a picture on its own: it has drawings out of files in it, and in a picture nothing can run. */
export function panelPicture(model: LayoutModel, library: Library, covered: readonly Box[], bold: number): Box & { url: string } {
  const box = { x: -AIR, y: -AIR, w: model.plate.width_mm + 2 * AIR, h: model.plate.height_mm + 2 * AIR };
  return picture(box, renderPlateBody(model, library, { tags: false, margins: false, bold, covered }));
}

/** The same for a part of the library on a door. From its top left corner, with a little room for the line around it. */
export function partPicture(library: Library, lib_key: string, bold: number): Box & { url: string } {
  const { w, h } = libItemSize(library[lib_key]), paint = painter(library, "pt", { bold }), body = paint.part(lib_key, { x: 0, y: 0 });
  return picture({ x: -1, y: -1, w: w + 2, h: h + 2 }, paint.defs() + body);
}

const picture = (box: Box, body: string): Box & { url: string } => ({
  ...box,
  url: svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${box.w}" height="${box.h}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" font-family="Arial, Helvetica, sans-serif">${body}</svg>`),
});
