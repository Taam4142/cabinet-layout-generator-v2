/**
 * The bundled font for the PDF exports.
 *
 * jsPDF's built-in fonts know Western letters only, and the engineer's real titles are Thai. We
 * bundle Sarabun (OFL — assets/Sarabun-OFL.txt), the standard Thai document font, and register it
 * on a jsPDF instance when a page needs it. Arial stays the default (the house font): which texts
 * switch, and how their letters are chosen and placed, is export/pdfText.ts.
 * Screen, PNG and SVG use the computer's own Thai font — visually close; the PDF is the shipped one.
 */
import type { jsPDF } from "jspdf";
import fontUrl from "../assets/Sarabun-Regular.ttf?url";
import { addThaiShapes, PDF_FONT, type PdfFont } from "./pdfText";

/** Register the Sarabun TTF (base64) on a jsPDF instance; the active font stays Arial.
 *  Split out so tests can feed the file straight from disk without the fetch. */
export function registerPdfFont(pdf: jsPDF, base64Ttf: string): PdfFont {
  const active = pdf.getFont();
  pdf.addFileToVFS("Sarabun-Regular.ttf", base64Ttf);
  pdf.addFont("Sarabun-Regular.ttf", PDF_FONT, "normal");
  const font = pdf.setFont(PDF_FONT, "normal").getFont().metadata as PdfFont;
  pdf.setFont(active.fontName, active.fontStyle);
  addThaiShapes(font);
  return font;
}

let cached: string | null = null; // fetched + encoded once per session

async function fontBase64(): Promise<string> {
  if (cached) return cached;
  const bytes = new Uint8Array(await (await fetch(fontUrl)).arrayBuffer());
  let bin = "";
  const CHUNK = 0x8000; // String.fromCharCode arg-count limit
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  cached = btoa(bin);
  return cached;
}

const registered = new WeakMap<jsPDF, PdfFont>();

/** The bundled font for this PDF: fetched and registered once, however many pages use it. */
export async function pdfFont(pdf: jsPDF): Promise<PdfFont> {
  let font = registered.get(pdf);
  if (!font) registered.set(pdf, (font = registerPdfFont(pdf, await fontBase64())));
  return font;
}
