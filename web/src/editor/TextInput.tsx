/** A text that counts when you press Enter or leave the field (see useTyped). */
import { useTyped } from "./useTyped";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "type" | "onChange" | "onBlur" | "onKeyDown"> & {
  value: string;
  /** A finished text, different from `value`. */
  onCommit: (v: string) => void;
};

export default function TextInput({ value, onCommit, ...rest }: Props) {
  const typed = useTyped(value, (t) => { if (t !== value) onCommit(t); });
  return (
    <input {...rest} type="text" value={typed.value} onChange={(e) => typed.put(e.target.value)} onBlur={typed.finish}
      onKeyDown={(e) => { if (e.key === "Enter") typed.finish(); else if (e.key === "Escape" && typed.cancel()) e.preventDefault(); }} />
  );
}
