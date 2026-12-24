/**
 * Safety copy of unsaved work in localStorage (RISK_REVIEW R2, R6-5): it survives a crash, a refresh or
 * a closed tab. Best effort by design: a full or blocked storage is no error (the real place is the
 * cloud save or the ⬇ file). Holds only the layout's own parts; shared parts come from the catalog.
 *
 * Every editor has a slot of its own and holds a lock with the slot's name while it is open. So a slot
 * without a holder was left behind by a tab that is gone, and only such a draft is offered.
 */
import type { LayoutModel, Library } from "../model/types";
import type { OpenRow } from "./projectStore";

const PREFIX = "clg.draft.v2:";
const OLD_KEY = "clg.draft.v1"; // until December 2026: one slot for all tabs, without the saved version

export interface Draft {
  model: LayoutModel;
  /** The layout's own parts only (custom parts, uploads that aren't shared). */
  library: Library;
  /** The saved layout it belongs to, with the version it started from: Save must still notice a newer one. */
  row: OpenRow | null;
  /** Whose work it is; not offered to somebody else on the same computer. */
  userId: string | null;
  savedAt: string; // ISO
}

/** A draft that a closed tab left behind. Nobody else gets it until one of these is called. */
export interface FoundDraft {
  draft: Draft;
  /** It is open here now: this editor goes on with its slot. */
  adopt(): void;
  discard(): void;
  /** Not now: offer it at the next start. */
  leave(): void;
}

export interface DraftSlot {
  save(d: Omit<Draft, "savedAt">): void;
  clear(): void;
  /** The editor closes: keep the draft, but let another one offer it. */
  close(): void;
  /** The newest draft that a closed tab left behind. */
  next(userId: string | null): Promise<FoundDraft | null>;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
type Release = () => void;
/** Hold a name until release() or until the tab is gone; null = another open tab holds it. */
type Hold = (name: string) => Promise<Release | null>;

/** Waits a second before it gives up: a page that is being refreshed may let go a moment late.
 *  Without Web Locks (old browser, http) every slot counts as left behind. */
const holdLock: Hold = (name) => {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((got) => {
    const giveUp = new AbortController();
    const t = setTimeout(() => giveUp.abort(), 1000);
    navigator.locks.request(name, { signal: giveUp.signal }, () => new Promise<void>((release) => {
      clearTimeout(t);
      got(() => release());
    })).catch(() => got(null));
  });
};

const newKey = () => `${PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** null = not a draft. Reads the old format too; its saved version is unknown, so Save will ask. */
function parse(raw: string | null): Draft | null {
  try {
    const d = JSON.parse(raw ?? "null") as (Partial<Draft> & { projectId?: string | null }) | null;
    if (!d?.model?.plate) return null;
    return {
      model: d.model, library: d.library ?? {},
      row: d.row ?? (d.projectId ? { id: d.projectId, folderId: null, base: null } : null),
      userId: d.userId ?? null, savedAt: d.savedAt ?? "",
    };
  } catch {
    return null;
  }
}

export function draftSlot(store: () => Store = () => localStorage, hold: Hold = holdLock): DraftSlot {
  let key = newKey();
  let held: Promise<Release | null> | null = null; // from the first write on

  const attempt = <T>(f: (s: Store) => T, otherwise: T): T => {
    try { return f(store()); } catch { return otherwise; }
  };
  const read = (k: string) => attempt((s) => parse(s.getItem(k)), null);
  const drop = (k: string) => attempt((s) => s.removeItem(k), undefined);
  const letGo = () => { void held?.then((release) => release?.()); held = null; };

  /** Slots with a draft of this user, newest first. */
  const slots = (userId: string | null) => attempt((s) => {
    const keys = Array.from({ length: s.length }, (_, i) => s.key(i) ?? "");
    return keys.filter((k) => k !== key && (k === OLD_KEY || k.startsWith(PREFIX)))
      .map((k) => ({ k, d: read(k) }))
      .filter(({ d }) => d && (!d.userId || !userId || d.userId === userId))
      .sort((a, b) => b.d!.savedAt.localeCompare(a.d!.savedAt))
      .map(({ k }) => k);
  }, [] as string[]);

  return {
    save(d) {
      held ??= hold(key); // before the write: whoever sees this draft then queues behind us
      const draft: Draft = { ...d, savedAt: new Date().toISOString() };
      attempt((s) => s.setItem(key, JSON.stringify(draft)), undefined);
    },
    clear: () => drop(key),
    close: letGo,
    async next(userId) {
      for (const k of slots(userId)) {
        const release = await hold(k);
        if (!release) continue; // its tab is still open
        const draft = read(k); // again: that tab may have written or saved while we waited
        if (!draft) { release(); continue; }
        return {
          draft,
          adopt() { drop(key); letGo(); key = k; held = Promise.resolve(release); },
          discard() { drop(k); release(); },
          leave: release,
        };
      }
      return null;
    },
  };
}
