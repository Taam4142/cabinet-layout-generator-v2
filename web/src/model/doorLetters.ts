/**
 * The letters on the doors (pure): on a name plate, and under a part. Those on a plate are engraved, so they are as large as the
 * plate allows. Those under a part are for the reader of the sheet, so they are as large as the paper needs: `mm` = so many mm of
 * the drawing are 1 mm there.
 */
import type { Box, Size } from "./geometry";
import { ARIAL_CAP_PER_EM, fitCell, widthEm } from "./sheet";

export interface Letters {
  text: string;
  em: number;
  /** The line that they stand on, from the top of the cabinet (on a plate: of the plate). */
  y: number;
  bold?: true;
}

/** How high the capitals are on a plate with 1, 2 or 3 lines, as a share of its height. After the engineer's design. */
const CAPITALS = [[0.34], [0.245, 0.175], [0.2, 0.15, 0.15]];
/** Bold ones are that much wider. */
const BOLD = 1.08;

/** The lines of a name plate, the first one bold. One that is too long gets smaller letters. */
export function plateLetters(text: string, { w, h }: Size): Letters[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 3), capitals = CAPITALS[lines.length - 1] ?? [];
  const air = (1 - capitals.reduce((sum, c) => sum + c, 0)) / (lines.length + 1.8); // between two lines. Above and below there is 1.4 times as much
  let top = 1.4 * air;
  return lines.map((line, i) => {
    const em = Math.min((capitals[i] * h) / ARIAL_CAP_PER_EM, (0.92 * w) / (widthEm(line) * (i ? 1 : BOLD)));
    const y = (top + capitals[i] / 2) * h + (em * ARIAL_CAP_PER_EM) / 2;
    top += capitals[i] + air;
    return { text: line, em, y, ...(i === 0 && { bold: true as const }) };
  });
}

/** mm on the paper: the letters under a part, and the air above them. The next line is so many em below. */
const EM = 2.8, AIR = 0.94, NEXT_LINE = 1.2;

/** Something on a door, and what stands under it. "" = nothing. */
export interface Labelled { text: string; box: Box }

const below = ({ box }: Labelled): number => box.y + box.h;

/** So much room do so many lines need under a part. */
export const lettersHigh = (mm: number, lines = 1): number => (lines ? (2 * AIR + EM * (ARIAL_CAP_PER_EM + (lines - 1) * NEXT_LINE)) * mm : 0);

/** One line above or below something, as large as the others. */
export const lettersAbove = (text: string, box: Box, mm: number): Letters => ({ text, em: EM * mm, y: box.y - AIR * mm });
export const lettersBelow = (text: string, box: Box, mm: number): Letters => ({ text, em: EM * mm, y: box.y + box.h + (AIR + EM * ARIAL_CAP_PER_EM) * mm });

/** So wide can the text under a part be: less when the others are near. */
function roomFor(me: Labelled, all: readonly Labelled[], width: number, mm: number): number {
  const middle = me.box.x + me.box.w / 2, top = below(me), foot = top + lettersHigh(mm) - AIR * mm; // of the first line
  let room = 2 * Math.min(middle, width - middle);
  for (const o of all) {
    const { x, y, w } = o.box, far = Math.abs(x + w / 2 - middle); // 0 = itself
    if (y < foot && below(o) > top + 1 && far > w / 2) room = Math.min(room, 2 * (far - w / 2)); // it stands beside these letters
    else if (o.text && far > 0 && Math.abs(below(o) - top) < foot - top) room = Math.min(room, far); // its own ones do
  }
  return Math.max(room, me.box.w);
}

/** The text under a part: one line or two, with letters as large as those of the others in its row. `all` = everything on its door, itself too; `width` = of the door. */
export function lettersUnder(me: Labelled, all: readonly Labelled[], width: number, mm: number): Letters[] {
  if (!me.text) return [];
  const usual = EM * ARIAL_CAP_PER_EM * mm, row = all.filter((o) => Math.abs(below(o) - below(me)) < 2);
  const h = Math.min(...row.map((o) => fitCell(o.text, roomFor(o, all, width, mm), usual, true).h)), em = h / ARIAL_CAP_PER_EM;
  return fitCell(me.text, roomFor(me, all, width, mm), h, true).lines.map((line, i) => ({ text: line, em, y: below(me) + AIR * mm + h + i * NEXT_LINE * em }));
}
