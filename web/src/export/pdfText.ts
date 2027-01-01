/**
 * Text for the PDF that the built-in Arial can't print: Thai, and symbols like Ω ≤ →.
 *
 * A browser (screen, PNG, SVG) picks the letter shape that fits its neighbours by itself: the
 * tone mark in "ที่" moves up to clear the vowel, marks on the tall ป ฝ ฟ move left. jsPDF prints
 * one fixed shape per character, so those marks landed on top of each other. The bundled font has
 * the right shapes, but no character leads to them. So they get private codes here, and the font's
 * own rules (Sarabun's GSUB/GPOS tables) choose them before the text reaches the PDF writer.
 *
 * Centring is worked out here too: svg2pdf measures text with whatever font the BROWSER has,
 * which is not the font that gets printed.
 */

import { THAI_FONT } from "../model/sheet";

/** The face name registered with jsPDF. */
export const PDF_FONT = "Sarabun";

/** The parts of jsPDF's parsed TTF that we use. */
export interface PdfFont {
  cmap: { unicode: { codeMap: Record<number, number> } };
  post: { glyphNameIndex: number[]; names: string[] };
  toUnicode: Record<number, number>;
  widthOfString(text: string, size: number, charSpace: number): number;
}

/** What the built-in Arial can print (Windows-1252). ONE other character garbles the whole text. */
const BUILT_IN = /^[ -~\u00a0-ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;
/** Symbols the bundled font only has under another code. */
const SAME_SIGN: Record<string, string> = { "\u2126": "Ω", "⌀": "Ø", "∅": "Ø" };

const UPPER = "ัิีึื็ํ";  // vowels and marks that sit on the letter
const LOWER = "ฺุู";       // …and under it
const TONES = "่้๊๋์";
const TALL = "ปฝฟ";       // their stem pushes marks to the left
/** Letters that lose a tail, or get lower, to make room for a mark. */
const SHORT: Record<string, string> = {
  ญ: "yoYingthai.less", ฐ: "thoThanthai.less", ฎ: "doChadathai.short", ฏ: "toPatakthai.short",
  ฤ: "uni0E24.short", ฦ: "uni0E26.short", ฬ: "loChulathai.short",
};
/** How far a raised tone mark moves left (1/1000 em) to sit over this vowel: [normal, on ป ฝ ฟ]. */
const TONE_SHIFT: Record<string, [number, number]> = {
  "ั": [0, 163], "ิ": [0, 140], "ี": [0, 147], "ึ": [0, 157], "ื": [59, 205], "็": [159, 247], "ํ": [0, 245],
};

/** Private codes for the font's extra shapes: one block per form + the low byte of the Thai code. */
const BLOCK = { small: 0xe000, narrow: 0xe100, short: 0xe200 };
type Form = keyof typeof BLOCK;
const shape = (ch: string, form: Form): string => String.fromCharCode(BLOCK[form] | (ch.charCodeAt(0) & 0xff));

/** Give the font's extra shapes their private codes (glyphs are found by name, not by number). */
export function addThaiShapes(font: PdfFont): void {
  const glyphs = new Map(font.post.glyphNameIndex.map((n, id) => [font.post.names[n - 258], id]));
  for (let code = 0x0e01; code <= 0x0e4e; code++) {
    const ch = String.fromCharCode(code);
    const uni = `uni0E${(code & 0xff).toString(16).toUpperCase().padStart(2, "0")}`;
    for (const [form, name] of Object.entries({ small: `${uni}.small`, narrow: `${uni}.narrow`, short: SHORT[ch] })) {
      const id = glyphs.get(name);
      if (id) font.cmap.unicode.codeMap[shape(ch, form as Form).charCodeAt(0)] = id;
    }
  }
}

export interface Piece {
  text: string;
  /** move this piece left by dx/1000 em (marks take no width, so nothing after it moves) */
  dx: number;
}

/** Choose the letter shapes for one line of text. */
export function shapeThai(text: string): Piece[] {
  const pieces: Piece[] = [{ text: "", dx: 0 }];
  const put = (s: string, dx = 0) => {
    const last = pieces[pieces.length - 1];
    if (last.dx === dx) last.text += s;
    else pieces.push({ text: s, dx });
  };
  const chars = [...text];
  let base = "";   // the letter that carries the marks
  let above = "";  // the vowel or mark already on top of it
  chars.forEach((ch, i) => {
    const next = chars[i + 1] ?? "";
    const tall = base !== "" && TALL.includes(base);
    if (TONES.includes(ch)) {
      const under = next === "ำ" ? "ํ" : above; // ำ puts its ring under the tone mark
      if (under) put(shape(ch, "small"), TONE_SHIFT[under]?.[tall ? 1 : 0] ?? 0);
      else put(tall ? shape(ch, "narrow") : ch);
      above = ch;
    } else if (UPPER.includes(ch)) {
      put(tall ? shape(ch, "narrow") : ch);
      above = ch;
    } else if (LOWER.includes(ch)) {
      put(base !== "" && "ฎฏฤฦ".includes(base) ? shape(ch, "small") : ch);
    } else if (ch === "ำ" && tall) {
      put(shape("ํ", "narrow") + "า");
    } else {
      const marks = UPPER + TONES + "ำ";
      const after = LOWER.includes(next) ? chars[i + 2] ?? "" : next;
      const cramped = ch === "ฬ" ? after !== "" && marks.includes(after) : next !== "" && LOWER.includes(next);
      put(ch in SHORT && cramped ? shape(ch, "short") : ch);
      base = ch;
      above = "";
    }
  });
  return pieces.filter((p) => p.text);
}

const TEXT_EL = /<text ([^>]*)>([^<]*)<\/text>/g;
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Does any text on this page need the bundled font? (If not, the PDF stays pure Arial and small.) */
export const needsPdfFont = (svg: string): boolean =>
  [...svg.matchAll(TEXT_EL)].some((m) => !BUILT_IN.test(unesc(m[2])));

/** The bundled font has no bold letters (asked for them, the PDF writer takes another font, without Thai). So a bold text is
 *  printed twice, the second one so many em further right. */
const BOLD_BY = 0.03;

/** Rewrite those texts: the right shapes, placed by the printed font's own letter widths. */
export function setInPdfFont(svg: string, font: PdfFont): string {
  return svg.replace(TEXT_EL, (whole, attrs: string, content: string) => {
    const raw = unesc(content);
    if (BUILT_IN.test(raw) && !attrs.includes(`"${THAI_FONT}"`)) return whole; // one that stands beside Thai lines looks like them
    // a sign the font doesn't have prints as "?": jsPDF would drop it without a word
    const known = [...raw.trim().replace(/\s+/g, " ")]
      .map((c) => SAME_SIGN[c] ?? c)
      .map((c) => (c.length === 1 && font.cmap.unicode.codeMap[c.charCodeAt(0)] ? c : "?"));
    const attr = (name: string) => new RegExp(`(?:^| )${name}="([^"]*)"`).exec(attrs)?.[1];
    const size = Number(attr("font-size"));
    const pieces = shapeThai(known.join("")).map((p) => ({ ...p, w: font.widthOfString(p.text, size, 0) }));
    const total = pieces.reduce((sum, p) => sum + p.w, 0);
    const anchor = attr("text-anchor"), start = Number(attr("x")) - (anchor === "middle" ? total / 2 : anchor === "end" ? total : 0);
    const rest = attrs.replace(/(?:^| )(?:text-anchor|font-family|font-weight)="[^"]*"/g, "").trim();
    const write = (by: number) => {
      let x = start + by * size;
      const spans = pieces.map((p) => {
        const at = x - (p.dx / 1000) * size;
        x += p.w;
        return `<tspan x="${+at.toFixed(4)}">${esc(p.text)}</tspan>`;
      });
      return `<text ${rest} text-anchor="start" font-family="${PDF_FONT}">${spans.join("")}</text>`;
    };
    return attr("font-weight") === "bold" ? write(-BOLD_BY / 2) + write(BOLD_BY / 2) : write(0);
  });
}

/** Tell the PDF which real character each private shape stands for, so text can be searched and copied. */
export function restoreCharacters(font: PdfFont): void {
  for (const [glyph, code] of Object.entries(font.toUnicode))
    if (code >= BLOCK.small && code <= (BLOCK.short | 0xff)) font.toUnicode[Number(glyph)] = 0x0e00 | (code & 0xff);
}
