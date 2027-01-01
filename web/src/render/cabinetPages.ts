/**
 * The panel in its cabinet, as two sheets: first the cabinet with the panel inside, then the panel alone, large. Both have
 * an exact standard scale, which the SCALE cell shows, so people can measure on them. (page.ts, the panel without its
 * cabinet, fills the paper: NOT TO SCALE.)
 */
import { bodyIn } from "../model/cabinet";
import { cutOut, linesOutside, readLines } from "../model/cabinetLines";
import { withOptions, type WithOptions } from "../model/cabinetOptions";
import { nutsBehind, panelPlace, type InCabinet, type PlateIn } from "../model/cabinetPanel";
import { cabinetSheet, coveredSides, sheetScale, type CabinetSheet } from "../model/cabinetSheet";
import { isSide, sideAreas, withSides } from "../model/cabinetSides";
import { rect } from "../model/cabinetSymbols";
import { doorUnconfirmed, sizeUnconfirmed } from "../model/confirm";
import { glassOf } from "../model/doorHoles";
import type { Box } from "../model/geometry";
import { usedKeys } from "../model/resolve";
import { sheetSpec } from "../model/sheet";
import type { CabinetPictures, CabinetView, LayoutModel, Library, ProjectMeta } from "../model/types";
import { esc } from "../model/xml";
import { coverPieces, doorPieces, inOrder, overPanel, type DoorPiece, type DoorPieces, type DoorText } from "./doorDrawing";
import { frameSvg, PAPER_MM, svgOpen, type Paper } from "./page";
import { paperTags } from "./paperTags";
import { contentHeight, contentLeft, contentWidth, painter, renderPlateBody, renderToSvg, unconfirmedNote } from "./toSvg";

/** mm on the paper. What the maker drew on a side are far more lines than in the other views. */
const CABINET_LINE = 0.16, SIDE_LINE = 0.12;

export interface CabinetPages {
  /** the cabinet, the panel */
  svgs: [string, string];
  /** their scales, 1:n */
  scales: [number, number];
  pageW: number;
  pageH: number;
}

/** What somebody typed for SHEET stays, on both pages. */
export const numbered = (p: ProjectMeta, text: string): ProjectMeta => (p.sheet_no?.trim() ? p : { ...p, sheet_no: text });

export const remarkOf = ({ cabinet: { drawing: { brand, model } } }: InCabinet): string => `CABINET DRAWING: ${[brand.toUpperCase(), model].filter(Boolean).join(" ")}`;

/** The cabinet as this project has it, with the sides that its sheet needs: a fan can be on the one that the maker didn't draw. */
export function onSheet(layout: InCabinet, drawn: CabinetPictures): WithOptions {
  const done = withOptions(layout, drawn), { cabinet } = done.model;
  return { ...done, pictures: withSides(done.pictures, cabinet.drawing.geometry, coveredSides(cabinet)) };
}

export const sheetOf = (model: InCabinet, library: Library, area: Box, k: number): CabinetSheet =>
  cabinetSheet(model.cabinet, model.plate, area, k, [...usedKeys(model)].some((key) => sizeUnconfirmed(library[key])) || model.cabinet.parts?.some(doorUnconfirmed) ? unconfirmedNote(nutsBehind(model)) : "");

/** The nuts that are behind this panel. Outside of it is no place for them when the panel is drawn alone. */
export const nutsOnPanel = (model: LayoutModel) => nutsBehind(model)
  .filter(({ x_mm, y_mm }) => x_mm > 0 && y_mm > 0 && x_mm < model.plate.width_mm && y_mm < model.plate.height_mm);

/** The sizes beside the plate may use 3 of the 10 mm of air on each side of the area: a plate keeps the scale it had without them. */
export const panelScale = (model: LayoutModel, library: Library, area: Box): number =>
  sheetScale((n) => contentWidth(model, n) / n <= area.w + 6 && contentHeight(model, library, n) / n <= area.h + 6);

/** The name of a thing in front of the panel, in its middle: capitals of 0.8 mm on the paper, if they fit. */
const inFrontText = (text: string, { x, y, w, h }: Box, n: number) => {
  const em = +Math.min(0.75 * h, Math.max(16, 1.12 * n)).toFixed(2);
  return { text, x: x + w / 2, y: +(y + h / 2 + 0.358 * em).toFixed(2), em };
};

/** One view of the first sheet, before anybody draws it: here as SVG, in cabinetDxf.ts for the DXF, in cabinetScreen.ts for the screen. */
export interface DrawnView {
  view: CabinetView;
  /** The top left corner of the cabinet itself on the paper. All the rest is in mm from there. */
  x: number; y: number;
  lines: string;
  /** Inside: where the panel is, and what hides a part of it (from the corner of the panel). */
  panel?: { x: number; y: number; covered: Box[] };
  /** In front of all that, one after the other. Each hides what is behind its area. */
  front: { area: Box; lines: string; name?: ReturnType<typeof inFrontText> }[];
}

/** Inside, the panel of this layout takes the place of the maker's own one, and nothing of the cabinet is drawn behind it. */
export function drawnViews(model: PlateIn, pictures: CabinetPictures, inFront: WithOptions["inFront"], { n, views }: Pick<CabinetSheet, "n" | "views">): DrawnView[] {
  const { drawing } = model.cabinet, { body, panel } = drawing.geometry, { x_mm, y_mm } = panelPlace(model.plate, drawing);
  const own = { x: panel.x_mm, y: panel.y_mm, w: panel.width_mm, h: panel.height_mm }, place = { x: x_mm, y: y_mm, w: model.plate.width_mm, h: model.plate.height_mm };
  return views.map(({ view, x, y }) => {
    const { width_mm: w, height_mm: h } = bodyIn(view, body), lines = pictures[view] ?? rect(0, 0, w, h);
    const front = (inFront[view] ?? []).map(({ text, ...f }) => ({ ...f, ...(text && { name: inFrontText(text, f.area, n) }) }));
    if (view !== "inner") return { view, x, y, lines, front };
    const covered = front.map(({ area: a }) => ({ ...a, x: a.x - x_mm, y: a.y - y_mm }));
    return { view, x, y, lines: cutOut(linesOutside(lines, own), place), panel: { x: x_mm, y: y_mm, covered }, front };
  });
}

/** What is on the doors and on the sides. Without it nobody looks for a glass, or for the room on a side. */
export const doorsOnPaper = ({ cabinet }: PlateIn, library: Library, pictures: CabinetPictures, mm: number): DoorPieces => ({
  ...(cabinet.parts && doorPieces(cabinet, library, glassOf(readLines(pictures.front ?? ""), cabinet.drawing.geometry.body), mm)),
  ...(coveredSides(cabinet).length && coverPieces(cabinet, sideAreas(cabinet.drawing.geometry, pictures), mm)),
});

/** The views of the cabinet, with their sizes and titles. `k` = how large the paper is compared with A3. */
function cabinetBody(model: InCabinet, library: Library, pictures: CabinetPictures, inFront: WithOptions["inFront"], sheet: CabinetSheet, k: number): string {
  const { n } = sheet, door = doorsOnPaper(model, library, pictures, n * k), paint = painter(library, "door", { n });
  const views = drawnViews(model, pictures, inFront, sheet).map(({ view, x, y, lines, panel, front }) => {
    const draw = (d: string, line = CABINET_LINE) => `<path d="${d}" fill="none" stroke="#111" stroke-width="${+(line * n).toFixed(3)}" stroke-linejoin="round"/>`;
    const hide = (a: Box) => `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#fff"/>`;
    const words = (t: DoorText) => `<text x="${t.x}" y="${+t.y.toFixed(2)}" font-size="${+t.em.toFixed(2)}" text-anchor="middle"${t.bold ? ` font-weight="bold"` : ""} data-layer="TEXT">${esc(t.text)}</text>`;
    const piece = ({ area, lines: d, lib_key, red }: DoorPiece) => (red ? paint.red(red) : hide(area) + (d && draw(d)) + (lib_key ? paint.part(lib_key, area) : ""));
    return `<g transform="translate(${x} ${y}) scale(${1 / n})">`
      + draw(lines, isSide(view) ? SIDE_LINE : CABINET_LINE)
      + (panel ? `<g transform="translate(${panel.x} ${panel.y})">${renderPlateBody(model, library, { tags: false, margins: false, n, nuts: nutsBehind(model), covered: [...panel.covered, ...overPanel(door, panel)] })}</g>` : "")
      + front.map(({ area, lines: d, name: t }) => hide(area) + draw(d)
        + (t ? `<text x="${t.x}" y="${t.y}" font-size="${t.em}" text-anchor="middle" data-layer="TEXT">${t.text}</text>` : "")).join("")
      + inOrder(door[view]).map((p) => ("area" in p ? piece(p) : words(p))).join("")
      + `</g>`;
  });
  return paint.defs() + views.join("") + frameSvg(sheet.lines, sheet.texts);
}

/** Both sheets, with frame and title block. */
export function composeCabinetPages(layout: InCabinet, library: Library, drawn: CabinetPictures, paper: Paper): CabinetPages {
  const { model, pictures, inFront } = onSheet(layout, drawn);
  const { h: pageW, w: pageH } = PAPER_MM[paper]; // landscape, house style
  const { project } = model;
  const { drawArea } = sheetSpec(pageW, pageH, project, "");
  const page = (no: string, n: number, remark: string, body: string) => {
    const frame = sheetSpec(pageW, pageH, numbered(project, no), `1:${n}`, remark);
    return [svgOpen(pageW, pageH), frameSvg(frame.lines, frame.texts), body, `</svg>`].join("");
  };

  const k = pageW / PAPER_MM.A3.h, first = sheetOf(model, library, drawArea, k);
  const n = panelScale(model, library, drawArea);
  const x = drawArea.x + (drawArea.w - contentWidth(model, n) / n) / 2 + contentLeft(n) / n;
  const y = drawArea.y + (drawArea.h - contentHeight(model, library, n) / n) / 2;
  const panel = renderPlateBody(model, library, { tags: false, n, nuts: nutsOnPanel(model) }) + paperTags(model, library, 1 / n);
  return {
    svgs: [
      page("1 OF 2", first.n, remarkOf(model), cabinetBody(model, library, pictures, inFront, first, k)),
      page("2 OF 2", n, "", `<g transform="translate(${x} ${y}) scale(${1 / n})">${panel}</g>`),
    ],
    scales: [first.n, n], pageW, pageH,
  };
}

/** The same two drawings in real mm, without frame and title block. Their texts are as large as on the A3 sheets. */
export function cabinetSvgs(layout: InCabinet, library: Library, drawn: CabinetPictures): [string, string] {
  const { model, pictures, inFront } = onSheet(layout, drawn);
  const { drawArea } = sheetSpec(PAPER_MM.A3.h, PAPER_MM.A3.w, model.project, "");
  const sheet = sheetOf(model, library, drawArea, 1), { n, box } = sheet, edge = 2;
  const w = +((box.w + 2 * edge) * n).toFixed(2), h = +((box.h + 2 * edge) * n).toFixed(2);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif">`
      + `<g transform="scale(${n}) translate(${edge - box.x} ${edge - box.y})">${cabinetBody(model, library, pictures, inFront, sheet, 1)}</g></svg>`,
    renderToSvg(model, library, { n: panelScale(model, library, drawArea), nuts: nutsOnPanel(model) }),
  ];
}
