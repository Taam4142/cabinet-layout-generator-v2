/**
 * Errors in words for people: what happened, and what to do. What a server, the browser or a library throws was
 * written for programmers ("TypeError: Failed to fetch", "JWT expired").
 */

/** An error whose message is for people already. */
export class Plain extends Error {}

export const SIGN_IN_AGAIN =
  "Your sign-in has run out. Press Sign out and sign in again. Unsaved work stays on this computer, and the app offers it to you.";

const KNOWN: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed|fetch failed|aborterror/i, "The server didn't answer. Check your internet connection and try again."],
  [/\bjwt\b|PGRST30[0-3]|refresh token/i, SIGN_IN_AGAIN],
  [/42501|row-level security|permission denied/i, "You are not allowed to do that. Ask the admin."],
  [/57014|statement timeout/i, "The server needed too long. Try again."],
];

/** Why something didn't work. A reason nobody expected keeps its own words: the admin needs them. */
export function why(e: unknown): string {
  if (e instanceof Plain) return e.message;
  const { message, code = "" } = (typeof e === "object" && e !== null ? e : { message: String(e) }) as { message?: string; code?: string };
  return KNOWN.find(([words]) => words.test(`${code} ${message}`))?.[1] ??
    `Try again. If that doesn't help, show the admin this: ${message || code || "no reason given"}`;
}
