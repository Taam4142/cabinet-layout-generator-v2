/**
 * Spec lines (pure): up to ten lines of text at the bottom right of the sheet with the cabinet, for example its colour, its size and
 * its steel. One box is one line: 1 to 5 stand in the left column, 6 to 10 in the right one. A box without text leaves no gap. The app
 * writes the "- " in front.
 */
import { widthEm } from "./sheet";
import type { Cabinet, LayoutCabinet } from "./types";

export const ROWS = 5, MOST_LINES = 2 * ROWS;
/** They are chosen in the drawing, like a part: this is their id. */
export const SPEC_LINES = "spec-lines";

/** A "-", "–" or "•" in front is taken off, the app writes it. A minus belongs to its number: "-10 °C" stays. */
export const cleanLine = (text: string): string => text.replace(/\s+/g, " ").replace(/^( ?[-–—•](?!\d))+/, "").trim();

type HasLines = Pick<LayoutCabinet, "lines">;
/** All ten boxes, as somebody typed them. */
export const boxesOf = ({ lines = [] }: HasLines): string[] => Array.from({ length: MOST_LINES }, (_, i) => lines[i] ?? "");
/** Without any text nothing of it is left in the project. */
export function withLines({ lines: _, ...cabinet }: LayoutCabinet, boxes: readonly string[]): LayoutCabinet {
  const end = boxes.reduce((last, text, i) => (text ? i + 1 : last), 0);
  return end ? { ...cabinet, lines: boxes.slice(0, end) } : cabinet;
}
export const setLine = (c: LayoutCabinet, i: number, text: string): LayoutCabinet => withLines(c, boxesOf(c).map((old, k) => (k === i ? text : old)));

/** What is printed: the lines of each column that has some. */
export const columnsOf = (c: HasLines): string[][] => [0, ROWS]
  .map((from) => boxesOf(c).slice(from, from + ROWS).map(cleanLine).filter(Boolean).map((t) => `- ${t}`)).filter((column) => column.length > 0);
/** Thai letters need a font that has them, and then the whole block is printed in that one. */
export const hasThai = (columns: readonly string[][]): boolean => columns.some((lines) => lines.some((t) => /[\u0e00-\u0e7f]/.test(t)));

/** How large they are, in mm of an A3 sheet or in px: the letters (em), from line to line, between the columns, and so wide can a line be. */
export interface SpecLook { em: number; row: number; gap: number; most: number }
/** On A3, as in the engineer's design (2026-12-27): letters as large as the titles of the views. Two of the longest lines fit beside each
 *  other, also on A4. */
export const SPEC_MM: SpecLook = { em: 4.2, row: 6.4, gap: 12, most: 184 };
export const scaled = ({ em, row, gap, most }: SpecLook, k: number): SpecLook => ({ em: em * k, row: row * k, gap: gap * k, most: most * k });

export interface SpecText { x: number; y: number; text: string; em: number }
export interface SpecBlock { w: number; h: number; texts: SpecText[] }

/** Marks of Thai letters reach so far above and below the line that they stand on, in em. */
const ABOVE = 0.96, BELOW = 0.34;
/** One that is too long gets smaller letters. Nothing is cut off. */
const emOf = (text: string, { em, most }: SpecLook): number => Math.min(em, most / widthEm(text));
export const isTooLong = (text: string): boolean => emOf(`- ${cleanLine(text)}`, SPEC_MM) < SPEC_MM.em;

/** Where they stand, from the top left corner of their block. `y` = the line that they stand on. null = there are none. */
export function specBlock(columns: readonly string[][], look: SpecLook): SpecBlock | null {
  const texts: SpecText[] = [], rows = Math.max(0, ...columns.map((c) => c.length));
  let x = 0;
  for (const lines of columns) {
    const some = lines.map((text, i) => ({ x, y: ABOVE * look.em + i * look.row, text, em: emOf(text, look) }));
    texts.push(...some);
    x += Math.max(...some.map((t) => widthEm(t.text) * t.em)) + look.gap;
  }
  return rows ? { w: x - look.gap, h: (rows - 1) * look.row + (ABOVE + BELOW) * look.em, texts } : null;
}

/**
 * The size and the steel belong to the cabinet: in the next one they are others. So the app finds them in a line: three numbers with
 * an × between them that are the size of this cabinet, and the number behind "เหล็กหนา" (so thick is its steel). Any other number
 * stays. In a saved line there are marks in their place: one line is right for every size of a series then.
 */
interface Numbers { size: readonly string[]; steel: string }
const MARKS: Numbers = { size: ["{W}", "{H}", "{D}"], steel: "{T}" };
/** As long as nobody knows how thick it is. People write it the same way, also X.X */
const OPEN = "X";
const numbersOf = ({ width_mm, height_mm, depth_mm, geometry: { steel_mm } }: Cabinet): Numbers => ({ size: [width_mm, height_mm, depth_mm].map(String), steel: steel_mm ? String(steel_mm) : OPEN });

const plain = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sizeIn = ({ size }: Numbers): RegExp => new RegExp(`(^|[^\\d.,])${size.map(plain).join("(\\s*[x×X✕*]\\s*)")}(?!\\d|[.,]\\d)`, "g");
const steelIn = ({ steel }: Numbers): RegExp => new RegExp(`(เหล็ก\\s*หนา\\s*)(?:${plain(steel)}|X(?:\\.X)?)(?=\\s*(?:mm|มม))`, "g");
const swap = (text: string, from: Numbers, to: Numbers): string => text
  .replace(sizeIn(from), (_all, before: string, x1: string, x2: string) => `${before}${to.size[0]}${x1}${to.size[1]}${x2}${to.size[2]}`)
  .replace(steelIn(from), (_all, before: string) => `${before}${to.steel}`);

export const sizeLine = (c: Cabinet): string => `ขนาด ${numbersOf(c).size.join(" × ")} mm.`;
export const steelLine = (c: Cabinet): string => `เหล็กหนา ${numbersOf(c).steel} mm.`;
const isSize = (text: string, c: Cabinet): boolean => sizeIn(numbersOf(c)).test(text);
const isSteel = (text: string): boolean => /เหล็ก\s*หนา/.test(text);

/** This text in the first empty box. The same cabinet = all ten are full. */
function add(c: LayoutCabinet, text: string): LayoutCabinet {
  const at = boxesOf(c).findIndex((t) => !cleanLine(t));
  return at < 0 ? c : setLine(c, at, text);
}
export const addSize = (c: LayoutCabinet): LayoutCabinet => (boxesOf(c).some((t) => isSize(t, c.drawing)) ? c : add(c, sizeLine(c.drawing)));
export const addSteel = (c: LayoutCabinet): LayoutCabinet => (boxesOf(c).some(isSteel) ? c : add(c, steelLine(c.drawing)));

/** After another cabinet was chosen: its size and its steel in the lines. All the rest stays as somebody typed it. */
export const linesAfter = (c: LayoutCabinet, before: Cabinet): LayoutCabinet =>
  (c.lines ? { ...c, lines: c.lines.map((t) => swap(t, numbersOf(before), numbersOf(c.drawing))) } : c);

/** What the team saves for a series: every line in its box, with the marks. */
export const toSaved = (c: LayoutCabinet): string[] => withLines(c, boxesOf(c).map((t) => swap(cleanLine(t), numbersOf(c.drawing), MARKS))).lines ?? [];
/** …and as they are in this cabinet. */
export const fromSaved = (saved: readonly string[], c: Cabinet): string[] => saved.slice(0, MOST_LINES).map((t) => cleanLine(swap(t, MARKS, numbersOf(c))));

/** Two lines that say the same, however somebody writes an × or a space. */
const same = (text: string): string => cleanLine(text).toLowerCase().replace(/[×✕*]/g, "x").replace(/\s|\.(?!\d)/g, "");
/** The saved lines that are not here yet, each in its own box. If that is taken: in the next empty one of its column, else in any. What
 *  somebody typed is never touched. The same cabinet = there is nothing to add. */
export function addSaved(c: LayoutCabinet, saved: readonly string[]): LayoutCabinet {
  const boxes = boxesOf(c), there = new Set(boxes.map(same)), all = boxes.map((_, i) => i);
  let more = false;
  fromSaved(saved, c.drawing).forEach((text, i) => {
    if (!text || there.has(same(text))) return;
    const column = all.filter((k) => (k < ROWS) === (i < ROWS)), at = [i, ...column.filter((k) => k > i), ...column, ...all].find((k) => !cleanLine(boxes[k]));
    if (at === undefined) return;
    boxes[at] = text;
    there.add(same(text));
    more = true;
  });
  return more ? withLines(c, boxes) : c;
}
/** Saved lines that nobody has here: they would be gone if these were saved in their place. */
export const lostBySaving = (c: LayoutCabinet, saved: readonly string[]): string[] => {
  const now = new Set(boxesOf(c).map(same));
  return fromSaved(saved, c.drawing).filter((t) => t && !now.has(same(t)));
};

/** Several lines from somewhere else: the first one into this box, the others into the empty ones after it. `left` = so many had no room. */
export function pasteLines(c: LayoutCabinet, i: number, first: string, others: readonly string[]): { cabinet: LayoutCabinet; last: number; left: number } {
  const boxes = boxesOf(c), more = others.map(cleanLine).filter(Boolean);
  boxes[i] = first;
  let last = i;
  for (let k = i + 1; k < MOST_LINES && more.length; k++) if (!cleanLine(boxes[k])) { boxes[k] = more.shift()!; last = k; }
  return { cabinet: withLines(c, boxes), last, left: more.length };
}

/** An X in place of a number. */
const isOpen = (text: string): boolean => /(^|[^A-Za-z\d])X\s*(mm|มม)/.test(text);
/** Where somebody who opens them wants to type: a number is missing there, else the first empty box. */
export function firstBox(c: HasLines): number {
  const boxes = boxesOf(c).map(cleanLine), open = boxes.findIndex(isOpen);
  return open < 0 ? Math.max(0, boxes.indexOf("")) : open;
}

/** What somebody has to look at, in words. */
export function specIssues({ lines = [] }: HasLines): string[] {
  const more = lines.slice(MOST_LINES).filter((t) => cleanLine(t)).length;
  return [
    ...lines.map(cleanLine).filter(isOpen).map((t) => `the spec line "${t}" still has an X in it. Type the number`),
    ...(more ? [`there are ${more} more spec lines than this app can print. Open the project with a newer version`] : []),
  ];
}
