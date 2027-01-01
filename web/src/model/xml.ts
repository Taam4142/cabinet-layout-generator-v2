/** Text for an XML file (SVG, Excel). Without control characters: a text pasted from Word can bring some,
 *  and one of them makes the whole file unreadable. */
export const esc = (s: string): string =>
  String(s).replace(/(?![\t\n\r])[\p{Cc}\p{Cs}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
