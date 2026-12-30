/**
 * A number that counts when you press Enter or leave the field, not on every letter (see useTyped):
 * typing 250 passes through 2 and 25. The arrow keys and the small spinner buttons count at once.
 */
import { useRef } from "react";
import { useTyped } from "./useTyped";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "type" | "onChange" | "onBlur" | "onKeyDown"> & {
  /** null = not known yet, the field is empty */
  value: number | null;
  /** A finished number, different from `value`. `again`: a held arrow key goes on, it is the same Undo step. */
  onCommit: (v: number, again: boolean) => void;
  /** After Enter, Escape or leaving the field (for a box that closes itself). */
  onDone?: () => void;
  /** Arrow keys and spinner wait for Enter too: for a change that asks something or goes to the server. */
  lazy?: boolean;
};

/** Typed (or pasted, or deleted) text. Arrow keys and spinner send no inputType, in Firefox "insertReplacementText". */
const isTyping = (e: Event) => {
  const t = (e as InputEvent).inputType;
  return !!t && t !== "insertReplacementText";
};

export default function NumberInput({ value, onCommit, onDone, lazy, ...rest }: Props) {
  const stepping = useRef(false); // the change before this one was an arrow key or the spinner
  const typed = useTyped(String(value ?? ""), (t) => {
    const v = parseFloat(t);
    if (Number.isFinite(v) && v !== value) onCommit(v, stepping.current);
  });
  return (
    <input {...rest} type="number" value={typed.value}
      onChange={(e) => {
        typed.put(e.target.value);
        const step = !lazy && !isTyping(e.nativeEvent);
        if (step) typed.finish();
        stepping.current = step;
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault(); // else the same key press also clicks a button of the window that this number may open
          typed.finish();
        } else if (e.key === "Escape") {
          if (typed.cancel()) e.preventDefault();
        } else return;
        onDone?.();
      }}
      onBlur={() => { typed.finish(); stepping.current = false; onDone?.(); }} />
  );
}
