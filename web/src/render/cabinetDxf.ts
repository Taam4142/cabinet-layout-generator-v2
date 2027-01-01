/**
 * The panel in its cabinet for the DXF service (pure): everything that it has to draw, and where. The service works nothing out
 * (service/dxf_in_cabinet.py), so the DXF has the scales, the places and the lines of the PDF.
 *
 * It is one drawing in real mm, y down. 0, 0 is the top left corner of the panel, as in the DXF without a cabinet. The cabinet
 * stands left of it, on the same ground. Two A3 sheets look at it, and show it where it is on the PDF.
 */
import { Plain } from "../lib/why";
import { readLines } from "../model/cabinetLines";
import { nutsBehind, type InCabinet } from "../model/cabinetPanel";
import { unconfirmedKeys } from "../model/confirm";
import type { Box } from "../model/geometry";
import type { RedBox } from "../model/marks";
import { dimSize } from "../model/plateDims";
import { sheetSpec } from "../model/sheet";
import type { CabinetGeometry, CabinetPictures, CabinetView, Library } from "../model/types";
import { doorsOnPaper, drawnViews, numbered, nutsOnPanel, onSheet, panelScale, remarkOf, sheetOf } from "./cabinetPages";
import { inOrder, overPanel } from "./doorDrawing";
import { PAPER_MM } from "./page";
import { contentHeight, contentLeft, contentWidth, NUT, unconfirmedNote } from "./toSvg";

/** mm on the paper: what a sheet shows around the drawing, and the air between the cabinet and the panel. */
const EDGE = 2, AIR = 30;

export interface DxfText {
  /** the middle or the start of the line that it stands on */
  x: number; y: number;
  text: string;
  em: number;
  anchor: "start" | "middle";
  bold?: true;
  /** as in SVG: -90 reads from bottom to top */
  turn?: number;
  /** In the font for Thai letters, also if it has none: the lines beside it have some. */
  thai?: true;
}

export interface CabinetDxf {
  /** Each view becomes a block. `lines` and everything else in it: from its top left corner, which is at x, y. */
  views: {
    view: CabinetView;
    x: number; y: number;
    /** The height of the cabinet in it. */
    height: number;
    lines: string;
    /** Only inside: the panel, with the nuts behind it. A wire duct behind one of `covered` has no text. */
    panel?: { x: number; y: number; nuts: string; covered: Box[] };
    /** In front of all that, one after the other. Each hides what is behind its area. */
    front: { area: Box; lines: string; name?: DxfText }[];
    /** Then what is on the door, on the side, or beside the panel, and the texts for it. One of the library is a block, one that can't be drawn a red box. */
    door?: ({ area: Box; lines: string; lib_key?: string; red?: RedBox } | DxfText)[];
  }[];
  /** The sizes and the titles beside the views. */
  lines: string;
  texts: DxfText[];
  /** For the panel on its own: the nuts, the line under it ("" = none), how large the sizes beside it are, and the dashes of a
   *  size that nobody confirmed. 1 = as in the DXF without a cabinet. */
  panel: { nuts: string; note: string; size: number; dash: number };
  /** The tabs. Each shows `area` of the drawing at 1:n. x, y = where the middle of it is on the paper. */
  sheets: { tab: string; sheet_no: string; remark: string; n: number; area: Box; x: number; y: number }[];
}

const mm = (v: number): number => Math.round(v * 100) / 100 + 0; // + 0: never -0

/** Nuts are dashed. Every dash is a line of its own: a CAD program draws its dashed lines on each sheet in another way. */
function nutLines(nuts: CabinetGeometry["nuts"], n: number): string {
  const [dash, air] = NUT.dash;
  return nuts.map(({ x_mm, y_mm, d_mm }) => {
    const r = d_mm / 2, count = Math.max(3, Math.round((Math.PI * d_mm) / ((dash + air) * n))), step = (2 * Math.PI) / count;
    const at = (a: number) => `${mm(x_mm + r * Math.cos(a))} ${mm(y_mm + r * Math.sin(a))}`;
    return Array.from({ length: count }, (_, i) => `M${at(i * step)}A${mm(r)} ${mm(r)} 0 0 1 ${at((i + dash / (dash + air)) * step)}`).join("");
  }).join("");
}

export function cabinetDxf(layout: InCabinet, library: Library, drawn: CabinetPictures): CabinetDxf {
  const { model, pictures, inFront } = onSheet(layout, drawn), { plate, project } = model, { height_mm } = model.cabinet.drawing.geometry.body;
  if (Object.values(pictures).some((p) => p && !readLines(p).length)) throw new Plain("The lines of this cabinet can't be read. Add it again from its DXF.");
  const { drawArea } = sheetSpec(PAPER_MM.A3.h, PAPER_MM.A3.w, project, "");
  const sheet = sheetOf(model, library, drawArea, 1), { n, box } = sheet, m = panelScale(model, library, drawArea);

  // from the first sheet into the drawing
  const x0 = -contentLeft(m) - (box.x + box.w + AIR) * n, y0 = plate.height_mm - height_mm - sheet.views[0].y * n;
  const x = (p: number) => mm(x0 + p * n), y = (p: number) => mm(y0 + p * n);
  const number = (text: string) => numbered(project, text).sheet_no ?? "", anchor = "middle" as const;
  const door = doorsOnPaper(model, library, pictures, n);

  return {
    views: drawnViews(model, pictures, inFront, sheet).map(({ panel, front, ...v }) => ({
      ...v, x: x(v.x), y: y(v.y), height: height_mm,
      ...(panel && { panel: { ...panel, covered: [...panel.covered, ...overPanel(door, panel)], nuts: nutLines(nutsBehind(model), n) } }),
      front: front.map(({ name, ...f }) => ({ ...f, ...(name && { name: { ...name, anchor } }) })),
      ...(door[v.view] && { door: inOrder(door[v.view]).map((p) => ("area" in p ? { area: p.area, lines: p.lines, ...(p.lib_key && { lib_key: p.lib_key }), ...(p.red && { red: p.red }) } : { ...p, y: mm(p.y), em: mm(p.em), anchor })) }),
    })),
    lines: sheet.lines.map((l) => `M${x(l.x1)} ${y(l.y1)}L${x(l.x2)} ${y(l.y2)}`).join(""),
    texts: sheet.texts.map(({ h, ...t }) => ({ ...t, x: x(t.x), y: y(t.y), em: mm(h * n) })),
    panel: {
      nuts: nutLines(nutsOnPanel(model), m), note: unconfirmedKeys(model, library).size > 0 ? unconfirmedNote(nutsOnPanel(model)) : "",
      size: dimSize(m), dash: m / 5,
    },
    sheets: [
      {
        tab: "CABINET", sheet_no: number("1 OF 2"), remark: remarkOf(model), n,
        area: { x: x(box.x - EDGE), y: y(box.y - EDGE), w: mm((box.w + 2 * EDGE) * n), h: mm((box.h + 2 * EDGE) * n) },
        x: mm(box.x + box.w / 2), y: mm(box.y + box.h / 2),
      },
      {
        tab: "PANEL", sheet_no: number("2 OF 2"), remark: "", n: m,
        area: { x: mm(-contentLeft(m) - EDGE * m), y: -EDGE * m, w: mm(contentWidth(model, m) + 2 * EDGE * m), h: mm(contentHeight(model, library, m) + 2 * EDGE * m) },
        x: mm(drawArea.x + drawArea.w / 2), y: mm(drawArea.y + drawArea.h / 2),
      },
    ],
  };
}
