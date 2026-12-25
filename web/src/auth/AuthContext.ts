/** Auth context + types + the useAuth hook (kept separate from the provider component
 *  so the provider file only exports a component — react-refresh friendly). */
import { createContext, useContext } from "react";
import type { AuthState } from "./session";

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
}

export type OAuthProvider = "github" | "google";

export interface AuthValue extends AuthState {
  /** Ask the server again. */
  retry: () => Promise<void>;
  /** Use the editor without the server; it takes over by itself when it answers. */
  workOffline: () => void;
  signIn: (provider: OAuthProvider) => Promise<void>;
  signOut: () => Promise<void>;
  /** false = it wasn't stored. */
  setDisplayName: (name: string) => Promise<boolean>;
}

export const AuthCtx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(AuthCtx);
  if (!v) throw new Error("useAuth must be used within <AuthProvider>");
  return v;
}
