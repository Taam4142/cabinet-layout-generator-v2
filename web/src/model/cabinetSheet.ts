/**
 * The sheet with the cabinet (pure): its views, the scale, and where everything is on the paper. Whoever draws it does
 * only what this says, so the scale and the places can't differ between two files.
 */
import { VIEWS, bodyIn } from "./cabinet";
import { panelPlace, type PanelSize, type PlateIn } from "./cabinetPanel";
import { around } from "./cabinetLines";
import { bothViews, isSide, SIDES, type Side, type SideAreas } from "./cabinetSides";
import { drawnCovers, type SideRoom } from "./covers";
import { lettersHigh } from "./doorLetters";
import type { Box } from "./geometry";
import { A3_AREA, widthEm, type SheetLine, type SheetText } from "./sheet";
import { columnsOf, hasThai, scaled, specBlock, SPEC_MM } from "./specLines";
import type { Cabinet, CabinetView, LayoutCabinet } from "./types";

/** 1:n, only these (engineer, 2026-12-28)… */
const SCALES = [2, 5, 8, 10, 15, 20];

/** …the largest that fits. What is too big for all of them gets 1:50, 1:100 and so on. */
export function sheetScale(fits: (n: number) => boolean): number {
  let n = SCALES.find(fits) ?? 50;
  while (n >= 50 && n < 1e6 && !fits(n)) n *= 2;
  return n;
}

export const VIEW_TITLE: Record<CabinetView, string> = {
  front: "FRONT VIEW", door2: "INNER VIEW", inner: "PLATE VIEW", left: "SIDE VIEW", right: "SIDE VIEW",
};

/** The sides that have a fan or a filter. */
export const coveredSides = (c: LayoutCabinet): Side[] => SIDES.filter((s) => drawnCovers(c).some((o) => o.side === s));
/** The sides on the sheet: those, or one empty side, as the maker drew it. */
export function sheetSides(c: LayoutCabinet): Side[] {
  const sides = coveredSides(c), { left, right } = c.drawing.geometry.views;
  return sides.length ? sides : [left && !right ? "left" : "right"];
}
/** …and then people have to know which side it is. */
export const sideTitle = (side: Side): string => `${VIEW_TITLE[side]}, ${side.toUpperCase()}`;

/** How far a view reaches, from the top left corner of the cabinet itself: that, what the maker drew, and inside the panel of the layout. */
export function extent(view: CabinetView, cabinet: Cabinet, panel: PanelSize): { left: number; right: number; top: number; bottom: number } {
  const { views, body } = cabinet.geometry;
  const parts = [{ x_mm: 0, y_mm: 0, ...bodyIn(view, body) }, views[view], view === "inner" ? { ...panelPlace(panel, cabinet), ...panel } : undefined]
    .filter((r) => r !== undefined);
  const xs = parts.flatMap((r) => [r.x_mm, r.x_mm + r.width_mm]), ys = parts.flatMap((r) => [r.y_mm, r.y_mm + r.height_mm]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** mm on A3, as in the engineer's design. A4 has all of it smaller, like the frame. */
const LEFT = 14, BELOW = 18; // room for the sizes and the titles
const GAP = 34, SMALLEST_GAP = 6; // between two views
const TITLE_AT = 17, TITLE_EM = 4.2;
const SIZE_AT = 8, SIZE_EM = 3.2, SIZE_LINE = 0.13;
const NOTE_AT = 6, NOTE_EM = 2.8;
const AIR = 6; // between the views and the spec lines

export interface CabinetSheet {
  /** 1:n */
  n: number;
  /** Where the top left corner of the cabinet itself is on the paper, in each view. */
  views: { view: CabinetView; x: number; y: number }[];
  /** The sizes, the titles and the spec lines. */
  lines: SheetLine[];
  texts: SheetText[];
  /** All of it. */
  box: Box;
}

/**
 * `area` = the room for it on the paper, `k` = how large the paper is compared with A3, `note` = a line under the inside.
 * Front, second door if there is one, inside, and the sides. A view that the maker didn't draw is a plain outline.
 * The spec lines stand in the lower right corner, and no view covers them: all the views are above them, or all of them beside them,
 * wherever they can be larger. They only leave their usual place if they have to.
 */
export function cabinetSheet(layout: LayoutCabinet, panel: PanelSize, area: Box, k: number, note = ""): CabinetSheet {
  const { geometry } = layout.drawing, { body } = geometry, views = bothViews(geometry), cabinet = { ...layout.drawing, geometry: { ...geometry, views } };
  const sides = sheetSides(layout), named = coveredSides(layout).length > 0, last = sides[sides.length - 1];
  const shown = VIEWS.filter((v) => v === "front" || v === "inner" || (v === "door2" && views.door2) || (isSide(v) && sides.includes(v)))
    .map((view) => ({ view, title: isSide(view) && named ? sideTitle(view) : VIEW_TITLE[view], own: bodyIn(view, body), ...extent(view, cabinet, panel) }));
  const top = Math.min(...shown.map((s) => s.top)), bottom = Math.max(...shown.map((s) => s.bottom)), gaps = shown.length - 1;

  /** From the middle of the cabinet to both ends of a view, on the paper. Its title can be wider than the view. */
  const reach = ({ view, title, own, left, right }: (typeof shown)[number], n: number) => {
    const mid = own.width_mm / 2, half = (widthEm(title) * TITLE_EM * k) / 2;
    return { left: Math.max((mid - left) / n + (view === "front" ? LEFT * k : 0), half), right: Math.max((right - mid) / n, half) };
  };
  const wide = (n: number) => shown.map((s) => reach(s, n)).reduce((sum, r) => sum + r.left + r.right, 0);
  const columns = columnsOf(layout), spec = specBlock(columns, scaled(SPEC_MM, k));
  const rooms = spec ? [{ ...area, h: area.h - spec.h - AIR * k }, { ...area, w: area.w - spec.w - AIR * k }] : [area];
  const scales = rooms.map((r) => sheetScale((m) => wide(m) + gaps * SMALLEST_GAP * k <= r.w && (bottom - top) / m + BELOW * k <= r.h));
  const n = Math.min(...scales), room = rooms[scales.indexOf(n)];

  const gap = Math.max(SMALLEST_GAP * k, Math.min(GAP * k, (room.w - 10 * k - wide(n)) / gaps));
  const w = wide(n) + gaps * gap, h = (bottom - top) / n + BELOW * k;
  const x0 = Math.min(area.x + (area.w - w) / 2, room.x + room.w - w);
  const y0 = Math.min(area.y + Math.max(0, (area.h - (BELOW + 8) * k - (bottom - top) / n) / 2), Math.max(area.y, room.y + room.h - h));
  const y = y0 - top / n, under = y + bottom / n;

  const sheet: CabinetSheet = { n, views: [], lines: [], texts: [], box: { x: x0, y: y0, w, h: under + BELOW * k - y0 } };
  /** One size: `a` and `b` are its ends, `from` the edge of the cabinet, `at` the line with the number. */
  const size = (mm: number, a: number, b: number, from: number, at: number, upright = false) => {
    const out = at > from ? k : -k;
    const line = (p1: number, q1: number, p2: number, q2: number) =>
      sheet.lines.push(upright ? { x1: q1, y1: p1, x2: q2, y2: p2, w: SIZE_LINE } : { x1: p1, y1: q1, x2: p2, y2: q2, w: SIZE_LINE });
    line(a, at, b, at);
    for (const p of [a, b]) {
      line(p, from + out, p, at + 1.5 * out);
      line(p - 0.9 * k, at + 0.9 * k, p + 0.9 * k, at - 0.9 * k);
    }
    const mid = (a + b) / 2, above = at - 1.12 * k, text = String(+mm.toFixed(1));
    sheet.texts.push(upright ? { x: above, y: mid, text, h: SIZE_EM * k, anchor: "middle", turn: -90 } : { x: mid, y: above, text, h: SIZE_EM * k, anchor: "middle" });
  };

  let end = x0;
  for (const s of shown) {
    const r = reach(s, n), mid = end + r.left, x = mid - s.own.width_mm / 2 / n, right = x + s.own.width_mm / n, foot = y + body.height_mm / n;
    sheet.views.push({ view: s.view, x, y });
    sheet.texts.push({ x: mid, y: under + TITLE_AT * k, text: s.title, h: TITLE_EM * k, anchor: "middle", bold: true });
    if (s.view === "front") size(body.height_mm, y, foot, x, x + s.left / n - SIZE_AT * k, true);
    if (s.view === "front" || s.view === last) size(s.own.width_mm, x, right, foot, under + SIZE_AT * k);
    if (s.view === "inner" && note) {
      const wideEnough = r.left + r.right + 2 * (gap - 2 * k);
      sheet.texts.push({ x: mid, y: under + NOTE_AT * k, text: note, h: Math.min(NOTE_EM * k, wideEnough / widthEm(note)), anchor: "middle" });
    }
    end = mid + r.right + gap;
  }
  if (spec) {
    const corner = { x: area.x + area.w - spec.w, y: area.y + area.h - spec.h };
    for (const t of spec.texts) sheet.texts.push({ x: corner.x + t.x, y: corner.y + t.y, text: t.text, h: t.em, anchor: "start", ...(hasThai(columns) && { thai: true }) });
    sheet.box = around([sheet.box, { ...corner, w: spec.w, h: spec.h }]);
  }
  return sheet;
}

/** 1:n on A3. Letters that belong to the drawing are as large as they have to be there. */
export const scaleOnA3 = ({ cabinet, plate }: PlateIn): number => cabinetSheet(cabinet, plate, A3_AREA, 1).n;
/** What a fan or a filter needs to find its place. */
export const sideRoom = (layout: PlateIn, areas: SideAreas): SideRoom => ({ areas, air: lettersHigh(scaleOnA3(layout)) });
