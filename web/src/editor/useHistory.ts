/** React state around model/history.ts. */
import { useCallback, useState } from "react";
import { commitStep, redoStep, rewriteSteps, startHistory, undoStep, type History } from "../model/history";

export function useHistory<T>(init: () => T) {
  const [h, setH] = useState<History<T>>(() => startHistory(init()));

  /** An edit: one Undo step. */
  const commit = useCallback((edit: (cur: T) => T) => setH((s) => commitStep(s, edit(s.present))), []);
  /** Another layout: Undo starts again from here. */
  const reset = useCallback((next: T) => setH(startHistory(next)), []);
  /** Not an edit: changes every step (see rewriteSteps). */
  const rewrite = useCallback((f: (v: T) => T) => setH((s) => rewriteSteps(s, f)), []);
  const undo = useCallback(() => setH(undoStep), []);
  const redo = useCallback(() => setH(redoStep), []);

  return { present: h.present, commit, reset, rewrite, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
