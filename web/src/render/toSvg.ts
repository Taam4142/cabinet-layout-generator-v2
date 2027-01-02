/**
 * THE renderer: LayoutModel → SVG string.
 *
 * This single function feeds the live preview AND the PDF/PNG/SVG exports, so
 * "what you see is what you get" and exports never contain editor UI. (SKILL.md
 * §6/§7 invariant 1, CLAUDE.md §5 "One renderer".) The DXF path is separate
 * (the ezdxf service) but is driven by the SAME model. One exception: on paper
 * (PDF/PNG) the part tags come from paperTags.ts, large enough to read.
 *
 * Coordinates are emitted in editor space (top-left, +y down) — which is exactly
 * SVG's own convention, so no Y flip here. The DXF assembler is the only place
 * that flips to bottom-left.
 */
import type { CabinetGeometry, LayoutModel, Library, Element, LibItem } from "../model/types";
import { drawable, ductDrawable, libItemSize } from "../model/resolve";
import { marks, type RedBox } from "../model/marks";
import { boxesOverlap, rotatedFootprint, type Box, type Point } from "../model/geometry";
import { rowDims, ROW_DIM_MARGIN_MM, detectRows, DIM_ARROW_MM, DIM_TEXT_MM } from "../model/rows";
import { dimSize, plateDims, PLATE_DIMS_BELOW_MM, PLATE_DIMS_LEFT_MM } from "../model/plateDims";
import { stepTag } from "../model/tags";
import { ductText } from "../model/places";
import { esc } from "../model/xml";
import { railLines, tagsBeside } from "../model/rails";
import { groupLayout } from "../model/sets";
import { sizeUnconfirmed, unconfirmedKeys } from "../model/confirm";
import { ARIAL_CAP_PER_EM } from "../model/sheet";
import { buildPartDef, placePartUse, type PartDef } from "./embedSvg";

/** Placement stamp for a part's real linework (uploaded-DXF SVG) — the
 *  monochrome-plot look. Empty string when the part has none / it can't parse. */
type StampArt = (item: LibItem | undefined, x: number, y: number, rot: number, fw: number, fh: number) => string;

/** Per-render collector: each distinct part's artwork is built ONCE for <defs>;
 *  every placement is a one-line <use> (RISK_REVIEW R2-4 — a set can stamp the
 *  same terminal drawing hundreds of times without duplicating it). */
function partDefs(thick: number, ids = "pt"): { stamp: StampArt; defsMarkup: () => string } {
  const defs = new Map<string, PartDef | null>(); // lib_key → def (null = unparseable, cached)
  const stamp: StampArt = (item, x, y, rot, fw, fh) => {
    if (!item || item.source !== "dxf" || !item.svg_ref) return "";
    let d = defs.get(item.lib_key);
    if (d === undefined) {
      d = buildPartDef(item.svg_ref, `${ids}${defs.size}`, thick);
      defs.set(item.lib_key, d);
    }
    if (!d) return "";
    return placePartUse(d, { x, y, w: item.width_mm, h: item.height_mm }, rot, x + fw / 2, y + fh / 2);
  };
  const defsMarkup = () => {
    const built = [...defs.values()].filter((d): d is PartDef => !!d);
    return built.length ? `<defs>${built.map((d) => d.def).join("")}</defs>` : "";
  };
  return { stamp, defsMarkup };
}

/** What differs on the sheets that show the panel in its cabinet. Nothing of it = as ever. */
export interface PlateOptions {
  /** Part tags. Paper has its own (paperTags.ts). */
  tags?: boolean;
  /** The sizes beside the plate, and the note under it. */
  margins?: boolean;
  /** 1:n, on a sheet with an exact scale. Lines and dashes come out as wide on the paper as at 1:5, whatever the scale is,
   *  and the sizes beside the plate not larger. */
  n?: number;
  /** All lines so many times as thick, for the screen: there a thin one is less than one pixel. */
  bold?: number;
  /** The nuts of the cabinet to be drawn. */
  nuts?: CabinetGeometry["nuts"];
  /** What hangs in front of the panel, a lamp for example. A wire duct behind it has no text then, instead of half a one. */
  covered?: readonly Box[];
}

export interface RenderOptions extends PlateOptions {
  /** px per mm for the viewBox scale. Default 1 (viewBox is in mm). */
  unitsPerMm?: number;
}

/**
 * The baseline that centres `h`-em capitals on `cy`. Worked out here because the PDF
 * writer (svg2pdf) ignores `dominant-baseline`: with that attribute the screen looked
 * right while every centred text in the PDF sat half a letter too high.
 */
const centredBaseline = (cy: number, h: number): number => +(cy + (ARIAL_CAP_PER_EM / 2) * h).toFixed(3);

function tagText(text: string, cx: number, cy: number, rot: number, h = 6, fill = ""): string {
  const t = rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : "";
  const f = fill ? ` fill="${fill}"` : "";
  return `<text x="${cx}" y="${centredBaseline(cy, h)}" font-size="${h}" text-anchor="middle"${f}${t}>${esc(text)}</text>`;
}

/**
 * Font size (mm) so `text` fits centered inside a w×h box without overflowing —
 * limited by width (~0.62 em/char) and height, clamped to a readable range. Shared
 * by the SVG renderer, the Fabric editor and the DXF assembler (identical math).
 */
export function fitFontSize(text: string, w: number, h: number): number {
  const len = Math.max(1, text.length);
  const byWidth = (0.85 * w) / (len * 0.62);
  return Math.max(2.5, Math.min(byWidth, 0.45 * h, 10));
}

/**
 * Part-tag text heights (mm), matching the engineer's shop drawings — small and
 * horizontal, NOT the old oversized/rotated tag. Fixed per category: the default
 * suits relays/devices; the Terminal-blocks category is smaller so a 2-digit number
 * (e.g. "12") fits centered over a ~5 mm terminal without touching its neighbour.
 * Kept in sync with dxf_build.py + FabricStage.tsx (the three renderers must agree).
 */
export const TAG_FONT_MM = 3.5;
export const TAG_FONT_TERMINAL_MM = 2.5;
export const TERMINAL_BAND = 4; // BANDS: 4 = "Terminal blocks"
export const TAG_GAP_MM = 2.5;

/**
 * Vertical text (side ducts, marker plates) reads BOTTOM-TO-TOP, like every vertical
 * text on the engineer's as-built sheets: a quarter turn counter-clockwise, so
 * NEGATIVE in SVG/canvas terms. Kept in sync with dxf_build.py + FabricStage.tsx.
 */
export const VERTICAL_TEXT_DEG = -90;

/**
 * Parts whose size nobody confirmed are drawn dashed, and a line under the plate says so
 * (only when there is such a part). MUST match dxf_build.py.
 */
export const UNCONFIRMED_NOTE = "DASHED = SIZE NOT CONFIRMED";
/** The same where the nuts of the cabinet are drawn, too: those have short dashes. */
export const UNCONFIRMED_NOTE_NUTS = "LONG DASHES = SIZE NOT CONFIRMED";
export const unconfirmedNote = (nuts: readonly unknown[]): string => (nuts.length ? UNCONFIRMED_NOTE_NUTS : UNCONFIRMED_NOTE);
export const UNCONFIRMED_DASH_MM = [8, 5];
/** Room for that line, under the width of the plate; the text sits in the middle of it. */
export const NOTE_MARGIN_MM = 30;
/** The middle of that line, under the plate. MUST match dxf_build.py. */
export const NOTE_AT_MM = PLATE_DIMS_BELOW_MM + NOTE_MARGIN_MM / 2;
/** Same height as the row dimensions, smaller on a plate too narrow for it. */
export const noteFontMm = (plateW: number, note = UNCONFIRMED_NOTE, size = 1): number => Math.min(DIM_TEXT_MM * size, (0.95 * plateW) / (note.length * 0.62));
/** The width of a line in mm of the plate, for a sheet with an exact scale. */
type Pen = (mm: number) => number;
const dash = (on: boolean, pen: Pen) => (on ? ` stroke-dasharray="${UNCONFIRMED_DASH_MM.map(pen).join(" ")}"` : "");

/** Nuts are behind the panel: thin, grey, with short dashes. mm on the paper; the same look as on the canvas. */
export const NUT = { stroke: "#6b7280", w: 0.18, dash: [0.5, 0.32] } as const;

/**
 * Free labels. `dx/dy` is the label's TOP-LEFT corner — where it was dropped on the
 * canvas, which draws a text's baseline 0.879 em below its top (Fabric's own metrics).
 * The exports follow, so a label prints where you put it. MUST match dxf_build.py.
 */
export const LABEL_FONT_MM = 10;
const LABEL_BASELINE_MM = 8.79;

/** Red boxes in place of what can't be drawn (model/marks.ts). The canvas uses the same look. */
export const MARK_STYLE = { fill: "#fdecec", stroke: "#c00000", strokeWidth: 1.5 } as const;

/** The tag height cap for a part, by its library category (band). */
export function tagFontMm(band: number | undefined): number {
  return band === TERMINAL_BAND ? TAG_FONT_TERMINAL_MM : TAG_FONT_MM;
}

/**
 * A part tag centered just above the part. Height is the category cap, shrunk to
 * fit the part width if the tag would otherwise overflow (so it never overlaps a
 * neighbour). Horizontal — the tag no longer rotates.
 */
function partTag(text: string, px: number, py: number, fw: number, capMm: number): string {
  const fit = (0.92 * fw) / (Math.max(1, text.length) * 0.62);
  const h = Math.max(1.5, Math.min(capMm, fit));
  const cx = px + fw / 2;
  return `<text x="${cx}" y="${py - TAG_GAP_MM}" font-size="${h}" text-anchor="middle">${esc(text)}</text>`;
}

/** Above a part that stands on an upright rail is the next one: its tag stands at its left, as high as the part allows. MUST match dxf_build.py. */
export const besideTagMm = (fh: number, capMm: number): number => Math.max(1.5, Math.min(capMm, 0.8 * fh));
function tagBeside(text: string, px: number, py: number, fh: number, capMm: number): string {
  const h = besideTagMm(fh, capMm);
  return `<text x="${px - TAG_GAP_MM}" y="${centredBaseline(py + fh / 2, h)}" font-size="${h}" text-anchor="end">${esc(text)}</text>`;
}

type Placed = Pick<Element, "id" | "lib_key" | "tag" | "x_mm" | "y_mm" | "rot_deg">;

function renderElement(el: Placed, library: Library, stampArt: StampArt, tags: boolean, pen: Pen, long: Pen, beside = false): string {
  const item = library[el.lib_key];
  if (!drawable(item)) return ""; // a red mark takes its place
  const size = libItemSize(item);
  const f = rotatedFootprint(size, el.rot_deg);
  const body = `<rect x="${el.x_mm}" y="${el.y_mm}" width="${f.w}" height="${f.h}" fill="#fff" stroke="#222" stroke-width="${pen(0.4)}"${dash(sizeUnconfirmed(item), long)}/>`;
  if (item.source === "rect" && item.label_plate) {
    // marker plate: tag centered + vertical, fit to the plate so a long label (e.g.
    // "WARNING-LAMP") stays inside it — length fits the height, glyph fits the width
    const txt = tags && el.tag
      ? tagText(el.tag, el.x_mm + f.w / 2, el.y_mm + f.h / 2, el.rot_deg + VERTICAL_TEXT_DEG, fitFontSize(el.tag, size.h, size.w))
      : "";
    return `<g data-id="${esc(el.id)}" data-layer="EQUIP">${body}${txt}</g>`;
  }
  // the real uploaded linework over the footprint rect (monochrome-plot style)
  const art = stampArt(item, el.x_mm, el.y_mm, el.rot_deg, f.w, f.h);
  // tag above the part ("in plain sight"), small + centered by category
  const label = tags && el.tag ? (beside ? tagBeside(el.tag, el.x_mm, el.y_mm, f.h, tagFontMm(item.band)) : partTag(el.tag, el.x_mm, el.y_mm, f.w, tagFontMm(item.band))) : "";
  // custom/generic placeholder: model/part-no centered inside, auto-fit to the box
  const center = item.source === "rect" && item.custom && item.name
    ? tagText(item.name, el.x_mm + f.w / 2, el.y_mm + f.h / 2, 0, fitFontSize(item.name, f.w, f.h))
    : "";
  return `<g data-id="${esc(el.id)}" data-layer="EQUIP">${body}${art}${label}${center}</g>`;
}

/** How wide lines and how long dashes are, in mm of the plate. See `n` and `bold` in PlateOptions. */
const pens = (n: number, bold: number): { pen: Pen; long: Pen } => {
  const long: Pen = (mm) => +((mm * n) / 5).toFixed(3);
  return { long, pen: (mm) => long(mm * bold) };
};

/** Something that can't be drawn: a red box that says why. */
const renderRed = ({ box, texts }: RedBox, pen: Pen): string =>
  `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${MARK_STYLE.fill}" stroke="${MARK_STYLE.stroke}" stroke-width="${pen(MARK_STYLE.strokeWidth)}"/>`
  + texts.map((t) => tagText(t.text, t.cx, t.cy, 0, t.em, MARK_STYLE.stroke)).join("");

/** Draws what isn't on the plate, on a door for example, with the same look. The names of the part pictures start with `ids`:
 *  two drawings on one page must not mix theirs. `defs`, when everything is drawn, goes in front of it. */
export function painter(library: Library, ids: string, { n = 5, bold = 1 }: Pick<PlateOptions, "n" | "bold"> = {}) {
  const { pen, long } = pens(n, bold), { stamp, defsMarkup } = partDefs((n / 5) * bold, ids);
  return {
    part: (lib_key: string, { x: x_mm, y: y_mm }: Point) => renderElement({ id: "", tag: "", lib_key, x_mm, y_mm, rot_deg: 0 }, library, stamp, false, pen, long),
    red: (r: RedBox) => renderRed(r, pen),
    defs: defsMarkup,
  };
}

/**
 * The inner SVG markup for the plate (everything inside the <svg>), in editor
 * mm coordinates. Exposed so the page composer (render/page.ts) can embed it
 * under a transform for paper-sized PDF/PNG output, while `renderToSvg` wraps it
 * for the live preview and the lightweight SVG export.
 */
/** The sizes beside the plate: row heights at the right, height and width of the plate at the left and below
 *  (extension lines + arrows + value). */
function renderDims(model: LayoutModel, pen: Pen, size: number): string {
  const parts: string[] = [], [em, long, wide] = [DIM_TEXT_MM, DIM_ARROW_MM.long, DIM_ARROW_MM.wide / 2].map((mm) => mm2(mm * size));
  const ln = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#333" stroke-width="${pen(0.4)}"/>`;
  /** `dx`, `dy`: the direction in which it gets wider */
  const arrow = (x: number, y: number, dx: number, dy: number) =>
    `<path d="M${x} ${y} L${x + dx * long - dy * wide} ${y + dy * long - dx * wide} L${x + dx * long + dy * wide} ${y + dy * long + dx * wide} Z" fill="#333"/>`;
  for (const d of rowDims(model, size)) {
    parts.push(`<g data-layer="TEXT">`);
    parts.push(ln(d.plateRightX, d.topY, d.extEndX, d.topY));       // extension lines
    parts.push(ln(d.plateRightX, d.bottomY, d.extEndX, d.bottomY));
    parts.push(ln(d.dimX, d.topY, d.dimX, d.bottomY));             // dimension line
    parts.push(arrow(d.dimX, d.topY, 0, 1), arrow(d.dimX, d.bottomY, 0, -1));
    parts.push(`<text x="${d.textX}" y="${centredBaseline(d.midY, em)}" font-size="${em}">${d.value}</text>`);
    parts.push(`</g>`);
  }
  for (const { value, lines, tips, text: { x, y, turn } } of plateDims(model, size)) {
    parts.push(`<g data-id="plate" data-layer="TEXT">`);
    parts.push(...lines.map((l) => ln(l.x1, l.y1, l.x2, l.y2)), ...tips.map((t) => arrow(t.x, t.y, t.dx, t.dy)));
    parts.push(`<text x="${x}" y="${y}" font-size="${em}" text-anchor="middle"${turn ? ` transform="rotate(${turn} ${x} ${y})"` : ""}>${+value.toFixed(2)}</text>`);
    parts.push(`</g>`);
  }
  return parts.join("");
}

export function renderPlateBody(model: LayoutModel, library: Library, { tags = true, margins = true, n = 5, bold = 1, nuts = [], covered = [] }: PlateOptions = {}): string {
  const { width_mm: W, height_mm: H } = model.plate;
  const { pen, long } = pens(n, bold), size = dimSize(n);

  const pd = partDefs((n / 5) * bold); // define-once/use-many part artwork (R2-4)
  const parts: string[] = [];

  // plate outline (PLATE layer)
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fafafa" stroke="#000" stroke-width="${pen(0.8)}" data-layer="PLATE"/>`);

  // ducts (DUCT) + centered label (TEXT)
  for (const d of model.ducts) {
    if (!ductDrawable(d)) continue; // a red mark takes its place
    const horizontal = d.rot_deg % 180 === 0;
    const w = horizontal ? d.length_mm : d.width_mm;
    const h = horizontal ? d.width_mm : d.length_mm;
    const cx = d.x_mm + w / 2;
    const cy = d.y_mm + h / 2;
    parts.push(`<g data-id="${esc(d.id)}" data-layer="DUCT">`);
    parts.push(`<rect x="${d.x_mm}" y="${d.y_mm}" width="${w}" height="${h}" fill="#eef3ff" stroke="#3559b3" stroke-width="${pen(0.4)}"/>`);
    // label matches the as-builts: "WIRE DUCT 40X60 MM"; its size: ductText
    const { text, em } = ductText(d), long = 0.62 * text.length * em, high = ARIAL_CAP_PER_EM * em;
    const place = horizontal ? { x: cx - long / 2, y: cy - high / 2, w: long, h: high } : { x: cx - high / 2, y: cy - long / 2, w: high, h: long };
    if (!covered.some((c) => boxesOverlap(c, place))) parts.push(tagText(text, cx, cy, horizontal ? 0 : VERTICAL_TEXT_DEG, em));
    parts.push(`</g>`);
  }

  // DIN rails: on top of the ducts, and the parts hide them. Only what people see of a rail is drawn (rails.ts)
  for (const { id, path } of railLines(model, library)) {
    parts.push(`<g data-id="${esc(id)}" data-layer="RAIL"><path d="${path}" fill="none" stroke="#222" stroke-width="${pen(0.3)}"/></g>`);
  }
  const beside = tags ? tagsBeside(model, library) : new Set<string>();

  // groups (sets) — caps + members laid out by groupLayout (single source)
  for (const g of model.groups) {
    const item = library[g.lib_key];
    const layout = groupLayout(g, library);
    if (!layout) continue; // a red mark takes its place
    parts.push(`<g data-id="${esc(g.id)}" data-layer="EQUIP">`);
    for (const p of layout.pieces) {
      parts.push(`<rect x="${p.x_mm}" y="${p.y_mm}" width="${p.w}" height="${p.h}" fill="#fff" stroke="#222" stroke-width="${pen(0.3)}"${dash(sizeUnconfirmed(library[p.lib_key]), long)}/>`);
      // real linework for members/caps too (an uploaded terminal drawing repeats)
      parts.push(pd.stamp(library[p.lib_key], p.x_mm, p.y_mm, g.rot_deg, p.w, p.h));
      // auto-number each member in place (caps stay untagged)
      if (tags && p.kind === "member" && g.tag_start) {
        const tag = stepTag(g.tag_start, (p.index ?? 0) * g.tag_step), cap = tagFontMm(item.band);
        parts.push(beside.has(g.id) ? tagBeside(tag, p.x_mm, p.y_mm, p.h, cap) : partTag(tag, p.x_mm, p.y_mm, p.w, cap));
      }
    }
    parts.push(`</g>`);
  }

  // elements
  for (const el of model.elements) parts.push(renderElement(el, library, pd.stamp, tags, pen, long, beside.has(el.id)));

  // labels (stopper labels)
  for (const l of model.labels) {
    // anchor resolution for absolute position is done by the editor; here we
    // place by the label's own offset relative to its anchor's origin if present.
    const anchorId = l.anchor.split(":")[1];
    const host =
      model.elements.find((e) => e.id === anchorId) ??
      model.groups.find((gr) => gr.id === anchorId);
    if (!host) continue;
    const x = host.x_mm + l.dx_mm;
    const y = host.y_mm + l.dy_mm;
    const turn = l.rot_deg % 360 !== 0 ? ` transform="rotate(${l.rot_deg} ${x} ${y})"` : "";
    parts.push(`<text x="${x}" y="${+(y + LABEL_BASELINE_MM).toFixed(3)}" font-size="${LABEL_FONT_MM}" data-id="${esc(l.id)}" data-layer="TEXT"${turn}>${esc(l.text)}</text>`);
  }

  // in front of ducts and parts, so that people see what is on a nut
  for (const { x_mm, y_mm, d_mm } of nuts) {
    parts.push(`<circle cx="${x_mm}" cy="${y_mm}" r="${d_mm / 2}" fill="none" stroke="${NUT.stroke}" stroke-width="${+(NUT.w * n).toFixed(3)}" stroke-dasharray="${NUT.dash.map((mm) => +(mm * n).toFixed(3)).join(" ")}" data-layer="NUT"/>`);
  }

  if (margins) parts.push(renderDims(model, pen, size));

  if (margins && unconfirmedKeys(model, library).size > 0) {
    const note = unconfirmedNote(nuts), h = noteFontMm(W, note, size);
    parts.push(`<text x="0" y="${centredBaseline(H + NOTE_AT_MM * size, h)}" font-size="${+h.toFixed(2)}" data-layer="TEXT">${note}</text>`);
  }

  // mistakes, on top of everything
  for (const m of marks(model, library)) parts.push(`<g data-id="${esc(m.id)}" data-layer="MISTAKE">${renderRed(m, pen)}</g>`);

  // part definitions FIRST so every <use> resolves forward-safe in any renderer
  parts.unshift(pd.defsMarkup());

  return parts.join("");
}

const mm2 = (mm: number): number => +mm.toFixed(2);

/** How far the drawing starts left of the plate: the height of the plate stands there. `n` as in PlateOptions. */
export const contentLeft = (n = 5): number => mm2(PLATE_DIMS_LEFT_MM * dimSize(n));

/** Total drawing width: the plate, its height at the left, and the row heights at the right (if any). At least 1 mm: a page
 *  can't be fitted to a plate of 0 mm (a mistake, but it must open). */
export function contentWidth(model: LayoutModel, n = 5): number {
  return Math.max(1, mm2(contentLeft(n) + model.plate.width_mm + (detectRows(model).length > 0 ? ROW_DIM_MARGIN_MM * dimSize(n) : 0)));
}

/** Total drawing height: the plate, its width below, and under that the "not confirmed" line (if any). */
export function contentHeight(model: LayoutModel, library: Library, n = 5): number {
  return Math.max(1, mm2(model.plate.height_mm + (PLATE_DIMS_BELOW_MM + (unconfirmedKeys(model, library).size > 0 ? NOTE_MARGIN_MM : 0)) * dimSize(n)));
}

export function renderToSvg(model: LayoutModel, library: Library, opts: RenderOptions = {}): string {
  const H = contentHeight(model, library, opts.n);
  const W = contentWidth(model, opts.n); // with the sizes beside the plate
  const scale = opts.unitsPerMm ?? 1;
  const wPx = W * scale;
  const hPx = H * scale;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${wPx}" height="${hPx}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">`,
    `<g transform="translate(${contentLeft(opts.n)} 0)">`, // from 0 on: not every program reads a drawing that starts left of it
    renderPlateBody(model, library, opts),
    `</g></svg>`,
  ].join("");
}
