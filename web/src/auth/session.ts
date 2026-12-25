/** Who is signed in, and may they work here? Pure, so every order of answers can be tested. */
import type { Profile } from "./AuthContext";

export type AuthStatus =
  | "loading"
  /** signed in, but the server didn't say yet if this person may work here */
  | "no_answer"
  /** work without the server: no cloud configured, or chosen while it doesn't answer */
  | "offline"
  | "signed_out"
  | "no_access"
  | "ready";

export interface AuthState {
  status: AuthStatus;
  userId: string | null;
  email: string | null; // signed-in email (whatever the status)
  profile: Profile | null; // non-null only when status === "ready"
}

export const SIGNED_OUT: AuthState = { status: "signed_out", userId: null, email: null, profile: null };

/** What the server said. `undefined` = it didn't answer, which is not the same as "no". */
export interface AuthCheck {
  /** null = nobody is signed in */
  user: { id: string; email?: string } | null | undefined;
  /** their entry on the access list; null = there is none */
  profile?: Profile | null;
}

/** Did the server say no: nobody is signed in, or not on the access list (any more)? */
export const saidNo = ({ user, profile }: AuthCheck) => user === null || profile === null;

/** Without an answer nobody knows more than before: an open editor stays open. "Not on the list" is no longer sure. */
export function nextAuth(now: AuthState, { user, profile }: AuthCheck): AuthState {
  if (user === null) return SIGNED_OUT;
  const waiting = now.status === "loading" || now.status === "no_access";
  if (user === undefined) return waiting ? { ...now, status: "no_answer" } : now;
  const who = { userId: user.id, email: user.email ?? null };
  if (profile === undefined) {
    const known = now.status === "offline" || (!waiting && now.userId === user.id);
    return known ? now : { ...who, status: "no_answer", profile: null };
  }
  return profile ? { ...who, status: "ready", profile } : { ...who, status: "no_access", profile: null };
}
