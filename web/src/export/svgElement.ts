/**
 * A drawing as an element of this page, to make a PDF of it. Read as a picture (XML), never as a piece of a web page: what doesn't belong
 * into a drawing does nothing then, and is taken out. The names in it come from files and share links.
 */
import { Plain } from "../lib/why";

const SVG = "http://www.w3.org/2000/svg";
const NOT_DRAWN = /^(script|foreignObject|a|set|animate.*|iframe|handler|listener)$/i;

export function svgElement(svg: string): SVGSVGElement {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (root.localName !== "svg" || root.namespaceURI !== SVG || root.querySelector("parsererror")) {
    throw new Plain("The drawing can't be read, so there is no PDF. Show this to the admin, with the name of the layout.");
  }
  for (const e of [...root.querySelectorAll("*")]) {
    if (e.namespaceURI !== SVG || NOT_DRAWN.test(e.localName)) { e.remove(); continue; }
    for (const { name, value } of [...e.attributes]) {
      if (/^on/i.test(name) || (/href$/i.test(name) && !/^(#|data:image\/)/i.test(value.trim()))) e.removeAttribute(name);
    }
  }
  return document.importNode(root, true) as unknown as SVGSVGElement;
}
