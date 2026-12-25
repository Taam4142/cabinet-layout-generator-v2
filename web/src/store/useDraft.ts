/**
 * Keeps the safety copy (draft.ts) of the open layout, and offers what a closed or crashed tab left behind.
 */
import { useEffect, useRef, useState } from "react";
import { finishTyping } from "../editor/finishTyping";
import { draftSlot, type Draft } from "./draft";

interface Args {
  /** The unsaved work; null = everything is saved. The same object while nothing changes (useMemo). */
  draft: Omit<Draft, "savedAt"> | null;
  userId: string | null;
  /** The shared parts are loaded, so a draft can be opened. */
  mayAsk: boolean;
  /** Put it in the editor; false = that didn't work. */
  open: (d: Draft) => Promise<boolean>;
  /** The start is over and there was no draft, or nobody wanted it. */
  none: () => void;
}

export function useDraft({ draft, userId, mayAsk, open, none }: Args): void {
  const [slot] = useState(() => draftSlot());
  const latest = useRef({ draft, open, none });
  useEffect(() => { latest.current = { draft, open, none }; });

  // a copy exists only while something is unsaved
  useEffect(() => {
    if (!draft) { slot.clear(); return; }
    const t = setTimeout(() => slot.save(draft), 2000);
    return () => clearTimeout(t);
  }, [slot, draft]);

  // the page or the editor closes (refresh, sign-out) before these 2 seconds are over
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const save = () => { if (latest.current.draft) slot.save(latest.current.draft); };
    const leave = () => { finishTyping(); save(); };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      save();
      slot.close();
      mounted.current = false;
    };
  }, [slot]);

  const asked = useRef(false); // once per start
  useEffect(() => {
    if (asked.current || !mayAsk) return;
    asked.current = true;
    void (async () => {
      await new Promise((r) => setTimeout(r)); // let the app appear first: confirm() stops the page
      for (;;) {
        const found = await slot.next(userId);
        if (!found) {
          if (mounted.current && !latest.current.draft) latest.current.none();
          return;
        }
        // somebody already works here: replacing that would lose it. The draft waits for the next start.
        if (!mounted.current || latest.current.draft) { found.leave(); return; }
        const d = found.draft;
        const from = new Date(d.savedAt).toLocaleString();
        if (!window.confirm(`Restore your unsaved draft "${d.model.project?.name || "Untitled"}" from ${from}?\n\n(Cancel discards the draft.)`)) {
          found.discard();
          continue; // another tab may have left one too
        }
        if (await latest.current.open(d)) found.adopt(); else found.leave();
        return;
      }
    })();
  }, [slot, mayAsk, userId]);
}
