/** Buttons that stand in the top bar where there is room for them. On a smaller window they are a list behind one button. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

/** Is the window narrower than this? */
function useNarrower(px: number): boolean {
  const query = `(max-width: ${px - 1}px)`;
  const subscribe = useCallback((changed: () => void) => {
    const m = matchMedia(query);
    m.addEventListener("change", changed);
    return () => m.removeEventListener("change", changed);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

export default function Menu({ label, below, children }: { label: string; below: number; children: ReactNode }) {
  const small = useNarrower(below);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const close = () => { setOpen(false); box.current?.querySelector("button")?.focus(); };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  if (!small) return <span className="group">{children}</span>;
  return (
    <span className="group menu" ref={box}>
      <button type="button" className="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{label} ▾</button>
      {open && (
        <span className="menu-list" onClick={(e) => { if ((e.target as Element).closest("button, a")) close(); }}>{children}</span>
      )}
    </span>
  );
}
