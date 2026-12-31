/**
 * The panel in its cabinet, as two sheets: first the cabinet with the panel inside, then the panel alone, large. Both have
 * an exact standard scale, which the SCALE cell shows, so people can measure on them. (page.ts, the panel without its
 * cabinet, fills the paper: NOT TO SCALE.)
 */
import { bodyIn } from "../model/cabinet";
import { linesOutside } from "../model/cabinetLines";
import { withOptions, type WithOptions } from "../model/cabinetOptions";
import { nutsBehind, panelPlace, type InCabinet } from "../model/cabinetPanel";
import { cabinetSheet, sheetScale, type CabinetSheet } from "../model/cabinetSheet";
import { unconfirmedKeys } from "../model/confirm";
import type { Box } from "../model/geometry";
import { sheetSpec } from "../model/sheet";
import type { CabinetPictures, LayoutModel, Library, ProjectMeta } from "../model/types";
import { frameSvg, PAPER_MM, svgOpen, type Paper } from "./page";
import { paperTags } from "./paperTags";
import { contentHeight, contentLeft, contentWidth, renderPlateBody, renderToSvg, unconfirmedNote } from "./toSvg";

/** mm on the paper. A side has far more lines than the other views. */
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
const numbered = (p: ProjectMeta, text: string): ProjectMeta => (p.sheet_no?.trim() ? p : { ...p, sheet_no: text });

const sheetOf = (model: InCabinet, library: Library, area: Box, k: number): CabinetSheet =>
  cabinetSheet(model.cabinet.drawing, model.plate, area, k, unconfirmedKeys(model, library).size > 0 ? unconfirmedNote(nutsBehind(model)) : "");

/** The nuts that are behind this panel. Outside of it is no place for them when the panel is drawn alone. */
const nutsOnPanel = (model: LayoutModel) => nutsBehind(model)
  .filter(({ x_mm, y_mm }) => x_mm > 0 && y_mm > 0 && x_mm < model.plate.width_mm && y_mm < model.plate.height_mm);

/** The sizes beside the plate may use 3 of the 10 mm of air on each side of the area: a plate keeps the scale it had without them. */
const panelScale = (model: LayoutModel, library: Library, area: Box): number =>
  sheetScale((n) => contentWidth(model, n) / n <= area.w + 6 && contentHeight(model, library, n) / n <= area.h + 6);

/** The name of a thing in front of the panel, in its middle: capitals of 0.8 mm on the paper, if they fit. */
const inFrontText = (text: string, { x, y, w, h }: Box, n: number): string => {
  const em = +Math.min(0.75 * h, Math.max(16, 1.12 * n)).toFixed(2);
  return `<text x="${x + w / 2}" y="${+(y + h / 2 + 0.358 * em).toFixed(2)}" font-size="${em}" text-anchor="middle" data-layer="TEXT">${text}</text>`;
};

/** The views of the cabinet, with their sizes and titles. Inside, the panel of this layout takes the place of the maker's own one. */
function cabinetBody(model: InCabinet, library: Library, pictures: CabinetPictures, inFront: WithOptions["inFront"], sheet: CabinetSheet): string {
  const { n } = sheet, { drawing } = model.cabinet, { body, panel } = drawing.geometry, at = panelPlace(model.plate, drawing);
  const own = { x: panel.x_mm, y: panel.y_mm, w: panel.width_mm, h: panel.height_mm };
  const views = sheet.views.map(({ view, x, y }) => {
    const { width_mm: w, height_mm: h } = bodyIn(view, body), inside = view === "inner";
    const lines = pictures[view] ?? `M0 0H${w}V${h}H0Z`, line = view === "left" || view === "right" ? SIDE_LINE : CABINET_LINE, front = inFront[view] ?? [];
    const draw = (d: string) => `<path d="${d}" fill="none" stroke="#111" stroke-width="${+(line * n).toFixed(3)}" stroke-linejoin="round"/>`;
    const covered = front.map(({ area: a }) => ({ ...a, x: a.x - at.x_mm, y: a.y - at.y_mm }));
    return `<g transform="translate(${x} ${y}) scale(${1 / n})">`
      + draw(inside ? linesOutside(lines, own) : lines)
      + (inside ? `<g transform="translate(${at.x_mm} ${at.y_mm})">${renderPlateBody(model, library, { tags: false, margins: false, n, nuts: nutsBehind(model), covered })}</g>` : "")
      + front.map(({ area: a, lines: d, text }) => `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#fff"/>${draw(d)}${text ? inFrontText(text, a, n) : ""}`).join("")
      + `</g>`;
  });
  return views.join("") + frameSvg(sheet.lines, sheet.texts);
}

/** Both sheets, with frame and title block. */
export function composeCabinetPages(layout: InCabinet, library: Library, drawn: CabinetPictures, paper: Paper): CabinetPages {
  const { model, pictures, inFront } = withOptions(layout, drawn);
  const { h: pageW, w: pageH } = PAPER_MM[paper]; // landscape, house style
  const { project } = model, { brand, model: name } = model.cabinet.drawing;
  const { drawArea } = sheetSpec(pageW, pageH, project, "");
  const page = (no: string, n: number, remark: string, body: string) => {
    const frame = sheetSpec(pageW, pageH, numbered(project, no), `1:${n}`, remark);
    return [svgOpen(pageW, pageH), frameSvg(frame.lines, frame.texts), body, `</svg>`].join("");
  };

  const first = sheetOf(model, library, drawArea, pageW / PAPER_MM.A3.h);
  const n = panelScale(model, library, drawArea);
  const x = drawArea.x + (drawArea.w - contentWidth(model, n) / n) / 2 + contentLeft(n) / n;
  const y = drawArea.y + (drawArea.h - contentHeight(model, library, n) / n) / 2;
  const panel = renderPlateBody(model, library, { tags: false, n, nuts: nutsOnPanel(model) }) + paperTags(model, library, 1 / n);
  return {
    svgs: [
      page("1 OF 2", first.n, `CABINET DRAWING: ${[brand.toUpperCase(), name].filter(Boolean).join(" ")}`, cabinetBody(model, library, pictures, inFront, first)),
      page("2 OF 2", n, "", `<g transform="translate(${x} ${y}) scale(${1 / n})">${panel}</g>`),
    ],
    scales: [first.n, n], pageW, pageH,
  };
}

/** The same two drawings in real mm, without frame and title block. Their texts are as large as on the A3 sheets. */
export function cabinetSvgs(layout: InCabinet, library: Library, drawn: CabinetPictures): [string, string] {
  const { model, pictures, inFront } = withOptions(layout, drawn);
  const { drawArea } = sheetSpec(PAPER_MM.A3.h, PAPER_MM.A3.w, model.project, "");
  const sheet = sheetOf(model, library, drawArea, 1), { n, box } = sheet, edge = 2;
  const w = +((box.w + 2 * edge) * n).toFixed(2), h = +((box.h + 2 * edge) * n).toFixed(2);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif">`
      + `<g transform="scale(${n}) translate(${edge - box.x} ${edge - box.y})">${cabinetBody(model, library, pictures, inFront, sheet)}</g></svg>`,
    renderToSvg(model, library, { n: panelScale(model, library, drawArea), nuts: nutsOnPanel(model) }),
  ];
}
