/**
 * "70,5" in a field for numbers (pure). The browser throws the comma away, and 705 is left. Three digits behind it are thousands, as in
 * 1,250. Everything else is a decimal point. `before` = what stood in the field when the comma was pressed.
 */
export function decimalComma(before: string, text: string): string {
  const behind = text.slice(before.length);
  return /^-?\d+$/.test(before) && text.startsWith(before) && /^\d+$/.test(behind) && behind.length !== 3 ? `${before}.${behind}` : text;
}

/** The same for a text that is pasted. null = there is nothing to change. */
export function pastedNumber(text: string): string | null {
  const [, before, behind] = /^\s*(-?\d+),(\d+)\s*(?:mm\.?)?\s*$/i.exec(text) ?? [];
  return before ? decimalComma(before, before + behind) : null;
}
