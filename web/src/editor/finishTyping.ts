/**
 * Let the field you are typing in count now, as if you had left it (see useTyped): before a save, or when the page
 * closes. `stay`: the cursor goes back into it, else the next Backspace would delete the selected part.
 */
import { flushSync } from "react-dom";

export function finishTyping(stay = false): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement)) return;
  flushSync(() => field.blur());
  if (stay) field.focus();
}
