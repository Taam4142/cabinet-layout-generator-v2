/**
 * What may be in the drawing of a part (pure): lines, areas and their look, nothing else. It comes from the DXF service, but also out of
 * layout files and share links, and it goes into pages that other people open. So this is a list of what is known, not of what is bad.
 */
const SHAPES = new Set(["g", "defs", "clipPath", "use", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const LOOKS = new Set(["id", "class", "d", "points", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "r", "rx", "ry", "cx", "cy", "transform",
  "fill", "fill-rule", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit",
  "stroke-dasharray", "stroke-dashoffset", "opacity", "clip-path", "clip-rule", "href", "xlink:href"]);
/** Rules for classes, with plain values: no address, no import. */
const RULES = /^(?:\s*\.[\w-]+\s*\{[\w\s:;#.,%-]*\})*\s*$/;
const ATTRIBUTE = /\s+([\w:-]+)\s*=\s*("[^"<]*"|'[^'<]*')/g;
const TAG = /^<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)(\s*\/?)>$/;

/** Only to something in the same drawing. */
const inside = (name: string, value: string): boolean =>
  (/href$/.test(name) ? /^#[\w-]+$/.test(value) : !/url|:/i.test(value) || /^url\(#[\w-]+\)$/.test(value));

/** The same drawing without everything that isn't one. Every tag that it opens is closed again. */
export function onlyDrawing(markup: string): string {
  const open: string[] = [];
  const body = markup.replace(/<style[^<>]*>([^<]*)<\/style\s*>|<[^<>]*>|[^<>]+|[<>]/g, (piece, rules: string | undefined) => {
    if (rules !== undefined) return RULES.test(rules) ? `<style>${rules}</style>` : "";
    const [, end, name, attributes, empty] = TAG.exec(piece) ?? [];
    if (!SHAPES.has(name)) return ""; // texts, too: the service draws letters as lines
    if (end) {
      if (open.at(-1) !== name) return "";
      open.pop();
      return `</${name}>`;
    }
    if (!empty.includes("/")) open.push(name);
    return `<${name}${attributes.replace(ATTRIBUTE, (all, key: string, value: string) => (LOOKS.has(key) && inside(key, value.slice(1, -1)) ? all : ""))}${empty}>`;
  });
  return body + open.reverse().map((name) => `</${name}>`).join("");
}
