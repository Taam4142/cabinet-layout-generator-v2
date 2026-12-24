/**
 * A number that counts when you press Enter or leave the field, not on every letter: typing 250
 * passes through 2 and 25. The arrow keys and the small spinner buttons count at once, Escape puts
 * the old number back. It also counts when the field disappears while you type (a click on a part
 * swaps the panel before the browser tells the field that you left it).
 */
import { useEffect, useRef, useState } from "react";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "type" | "onChange" | "onBlur" | "onKeyDown"> & {
  value: number;
  /** A finished number, different from `value`. */
  onCommit: (v: number) => void;
  /** After Enter, Escape or leaving the field (for a box that closes itself). */
  onDone?: () => void;
};

/** Typed (or pasted, or deleted) text. Arrow keys and spinner send no inputType, in Firefox "insertReplacementText". */
const isTyping = (e: Event) => {
  const t = (e as InputEvent).inputType;
  return !!t && t !== "insertReplacementText";
};

export default function NumberInput({ value, onCommit, onDone, ...rest }: Props) {
  const [text, setText] = useState<string | null>(null); // null = show `value`
  const typed = useRef<string | null>(null); // the same, for the moment the field disappears
  const put = (t: string | null) => { typed.current = t; setText(t); };

  const finish = () => {
    const v = parseFloat(typed.current ?? "");
    put(null);
    if (Number.isFinite(v) && v !== value) onCommit(v);
  };
  const latest = useRef(finish);
  useEffect(() => { latest.current = finish; });
  useEffect(() => () => { if (typed.current !== null) latest.current(); }, []);

  return (
    <input {...rest} type="number" value={text ?? value}
      onChange={(e) => {
        put(e.target.value);
        if (!isTyping(e.nativeEvent)) finish();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish();
        else if (e.key === "Escape") put(null);
        else return;
        onDone?.();
      }}
      onBlur={() => { finish(); onDone?.(); }} />
  );
}
