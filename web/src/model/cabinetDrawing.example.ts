/** Invented cabinet drawings for the tests. A shape is a list of lines, drawn from its own top left corner. */
import type { CabinetDrawing } from "./cabinetFinder";
import { moveLine } from "./cabinetLines";

export type Shape = string[];
export const at = (x: number, y: number, ...shapes: Shape[]): Shape => shapes.flat().map((d) => moveLine(d, { x: -x, y: -y }, 1));
export const line = (x1: number, y1: number, x2: number, y2: number): Shape => [`M${x1} ${y1}L${x2} ${y2}`];
export const outline = (x: number, y: number, w: number, h: number): Shape => [`M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`];
/** What a PDF that was turned into CAD has: each edge in pieces. */
export const loose = (x: number, y: number, w: number, h: number): Shape => [
  ...line(x, y, x + w, y), ...line(x, y + h, x + w, y + h),
  ...[x, x + w].flatMap((e) => [...line(e, y, e, y + 0.4 * h), ...line(e, y + 0.4 * h + 8, e, y + h)]),
];
export const circle = (x: number, y: number, r: number): Shape => {
  const to = (px: number, py: number) => `A${r} ${r} 0 0 0 ${px} ${py}`;
  return [`M${x + r} ${y}${to(x, y - r)}${to(x - r, y)}${to(x, y + r)}${to(x + r, y)}Z`];
};
export const nut = (x: number, y: number): Shape => [...circle(x, y, 8), ...circle(x, y, 4), ...outline(x - 5, y - 5, 10, 10)];
export const nuts = (xs: number[], ys: number[]): Shape => xs.flatMap((x) => ys.flatMap((y) => nut(x, y)));

export const drawing = (lines: Shape, more: Partial<CabinetDrawing> = {}): CabinetDrawing =>
  ({ units: "mm", lines, texts: [], dimensions: [], unread: 0, ...more });
export const title = (text: string, x: number, y: number) => ({ text, x, y });
export const across = (x1: number, x2: number, y: number, says = Math.abs(x2 - x1)) => ({ axis: "x" as const, x1, y1: y, x2, y2: y, says });
export const upright = (y1: number, y2: number, x: number, says = Math.abs(y2 - y1)) => ({ axis: "y" as const, x1: x, y1, x2: x, y2, says });

/** A wall cabinet: 600 × 900 × 250, the panel 550 × 800, views 400 apart, titles 60 under them. */
export const FRONT = [...outline(0, 0, 600, 900), ...circle(40, 100, 13)], SIDE = outline(0, 0, 250, 900);
export const INSIDE = [...outline(0, 0, 600, 900), ...outline(25, 50, 550, 800), ...nuts([45, 555], [65, 835])];
export const wall = (more: Shape = [], texts = [title("Front view", 300, 960), title("Inside view", 1300, 960), title("Side view", 2125, 960)]) =>
  drawing([...at(0, 0, FRONT), ...at(1000, 0, INSIDE), ...at(2000, 0, SIDE), ...more], { texts });

/** A PDF that was turned into CAD: 1:15, loose lines, no titles, no dimensions. 800 × 2000 × 500, the panel 700 × 1500 behind a second door. */
export const PDF_SCALE = 15;
export const fromPdf = (): CabinetDrawing => {
  const roof = loose(-70, 0, 940, 140), body = loose(0, 140, 800, 1860);
  return drawing([
    ...at(100, 0, roof, body),
    // the second door: four screws like a panel, and a dimension line that is only lines now
    ...at(1500, 0, roof, body, loose(40, 200, 720, 1700), nuts([60, 740], [240, 1860]),
      line(800, 200, 930, 200), line(800, 1900, 930, 1900), line(920, 200, 920, 1900)),
    ...at(3000, 0, roof, body, loose(50, 280, 700, 1500), loose(52, 282, 696, 1496), nuts([67, 733], [330, 680, 1030, 1380, 1730])),
    ...at(4500, 0, line(-75, 140, 250, 0), line(250, 0, 575, 140), loose(0, 0, 500, 2000)),
  ].map((d) => moveLine(d, { x: 0, y: 0 }, 1 / PDF_SCALE)));
};
