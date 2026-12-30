/** Files that are dropped anywhere in the window: beside a small box the browser opened them in a new tab. */
import { useEffect, useRef, useState } from "react";

interface Drop {
  take: (files: File[]) => void;
  /** not now: another window is open */
  busy?: () => boolean;
  /** A window in front of the page: it takes them before the page does. */
  inFront?: boolean;
}

/** true = files are over the window now. */
export function useFileDrop({ take, busy = () => false, inFront = false }: Drop): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef({ take, busy });
  useEffect(() => { latest.current = { take, busy }; });

  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const mine = (e: DragEvent) => { e.preventDefault(); if (inFront) e.stopPropagation(); };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      mine(e);
      const no = latest.current.busy();
      e.dataTransfer!.dropEffect = no ? "none" : "copy";
      setOver(!no);
    };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      mine(e);
      setOver(false);
      latest.current.take([...e.dataTransfer!.files]);
    };
    window.addEventListener("dragover", onOver, inFront);
    window.addEventListener("dragleave", onLeave, inFront);
    window.addEventListener("drop", onDrop, inFront);
    return () => {
      window.removeEventListener("dragover", onOver, inFront);
      window.removeEventListener("dragleave", onLeave, inFront);
      window.removeEventListener("drop", onDrop, inFront);
    };
  }, [inFront]);
  return over;
}
