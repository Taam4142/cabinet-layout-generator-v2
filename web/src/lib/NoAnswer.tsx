import { useEffect, useRef, useState } from "react";

const AGAIN_MS = 15_000;

/** The server didn't answer: says so, and keeps trying while it is on the screen (every 15 s, and at
 *  once when the internet or the tab comes back). Never show "there is none" instead: that is a guess. */
export default function NoAnswer({ children, onRetry }: { children: string; onRetry: () => Promise<unknown> }) {
  const latest = useRef(onRetry);
  useEffect(() => { latest.current = onRetry; });
  useEffect(() => {
    const again = () => { if (!document.hidden) void latest.current(); };
    const t = setInterval(again, AGAIN_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  const [trying, setTrying] = useState(false); // without internet a try takes some seconds
  async function tryNow() {
    setTrying(true);
    try { await onRetry(); } finally { setTrying(false); }
  }
  return (
    <p className="no-answer" role="alert">
      {children} The app keeps trying. <button type="button" disabled={trying} onClick={tryNow}>{trying ? "Trying…" : "Try now"}</button>
    </p>
  );
}
