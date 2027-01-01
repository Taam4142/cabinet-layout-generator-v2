/// <reference types="node" />
// (node builtins are used only here — the app tsconfig stays vite/client-only)
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { jsPDF } from "jspdf";
import { registerPdfFont } from "./pdfFont";
import { THAI_FONT } from "../model/sheet";
import { needsPdfFont, restoreCharacters, setInPdfFont, shapeThai, PDF_FONT, type PdfFont } from "./pdfText";

// the bundled font, straight from disk (the browser path fetches the same asset)
const b64 = readFileSync(join(__dirname, "../assets/Sarabun-Regular.ttf")).toString("base64");
const open = () => {
  const pdf = new jsPDF();
  return { pdf, font: registerPdfFont(pdf, b64) };
};
const { font } = open();
const glyph = (f: PdfFont, ch: string) => f.cmap.unicode.codeMap[ch.charCodeAt(0)] ?? 0;
/** the letter shapes chosen for a text, by the font's glyph names; "<163" = moved left 163/1000 em */
const shapes = (text: string) => shapeThai(text).flatMap((p) => [...p.text].map((ch) => {
  const name = font.post.names[font.post.glyphNameIndex[glyph(font, ch)] - 258] ?? "MISSING";
  return name.replace("uni0E", "") + (p.dx ? `<${p.dx}` : "");
})).join(" ");

describe("Thai letter shapes", () => {
  // Expected values come from HarfBuzz (the engine browsers use) on this same font. All 3,864
  // letter x vowel x tone x ำ combinations were compared once: same shapes, within 0.03 em.
  it.each([
    ["ที่", "17 35 48.small"],               // tone mark goes up, clear of the vowel
    ["ผู้", "1C 39 49"],                      // nothing above the letter: it stays low
    ["น้ำ", "19 49.small 33"],               // ำ has a ring that needs the lower place
    ["ปุ่ม", "1B 38 48.narrow 21"],          // ป has a tall stem: the mark moves left
    ["ปั๊ม", "1B 31.narrow 4A.small<163 21"], // both: up and left
    ["เครื่อง", "40 04 23 37 48.small<59 2D 07"],
    ["ป้ำ", "1B 49.small<245 4D.narrow 32"],
    ["นาฬิกา", "19 32 loChulathai.short 34 01 32"],
    ["กฎุ", "01 doChadathai.short 38.small"],
    ["ไฟฟ้า", "44 1F 1F 49.narrow 32"],
  ])("%s", (text, expected) => expect(shapes(text)).toBe(expected));

  it("the bundled font has every shape the rules can ask for", () => {
    for (let c = 0x0e01; c <= 0x0e2e; c++)
      for (const vowel of ["", ..."ัิีึื็ํฺุู"])
        for (const tone of ["", ..."่้๊๋์"])
          for (const end of ["ก", "ำ"])
            for (const p of shapeThai(String.fromCharCode(c) + vowel + tone + end))
              for (const ch of p.text) expect(glyph(font, ch), `U+${c.toString(16)} ${vowel}${tone}${end}`).toBeGreaterThan(0);
  });
});

describe("text in the PDF", () => {
  const el = (text: string, attrs = `x="100" y="20" font-size="10" text-anchor="middle"`) => `<text ${attrs}>${text}</text>`;

  it("ordinary text keeps the built-in Arial, so a Latin-only PDF embeds no font", () => {
    const svg = el("WIRE DUCT 60X60 MM") + el("24 V – 5 A · Ø10 ±0.5 °C &amp; “q”");
    expect(needsPdfFont(svg)).toBe(false);
    expect(setInPdfFont(svg, font)).toBe(svg);
  });

  it("Thai is centred with the widths of the font that is printed", () => {
    const out = setInPdfFont(el("ตู้", `x="100" y="20" font-size="10" text-anchor="middle" transform="rotate(-90 100 20)"`), font);
    const width = font.widthOfString("ต", 10, 0); // the vowel and tone mark take no room
    const x = Number(/<tspan x="([^"]+)"/.exec(out)![1]);
    expect(x).toBeCloseTo(100 - width / 2, 3);
    expect(out).toContain(`font-family="${PDF_FONT}"`);
    expect(out).toContain(`text-anchor="start"`);
    expect(out).toContain(`transform="rotate(-90 100 20)"`);
    expect(out.match(/text-anchor/g)).toHaveLength(1);
    const end = setInPdfFont(el("ตู้", `x="100" y="20" font-size="10" text-anchor="end"`), font);
    expect(Number(/<tspan x="([^"]+)"/.exec(end)![1])).toBeCloseTo(100 - width, 3);
  });

  it("a bold text in Thai is printed twice, a little beside each other: the font has no bold letters", () => {
    const attrs = `x="100" y="20" font-size="10" text-anchor="middle"`, plain = setInPdfFont(el("ตู้", attrs), font), bold = setInPdfFont(el("ตู้", `${attrs} font-weight="bold"`), font);
    const at = (svg: string) => [...svg.matchAll(/<tspan x="([^"]+)"/g)].map((m) => Number(m[1])), [x] = at(plain), all = at(bold);
    expect(bold).not.toContain("font-weight");
    expect(bold.match(/<text /g)).toHaveLength(2);
    expect([all[0], all[all.length / 2]]).toEqual([expect.closeTo(x - 0.15, 3), expect.closeTo(x + 0.15, 3)]);
    expect(plain.match(/<text /g)).toHaveLength(1);
    const latin = el("PUMP", `${attrs} font-weight="bold"`);
    expect(setInPdfFont(latin, font)).toBe(latin); // Arial has them
  });

  it("a line that stands beside Thai ones is printed in their font, also without any Thai letter", () => {
    const attrs = `x="100" y="20" font-size="4.2" fill="#111" text-anchor="start"`, line = el("- Electro Galvanized Coated", `${attrs} font-family="${THAI_FONT}"`), out = setInPdfFont(line, font);
    expect(out).toContain(`font-family="${PDF_FONT}"`);
    expect([out.match(/font-family/g)!.length, Number(/<tspan x="([^"]+)"/.exec(out)![1])]).toEqual([1, 100]);
    expect(out.replace(/<[^>]+>/g, "")).toContain("Electro Galvanized Coated");
    expect(setInPdfFont(el("- Electro Galvanized Coated", attrs), font)).toBe(el("- Electro Galvanized Coated", attrs)); // alone it stays Arial
  });

  it("one sign Arial can't print no longer garbles the text around it", () => {
    for (const [text, kept] of [["10 kΩ", "10 kΩ"], ["10 k\u2126", "10 kΩ"], ["A → B ≤ 5", "A → B ≤ 5"], ["漢 &amp; &lt;1&gt;", "? &amp; &lt;1&gt;"]]) {
      expect(needsPdfFont(el(text))).toBe(true);
      expect(setInPdfFont(el(text), font)).toContain(`>${kept}</tspan>`);
    }
  });

  it("the PDF still holds the real Thai characters, so it can be searched and copied", () => {
    const { pdf, font: f } = open();
    pdf.setFont(PDF_FONT);
    for (const p of shapeThai("ปั๊มน้ำ ที่ตู้")) pdf.text(p.text, 20, 20);
    restoreCharacters(f);
    const written = new Set(Object.values(f.toUnicode).map((c) => String.fromCharCode(c)));
    expect(written).toEqual(new Set("ปั๊มน้ำ ที่ตู้"));
  });
});
