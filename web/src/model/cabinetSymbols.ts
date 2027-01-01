/**
 * The symbols for what a project adds to its cabinet (pure), in mm, written like all lines of a cabinet (cabinetLines.ts).
 * Nobody has a drawing of the handle and of the master key lock: they are made after pictures (engineer, 2026-12-31: "just
 * estimate it"). The switch is as large as the one that the engineer uses, the lamps are as long as makers write.
 * So these are signs for what is there and where. No size of them is ever printed.
 */

export const circle = (x: number, y: number, r: number): string =>
  `M${x + r} ${y}A${r} ${r} 0 0 1 ${x} ${y + r}A${r} ${r} 0 0 1 ${x - r} ${y}A${r} ${r} 0 0 1 ${x} ${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
export const rect = (x: number, y: number, w: number, h: number): string => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
/** With round corners. */
export const roundRect = (x: number, y: number, w: number, h: number, r: number): string =>
  `M${x + r} ${y}L${x + w - r} ${y}A${r} ${r} 0 0 1 ${x + w} ${y + r}L${x + w} ${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}L${x + r} ${y + h}A${r} ${r} 0 0 1 ${x} ${y + h - r}L${x} ${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;

/** A round plate, and a lever that hangs down in front of it. 0 = the middle of the plate. */
export const PLATE = 27.5, LEVER = 104;
export const HANDLE = `M10.6 25.38A${PLATE} ${PLATE} 0 0 0 ${PLATE} 0A${PLATE} ${PLATE} 0 0 0 0 -${PLATE}A${PLATE} ${PLATE} 0 0 0 -${PLATE} 0A${PLATE} ${PLATE} 0 0 0 -10.6 25.38`
  + `M-3 -22.5L-11.3 -2.3L-11.2 7L-5.7 ${LEVER}L5.7 ${LEVER}L11.2 7L11.3 -2.3L3 -22.5Z` + "M-11.2 7L0 9L11.2 7" + "M-6.4 92L6.4 92" + circle(0, -19, 2.6) + `M0 -16L0 ${LEVER}`;
/** From the side: the door begins at 0 and goes to the right. */
export const HANDLE_SIDE = rect(-6.5, -PLATE, 6.5, 2 * PLATE) + rect(-27.5, -12.3, 21, 24.6) + "M-12 -12.3L-12 12.3"
  + "M-27.5 -25.8L-42 -25.8L-42 10L-37 90L-31 102L-21 104.5L-21 98L-27.5 95Z" + "M-37.5 -25.8L-37.5 10L-34 90";

/** Half as high as the master key lock. */
export const KEY = 26;
/** Its part on the cabinet, beside the door: a tab with a hole for the padlock. 0 = the left edge of the cabinet. */
export const TAB = `M0 -${KEY}L-10 -${KEY}L-13 -24L-30 11L-30.5 18L-27 24L-20 ${KEY}L0 ${KEY}` + circle(-17, 13.5, 6.5);
/** …and the part on the door, with two bolts. */
export const TAB_AND_DOOR = `${TAB}M0 -${KEY}L34 -${KEY}L38 -22L38 22L34 ${KEY}L0 ${KEY}Z` + circle(21, -12.5, 11) + circle(21, 12.5, 11);
/** From the side: a door as thick as this, and the cabinet behind it. */
export const keySide = (door: number): string => rect(0, -KEY, door, 2 * KEY) + rect(door + 1, -KEY, 31, 2 * KEY) + circle(door + 17, -12.5, 11) + circle(door + 17, 12.5, 11)
  + "M0 -22L-5 -20L-7 -12.5L-5 -5L0 -3" + "M0 3L-5 5L-7 12.5L-5 20L0 22";

/** A limit switch with a roller on a lever. 0 = its top left corner, the roller is at the right. */
export const SWITCH_W = 50, SWITCH_H = 22, ROLLER = 61;
export const SWITCH = rect(0, 0, SWITCH_W, SWITCH_H) + `M0 4.5L${SWITCH_W} 4.5` + rect(18, 10, 36, 5.5) + circle(57.5, 12.75, 3.5);

/** On a door, from the front (after the engineer's design, 2026-12-27). 0 = the middle of the hole of 22 mm, the ring around it is 29. */
export const RING = 29;
const ring = circle(0, 0, RING / 2);
export const PILOT = `${ring}M-10.25 -10.25L10.25 10.25M10.25 -10.25L-10.25 10.25`;
export const BUTTON = ring + circle(0, 0, 9.5);
export const SELECTOR = `${ring}M-10.41 -8.58L-4.51 -12.71L10.41 8.58L4.51 12.71Z`;
/** A digit with all its bars, like an 8. */
const digit = (x: number, y: number, w: number, h: number): string => `M${x} ${y + h / 2}L${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}L${x} ${y + h / 2}L${x + w} ${y + h / 2}`;
/** A digital power meter of 96 × 96 (the engineer, 2027-01-01: a scale with a needle looked like an analog one): a display with two rows of
 *  digits, and four buttons below it. Its unit goes into the display, right of the digits: around there, and so wide can it be. */
export const METER = rect(-38, -38, 76, 56) + [-31, -6].flatMap((y) => [-31, -15, 1].map((x) => digit(x, y, 10, 17))).join("") + [-36, -16, 4, 24].map((x) => rect(x, 28, 12, 7)).join("");
export const METER_SIZE = 96, METER_UNIT = { x: 25, y: -10, w: 22 };

export interface Lamp { name: string; length: number; high: number; watt: number }
/** T8 with 8 W is the 600 mm size: 588.5 to 603 mm, with its holders 600. It has to lie in the cabinet, so not below 630 mm.
 *  T5 with 4 W is the usual one of 300 mm. null = too narrow for both. */
export const lampFor = (width: number): Lamp | null =>
  (width >= 630 ? { name: "LED T8", length: 600, high: 26, watt: 8 } : width >= 320 ? { name: "LED T5", length: 300, high: 24, watt: 4 } : null);

/** A lamp whose left end is at x, as far as the opening from `left` to `right` shows it: a tube between two holders. */
export function lampLines({ length, high }: Lamp, x: number, y: number, left: number, right: number): string {
  const holder = high, from = Math.max(x, left), to = Math.min(x + length, right);
  const upright = (at: number) => (at >= left && at <= right ? `M${at} ${y}L${at} ${y + high}` : "");
  const flat = (at: number, a: number, b: number) => `M${a} ${at}L${b} ${at}`;
  return flat(y, from, to) + flat(y + high, from, to) + [x, x + holder, x + length - holder, x + length].map(upright).join("")
    + flat(y + 3, Math.max(x + holder, left), Math.min(x + length - holder, right)) + flat(y + high - 3, Math.max(x + holder, left), Math.min(x + length - holder, right));
}
