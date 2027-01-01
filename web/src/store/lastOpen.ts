/**
 * Which saved layout is open in this tab, so that a refresh brings it back. In sessionStorage: another tab starts empty.
 *
 * It comes back only when the page before said that it was alive when it closed. A layout that stops the app
 * would come back after every refresh otherwise, and nobody could get out of that.
 */
const KEY = "clg.open.v1";

interface Kept {
  id: string;
  /** who had it open: somebody else on this computer starts empty */
  userId: string | null;
  /** the page was still running after this layout had opened */
  ok: boolean;
}

export interface LastOpen {
  /** This one is open now; null = none. */
  remember(id: string | null, userId: string | null): void;
  /** The page is closing, or in the background, and runs. */
  alive(): void;
  /** What was open before the refresh. */
  take(userId: string | null): string | null;
}

const TAB = "clg.tab.v1";
/** Which tab was in front before the refresh, in this tab of the browser. */
export const tabBefore = (): string | null => { try { return sessionStorage.getItem(TAB); } catch { return null; } };
export const keepTab = (tab: string): void => { try { sessionStorage.setItem(TAB, tab); } catch { /* the panel is in front then */ } };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function lastOpen(store: () => Store = () => sessionStorage): LastOpen {
  // a browser that blocks the storage: every refresh starts empty, nothing else is lost
  const read = (): Kept | null => { try { return JSON.parse(store().getItem(KEY) ?? "null") as Kept | null; } catch { return null; } };
  const write = (k: Kept | null) => {
    try { if (k) store().setItem(KEY, JSON.stringify(k)); else store().removeItem(KEY); } catch { /* see above */ }
  };
  return {
    remember: (id, userId) => write(id ? { id, userId, ok: false } : null),
    alive: () => { const k = read(); if (k) write({ ...k, ok: true }); },
    take(userId) {
      const k = read();
      if (!k?.ok || k.userId !== userId) return null;
      write({ ...k, ok: false });
      return k.id;
    },
  };
}
