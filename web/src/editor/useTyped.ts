/**
 * Text that counts when you press Enter or leave the field, not on every letter. Escape puts the old
 * one back. It also counts when the field disappears while you type (a click on a part swaps the panel
 * before the browser tells the field that you left it): then it belongs to what the field was for.
 */
import { useEffect, useRef, useState } from "react";

export function useTyped(shown: string, onFinish: (text: string) => void) {
  const [text, setText] = useState<string | null>(null); // null = show `shown`
  const typed = useRef<string | null>(null); // the same, for the moment the field disappears
  const put = (t: string | null) => { typed.current = t; setText(t); };

  const finish = () => {
    const t = typed.current;
    put(null);
    if (t !== null) onFinish(t);
  };
  /** Escape. false = nothing was typed, so the key may mean something else (close the window). */
  const cancel = () => {
    const had = typed.current !== null;
    put(null);
    return had;
  };
  const latest = useRef(finish);
  useEffect(() => { latest.current = finish; });
  useEffect(() => () => latest.current(), []);

  return { value: text ?? shown, put, finish, cancel };
}
