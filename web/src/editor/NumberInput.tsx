/**
 * A number that counts when you press Enter or leave the field, not on every letter (see useTyped):
 * typing 250 passes through 2 and 25. The arrow keys and the small spinner buttons count at once.
 */
import { useTyped } from "./useTyped";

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
  const typed = useTyped(String(value), (t) => {
    const v = parseFloat(t);
    if (Number.isFinite(v) && v !== value) onCommit(v);
  });
  return (
    <input {...rest} type="number" value={typed.value}
      onChange={(e) => {
        typed.put(e.target.value);
        if (!isTyping(e.nativeEvent)) typed.finish();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") typed.finish();
        else if (e.key === "Escape") typed.put(null);
        else return;
        onDone?.();
      }}
      onBlur={() => { typed.finish(); onDone?.(); }} />
  );
}
