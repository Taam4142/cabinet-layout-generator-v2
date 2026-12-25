/** React around sharedParts.ts: loads them after sign-in. */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { AuthValue } from "../auth/AuthContext";
import { cloudEnabled } from "../lib/supabaseClient";
import { sharedParts, type SharedParts, type SharedPartsStore } from "./sharedParts";

export function useSharedParts({ status, retry }: AuthValue):
  SharedParts & { store: SharedPartsStore; retry: () => Promise<unknown> } {
  const signedIn = status === "ready";
  const [store] = useState(() => sharedParts());
  const now = useSyncExternalStore(store.watch, store.get);

  useEffect(() => { if (signedIn) void store.load(); }, [store, signedIn]);

  if (!cloudEnabled) return { ...now, state: "ready", store, retry }; // there is nothing to wait for
  // working without the server: the parts aren't here, and first it must say who this is
  return signedIn ? { ...now, store, retry: store.load } : { ...now, state: "failed", store, retry };
}
