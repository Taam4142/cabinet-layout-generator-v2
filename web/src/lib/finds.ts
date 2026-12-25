/** Does a text have all the words somebody typed? Dashes, spaces and capitals don't count: "rtu07" finds "RTU-07". */
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

export function finds(typed: string, ...texts: (string | null | undefined)[]): boolean {
  const all = texts.map((t) => plain(t ?? "")).join(" ");
  return typed.split(/\s+/).every((word) => all.includes(plain(word)));
}
