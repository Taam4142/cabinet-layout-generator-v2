/** Let the field you are typing in count now, as if you had left it (see useTyped): before a save, or when the page closes. */
import { flushSync } from "react-dom";

export function finishTyping(): void {
  const field = document.activeElement;
  if (field instanceof HTMLElement) flushSync(() => field.blur());
}
