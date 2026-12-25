/** React around lastOpen.ts. Gives back: what was open before the refresh. */
import { useEffect, useRef, useState } from "react";
import { lastOpen } from "./lastOpen";

export function useLastOpen(openId: string | null, userId: string | null): () => string | null {
  const [tab] = useState(() => lastOpen());
  const before = useRef<string | null>(null); // the start doesn't count: nothing is open yet, and what was open still has to be read
  useEffect(() => {
    if (openId === before.current) return;
    before.current = openId;
    tab.remember(openId, userId);
  }, [tab, openId, userId]);

  // an app that stopped has no listeners any more
  useEffect(() => {
    window.addEventListener("pagehide", tab.alive);
    document.addEventListener("visibilitychange", tab.alive); // a phone may close a page in the background without a word
    return () => {
      window.removeEventListener("pagehide", tab.alive);
      document.removeEventListener("visibilitychange", tab.alive);
    };
  }, [tab]);
  return () => tab.take(userId);
}
