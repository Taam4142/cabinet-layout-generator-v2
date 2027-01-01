/**
 * How the parts on the doors look (pure), and the fans and filters on the sides. And what of the second door is seen through the
 * glass of the front door. One description for the sheet, the DXF and the screen, so they can't differ. All in mm from the top left
 * corner of the cabinet.
 */
import { moveLine, seenIn } from "../model/cabinetLines";
import type { SideAreas } from "../model/cabinetSides";
import { doorUnconfirmed } from "../model/confirm";
import { BUTTON, METER, METER_SIZE, METER_UNIT, PILOT, rect, roundRect, SELECTOR } from "../model/cabinetSymbols";
import { coverBox, coverLetters, drawnCovers, type CoverKind } from "../model/covers";
import type { Letters } from "../model/doorLetters";
import { DOORS, doorBox, KIND_NAME, lettersOf } from "../model/doorParts";
import type { Box, Point, Size } from "../model/geometry";
import { hmiOf } from "../model/hmi";
import { MARK_MM, partProblem, redBox, type RedBox } from "../model/marks";
import { drawable } from "../model/resolve";
import { ARIAL_CAP_PER_EM, widthEm } from "../model/sheet";
import type { CabinetView, DoorPart, LayoutCabinet, Library } from "../model/types";

export interface DoorText extends Letters {
  /** The middle of the text. */
  x: number;
}

export interface DoorPiece {
  id: string;
  /** Hides what is behind it. */
  area: Box;
  lines: string;
  texts: DoorText[];
  /** A part of the library: its own drawing fills the area. */
  lib_key?: string;
  /** It can't be drawn, so there is a red box that says why. */
  red?: RedBox;
  /** On the second door, seen through the glass. */
  behind?: true;
}
export type DoorPieces = Partial<Record<CabinetView, DoorPiece[]>>;

const ZERO: Point = { x: 0, y: 0 };

/** A usual wide screen has 1024 × 600 points. */
const WIDE = 1024 / 600;
/** The screen of an operator panel: as the maker says, else a sign for it. Its diagonal is right then, its shape is the usual one. */
function screenOf({ brand, model }: DoorPart, { w, h }: Size): Size {
  const known = hmiOf(brand, model);
  if (!known) return { w: 0.8 * w, h: 0.66 * h };
  const high = (known.inch * 25.4) / Math.hypot(WIDE, 1);
  return known.screen ?? { w: WIDE * high, h: high };
}

const centred = ({ w, h }: Size, r = 0): string => (r ? roundRect(-w / 2, -h / 2, w, h, Math.min(r, w / 2, h / 2)) : rect(-w / 2, -h / 2, w, h));

/** An outline of long dashes, as lines: so it is the same in every file. */
function dashed({ w, h }: Size): string {
  const side = (long: number, at: (v: number) => string): string => {
    const n = Math.max(1, Math.round((long + 6) / 18)), step = (long + 6) / n; // 12 mm and a gap of 6, and a dash in each corner
    return Array.from({ length: n }, (_, i) => `M${at(i * step - long / 2)}L${at(i * step - long / 2 + step - 6)}`).join("");
  };
  const r = (v: number) => +v.toFixed(2);
  return [-1, 1].map((k) => side(w, (v) => `${r(v)} ${r((k * h) / 2)}`) + side(h, (v) => `${r((k * w) / 2)} ${r(v)}`)).join("");
}

/** A part around its middle. */
function symbolOf(p: DoorPart, size: Size): string {
  const inner = { w: size.w - 6, h: size.h - 6 };
  switch (p.kind) {
    case "lamp": return PILOT;
    case "button": return BUTTON;
    case "selector": return SELECTOR;
    case "plate": return centred(size, 3);
    case "meter": return centred(size, 3) + moveLine(METER, ZERO, Math.min(size.w, size.h) / METER_SIZE);
    case "hmi": return (doorUnconfirmed(p) ? dashed(size) : centred(size, 3)) + (inner.w > 0 && inner.h > 0 ? centred(inner) : "") + centred(screenOf(p, size));
    default: return "";
  }
}

function pieceOf(p: DoorPart, library: Library, letters: Letters[]): DoorPiece {
  const { id, kind, x_mm: x, y_mm: y } = p, box = doorBox(p, library), item = kind === "own" ? library[p.lib_key ?? ""] : undefined;
  const problem = !(kind in KIND_NAME) ? "UNKNOWN" : kind === "own" ? (drawable(item) ? "" : partProblem(item)) : box.w > 0 && box.h > 0 ? "" : `SIZE ${box.w} X ${box.h}`;
  if (problem) {
    const w = Math.max(MARK_MM, box.w || 0), h = Math.max(MARK_MM, box.h || 0), area = { x: x - w / 2, y: y - h / 2, w, h };
    return { id, area, lines: "", texts: [], red: redBox(area, [p.tag, "PART", problem]) };
  }
  const texts: DoorText[] = letters.map((l) => ({ ...l, x }));
  if (kind === "meter" && p.unit?.trim()) {
    const k = Math.min(box.w, box.h) / METER_SIZE, em = Math.min(16, METER_UNIT.w / widthEm(p.unit.trim()));
    texts.push({ text: p.unit.trim(), x: x + METER_UNIT.x * k, y: y + (METER_UNIT.y + (em * ARIAL_CAP_PER_EM) / 2) * k, em: em * k });
  }
  return { id, area: box, lines: moveLine(symbolOf(p, box), { x: -x, y: -y }, 1), texts, ...(item && { lib_key: p.lib_key }) };
}

/** What people see of it through the glass. One of the library that the edge hides in part is only its outline. */
function through(p: DoorPiece, g: Box): DoorPiece[] {
  const x = Math.max(p.area.x, g.x), y = Math.max(p.area.y, g.y), area = { x, y, w: Math.min(p.area.x + p.area.w, g.x + g.w) - x, h: Math.min(p.area.y + p.area.h, g.y + g.h) - y };
  if (area.w <= 0 || area.h <= 0) return [];
  const texts = p.texts.filter((t) => { const half = (widthEm(t.text) * t.em) / 2; return t.x - half >= g.x && t.x + half <= g.x + g.w && t.y - t.em >= g.y && t.y + t.em / 4 <= g.y + g.h; });
  if (p.area.w - area.w < 0.01 && p.area.h - area.h < 0.01) return [{ ...p, texts, behind: true }];
  if (p.red) return [];
  return [{ id: p.id, area, lines: seenIn(p.lib_key ? rect(p.area.x, p.area.y, p.area.w, p.area.h) : p.lines, g), texts, behind: true }];
}

/** The parts in each view, one in front of the other. `glass` = of the front door (doorHoles.ts), `mm` = so many mm of the drawing
 *  are 1 mm on the paper. */
export function doorPieces(cabinet: LayoutCabinet, library: Library, glass: Box | null, mm: number): DoorPieces {
  const { drawing: { geometry: { views } }, parts = [] } = cabinet, out: DoorPieces = {};
  for (const on of DOORS) {
    const here = on === "door2" && !views.door2 ? [] : parts.filter((p) => p.on === on);
    if (here.length) out[on] = here.map((p) => pieceOf(p, library, lettersOf(p, cabinet, library, mm)));
  }
  const seen = glass ? (out.door2 ?? []).flatMap((p) => through(p, glass)) : [];
  if (seen.length) out.front = [...seen, ...(out.front ?? [])];
  return out;
}

/** From outside, around its middle: the cover of a fan is a plain square, that of a filter has slots (engineer's design, 2026-12-27). */
const coverLines = (kind: CoverKind, mm: number): string => centred({ w: mm, h: mm }, 6)
  + (kind === "filter" ? [-3, -2, -1, 0, 1, 2, 3].map((i) => `M${-0.4 * mm} ${0.12 * i * mm}L${0.4 * mm} ${0.12 * i * mm}`).join("") : "");

/** The fans and filters in the view of each side. `areas` = where there is room on it, `mm` as above. */
export function coverPieces(cabinet: LayoutCabinet, areas: SideAreas, mm: number): DoorPieces {
  const letters = coverLetters(cabinet, areas, mm), out: DoorPieces = {};
  for (const o of drawnCovers(cabinet)) {
    const area = coverBox(o, areas), x = area.x + area.w / 2;
    (out[o.side] ??= []).push({ id: o.id, area, lines: moveLine(coverLines(o.kind, o.mm), { x: -x, y: -o.y_mm }, 1), texts: [{ ...letters.get(o.id)!, x }] });
  }
  return out;
}

/** In the order in which they are drawn. On each door the texts come last, so no part hides the text of another one. */
export const inOrder = (pieces: readonly DoorPiece[] = []): (DoorPiece | DoorText)[] =>
  [pieces.filter((p) => p.behind), pieces.filter((p) => !p.behind)].flatMap((door) => [...door, ...door.flatMap((p) => p.texts)]);

/** What lies in front of the panel, from its corner. */
export const overPanel = (pieces: DoorPieces, panel: Point): Box[] => (pieces.inner ?? []).map(({ area }) => ({ ...area, x: area.x - panel.x, y: area.y - panel.y }));
