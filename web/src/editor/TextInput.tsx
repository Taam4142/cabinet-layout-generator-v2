/** A text that counts when you press Enter or leave the field (see useTyped). */
import { useTyped } from "./useTyped";

export default function TextInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const typed = useTyped(value, (t) => { if (t !== value) onCommit(t); });
  return (
    <input type="text" value={typed.value} onChange={(e) => typed.put(e.target.value)} onBlur={typed.finish}
      onKeyDown={(e) => { if (e.key === "Enter") typed.finish(); else if (e.key === "Escape") typed.put(null); }} />
  );
}
