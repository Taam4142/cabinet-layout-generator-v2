/**
 * Auth state for the editor. When cloud isn't configured (`supabase === null`)
 * the status is permanently "offline" and the app runs local-only. When it is
 * configured, a user must sign in AND have a profile (= be allow-listed) to reach
 * "ready"; signing in without an allow-listed email lands on "no_access". A server that
 * doesn't answer is neither: see session.ts.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { isAuthRefreshDiscardedError, isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { supabase, cloudEnabled } from "../lib/supabaseClient";
import { inOrder } from "../lib/inOrder";
import { changed } from "../store/changed";
import { AuthCtx, type AuthValue, type Profile } from "./AuthContext";
import { nextAuth, saidNo, type AuthCheck, type AuthState } from "./session";

/** `user`: who is signed in, if that is known already. */
async function ask(sb: NonNullable<typeof supabase>, user?: User | null): Promise<AuthCheck> {
  if (user === undefined) {
    const { data, error } = await sb.auth.getSession(); // may have to renew it on the server
    // the session is still there: only a try to renew it didn't work, or another tab did it at the same time
    if (isAuthRetryableFetchError(error) || isAuthRefreshDiscardedError(error)) return { user: undefined };
    user = data.session?.user ?? null;
  }
  if (!user) return { user: null };
  const { data, error } = await sb
    .from("profiles")
    .select("id,email,display_name,is_admin")
    .eq("id", user.id)
    .maybeSingle();
  return { user, profile: error ? undefined : (data as Profile | null) };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(
    { status: cloudEnabled ? "loading" : "offline", userId: null, email: null, profile: null });

  const [inTurn] = useState(inOrder);
  const check = useCallback(async (user?: User | null) => {
    if (!supabase) return true;
    const answer = ask(supabase, user).catch((): AuthCheck => ({ user: undefined })); // whatever went wrong: no answer
    await inTurn(answer, (a) => setState((now) => nextAuth(now, a)));
    return !saidNo(await answer);
  }, [inTurn]);

  useEffect(() => {
    if (!supabase) return; // status already starts "offline" (see useState initializer)
    void check();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // the first event says "nobody" without internet too; check() above knows the difference
      if (event !== "INITIAL_SESSION") void check(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, [check]);

  // renewing an old session is tried for half a minute: say after 8 s what the wait is about
  useEffect(() => {
    if (state.status !== "loading") return;
    const t = setTimeout(() => setState((now) => nextAuth(now, { user: undefined })), 8000);
    return () => clearTimeout(t);
  }, [state.status]);

  const { profile } = state;
  const value: AuthValue = {
    ...state,
    retry: check,
    workOffline: () => setState((now) => ({ ...now, status: "offline" })),
    signIn: async (provider) => {
      if (!supabase) return;
      await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } });
    },
    signOut: async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.signOut(); // done: onAuthStateChange above hears it
      if (error) window.alert("You are still signed in: the server didn't answer. Try again when the internet is back.");
    },
    setDisplayName: async (name) => {
      if (!supabase || !profile) return false;
      const ok = await changed(supabase.from("profiles").update({ display_name: name }).eq("id", profile.id).select("id"));
      if (ok) setState((now) => (now.profile ? { ...now, profile: { ...now.profile, display_name: name } } : now));
      return ok;
    },
  };

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
