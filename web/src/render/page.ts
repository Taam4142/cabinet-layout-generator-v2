/**
 * Compose a paper-sized SVG "page" around the plate render, for PDF/PNG export.
 *
 * The page is a real drawing SHEET (AMR template): frame + zone grid + title band
 * (model/sheet.ts), always landscape, with the drawing as big as the sheet's draw
 * area allows. That is no standard scale (1:6.16, say), so nobody should measure on
 * it: the SCALE cell says NOT TO SCALE (engineer, 2026-12-25; a rounded "1:6" gave
 * 97 mm for 100). To measure there is the DXF, its A3 sheet has a standard scale.
 *
 * Everything is in millimetres so the same SVG drives both a vector PDF (svg2pdf
 * into a mm-unit jsPDF) and a rasterised PNG (mm → px at the chosen DPI).
 */
import type { LayoutModel, Library } from "../model/types";
import { renderPlateBody, contentHeight, contentLeft, contentWidth } from "./toSvg";
import { paperTags } from "./paperTags";
import { sheetSpec, SHEET, THAI_FONT, type SheetLine, type SheetText } from "../model/sheet";
import { bomSheetPages } from "../model/bomsheet";
import { buildBom } from "../model/bom";
import { esc } from "../model/xml";

export type Paper = "A4" | "A3";

/** Portrait dimensions in mm; we may swap for landscape. */
export const PAPER_MM: Record<Paper, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
};

export interface PageResult {
  /** Full page SVG string, sized in mm. */
  svg: string;
  /** Page size in mm (after orientation choice). */
  pageW: number;
  pageH: number;
  orientation: "portrait" | "landscape";
}

interface Fit {
  pageW: number;
  pageH: number;
  orientation: "portrait" | "landscape";
  scale: number;
}

/** The sheet's usable draw area for a given page size (mirrors sheetSpec: the
 *  measured A3 template scales proportionally; the ≥10mm pad stays real mm). */
function drawAreaDims(pageW: number, pageH: number): { w: number; h: number } {
  const kx = pageW / 420;
  const ky = pageH / 297;
  return {
    w: pageW - 2 * SHEET.margin_x_mm * kx - 2 * SHEET.pad_mm,
    h: pageH - (SHEET.margin_top_mm + SHEET.band_mm) * ky - 2 * SHEET.pad_mm,
  };
}

/** Sheets are ALWAYS landscape — the house drawing style (engineer, 2026-07-06).
 *  A tall plate simply prints smaller rather than flipping the sheet. */
function bestFit(paper: Paper, plateW: number, plateH: number): Fit {
  const base = PAPER_MM[paper];
  const pageW = base.h; // landscape: swap the portrait dims
  const pageH = base.w;
  const a = drawAreaDims(pageW, pageH);
  return { pageW, pageH, orientation: "landscape", scale: Math.min(a.w / plateW, a.h / plateH) };
}

export function composePageSvg(model: LayoutModel, library: Library, paper: Paper): PageResult {
  const plateW = contentWidth(model); // with the sizes beside the plate
  const plateH = contentHeight(model, library);
  const fit = bestFit(paper, plateW, plateH);
  const sheet = sheetSpec(fit.pageW, fit.pageH, model.project, "NOT TO SCALE");

  // centre the fitted drawing inside the sheet's draw area
  const drawnW = plateW * fit.scale;
  const drawnH = plateH * fit.scale;
  const offsetX = sheet.drawArea.x + (sheet.drawArea.w - drawnW) / 2 + contentLeft() * fit.scale;
  const offsetY = sheet.drawArea.y + (sheet.drawArea.h - drawnH) / 2;

  const body = renderPlateBody(model, library, { tags: false }) + paperTags(model, library, fit.scale);
  const svg = [
    svgOpen(fit.pageW, fit.pageH),
    frameSvg(sheet.lines, sheet.texts),
    `<g transform="translate(${offsetX} ${offsetY}) scale(${fit.scale})">${body}</g>`,
    `</svg>`,
  ].join("");

  return { svg, pageW: fit.pageW, pageH: fit.pageH, orientation: fit.orientation };
}

/** Serialize sheet lines + texts (paper mm, top-left coords) to SVG elements. */
export function frameSvg(lines: SheetLine[], texts: SheetText[]): string {
  return [
    ...lines.map((l) =>
      `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="#111" stroke-width="${l.w}"/>`),
    ...texts.map((t) =>
      `<text x="${t.x}" y="${t.y}" font-size="${t.h}" fill="#111" text-anchor="${t.anchor}"${t.bold ? ` font-weight="bold"` : ""}${t.thai ? ` font-family="${THAI_FONT}"` : ""}`
      + `${t.turn ? ` transform="rotate(${t.turn} ${t.x} ${t.y})"` : ""}>${esc(t.text)}</text>`),
  ].join("");
}

export function svgOpen(pageW: number, pageH: number): string {
  // Arial is the house font; the PDF export swaps in the bundled Thai font per text (export/pdfText.ts)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pageW}" height="${pageH}" viewBox="0 0 ${pageW} ${pageH}" font-family="Arial, Helvetica, sans-serif">` +
    `<rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#ffffff"/>`
  );
}

export interface BomPagesResult {
  /** One full-page SVG string per BOM sheet (all landscape). */
  svgs: string[];
  pageW: number;
  pageH: number;
}

/** The BOM as printable drawing sheets (AMR frame + title block), one SVG per page. */
export function composeBomPagesSvg(model: LayoutModel, library: Library, paper: Paper): BomPagesResult {
  const base = PAPER_MM[paper];
  const pageW = base.h; // landscape, house style
  const pageH = base.w;
  const bom = buildBom(model, library);
  const pages = bomSheetPages(bom, pageW, pageH, model.project);
  const svgs = pages.map((pg) => [svgOpen(pageW, pageH), frameSvg(pg.lines, pg.texts), `</svg>`].join(""));
  return { svgs, pageW, pageH };
}
