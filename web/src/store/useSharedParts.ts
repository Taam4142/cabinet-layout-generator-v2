/** React around sharedParts.ts: loads them after sign-in, and keeps trying while there is no answer. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { sharedParts, type SharedParts, type SharedPartsStore } from "./sharedParts";

const AGAIN_MS = 15_000;

export function useSharedParts(signedIn: boolean): SharedParts & { store: SharedPartsStore } {
  const [store] = useState(() => sharedParts());
  const now = useSyncExternalStore(store.watch, store.get);

  useEffect(() => { if (signedIn) void store.load(); }, [store, signedIn]);

  useEffect(() => {
    if (!signedIn || now.state !== "failed") return;
    const again = () => { if (!document.hidden) void store.load(); };
    const t = setInterval(again, AGAIN_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [store, signedIn, now.state]);

  // without a cloud there is nothing to wait for
  return { ...now, state: signedIn ? now.state : "ready", store };
}
