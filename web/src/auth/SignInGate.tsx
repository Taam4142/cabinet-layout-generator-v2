/** Wraps the app: shows a sign-in / no-access / loading screen unless the user is
 *  ready (allow-listed) or the app is in offline (local-only) mode. */
import { useState, type ReactNode } from "react";
import NoAnswer from "../lib/NoAnswer";
import { useAuth } from "./AuthContext";
import "./auth.css";

function AppName() {
  return (
    <>
      <img className="auth-logo" src="/favicon.svg" width={64} height={64} alt="" />
      <h1 className="auth-title">Cabinet Layout Generator</h1>
    </>
  );
}

/** The admin has added the email: go on without signing in again. If not, say so, or the button seems to do nothing. */
function CheckAgain({ check }: { check: () => Promise<unknown> }) {
  const [state, setState] = useState<"new" | "busy" | "same">("new");
  async function press() {
    setState("busy");
    await check();
    setState("same"); // another answer closes this page
  }
  return (
    <>
      <button type="button" className="auth-btn" disabled={state === "busy"} onClick={press}>
        {state === "busy" ? "Checking…" : "Check again"}
      </button>
      <p className="auth-again" role="status">{state === "same" && "Not on the list yet."}</p>
    </>
  );
}

export function SignInGate({ children }: { children: ReactNode }) {
  const { status, userId, email, signIn, signOut, retry, workOffline } = useAuth();
  const [wasIn, setWasIn] = useState<string | null>(null); // who had the editor open before
  if (status === "ready" && wasIn !== userId) setWasIn(userId);

  // editor is usable when ready (allow-listed) or offline (no cloud configured, or chosen below)
  if (status === "offline" || status === "ready") return <>{children}</>;

  if (status === "loading") {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <div className="auth-spinner" aria-label="Connecting" />
          <p className="auth-sub">Connecting…</p>
        </div>
      </div>
    );
  }

  if (status === "no_answer") {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <AppName />
          <NoAnswer onRetry={retry}>The server doesn't answer. Check your internet connection.</NoAnswer>
          <p className="auth-sub">
            You can work without it: open and download layout files, and make PDFs. Saved layouts and shared
            parts come back when it answers.
          </p>
          <button type="button" className="auth-btn ghost" onClick={workOffline}>Work without the server</button>
        </div>
      </div>
    );
  }

  if (status === "no_access") {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <AppName />
          <p className="auth-sub">Signed in as <strong>{email}</strong></p>
          <p className="auth-warn">
            {wasIn === userId
              ? "This email isn't on the access list any more. If that is a mistake, ask the admin to add it, then press \"Check again\". Unsaved work stays on this computer, and the app offers it to you then."
              : "This email isn't on the access list. Ask the admin to add it, then press \"Check again\"."}
          </p>
          <CheckAgain check={retry} />
          <button type="button" className="auth-btn ghost" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  // signed_out
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <AppName />
        <p className="auth-sub">Sign in to open and save your team's layouts.</p>
        <div className="auth-providers">
          <button type="button" className="auth-btn" onClick={() => signIn("github")}>Continue with GitHub</button>
          <button type="button" className="auth-btn" onClick={() => signIn("google")}>Continue with Google</button>
        </div>
        <p className="auth-foot">Access is limited to approved emails.</p>
      </div>
    </div>
  );
}
