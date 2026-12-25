/**
 * Undo/redo as plain data (pure, tested): the steps before, the current state, the steps after.
 * One history belongs to ONE layout. Opening or starting another layout begins a new one, so
 * Undo can never bring back the previous drawing (and Save can't write it over this one).
 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const HISTORY_CAP = 100; // bounds memory

/** A new history: nothing to undo. */
export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** One more step. The same object again is not a step. `again`: it goes on with the step before (a held arrow key). */
export function commitStep<T>(h: History<T>, next: T, again = false): History<T> {
  if (next === h.present) return h;
  if (again && h.past.length > 0) return { ...h, present: next, future: [] };
  return { past: [...h.past, h.present].slice(-HISTORY_CAP), present: next, future: [] };
}

export function undoStep<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redoStep<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

/** Change every step at once, for a fact that isn't an edit (the copy's new name after Duplicate). */
export const rewriteSteps = <T>(h: History<T>, f: (v: T) => T): History<T> =>
  ({ past: h.past.map(f), present: f(h.present), future: h.future.map(f) });
