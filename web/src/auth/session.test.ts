import { describe, expect, it } from "vitest";
import { nextAuth, saidNo, SIGNED_OUT, type AuthState } from "./session";

const START: AuthState = { status: "loading", userId: null, email: null, profile: null };
const anna = { id: "a", email: "anna@example.com" }, ben = { id: "b", email: "ben@example.com" };
const profile = { ...anna, display_name: "Anna", is_admin: false };
const READY = nextAuth(START, { user: anna, profile });

describe("signing in, with and without an answer from the server", () => {
  it("an answer decides: on the list, not on the list, nobody signed in", () => {
    expect(READY).toEqual({ status: "ready", userId: "a", email: "anna@example.com", profile });
    expect(nextAuth(START, { user: anna, profile: null })).toMatchObject({ status: "no_access", email: "anna@example.com" });
    expect(nextAuth(START, { user: null })).toEqual(SIGNED_OUT);
  });

  it("no answer at the start is not 'you may not': it says so, and a later answer decides", () => {
    const waiting = nextAuth(START, { user: anna });
    expect(waiting).toMatchObject({ status: "no_answer", email: "anna@example.com" });
    expect(nextAuth(START, { user: undefined }).status).toBe("no_answer"); // not even the session could be renewed
    expect(nextAuth(waiting, { user: anna })).toBe(waiting);
    expect(nextAuth(waiting, { user: anna, profile })).toEqual(READY);
  });

  it("no answer later changes nothing: the editor stays open", () => {
    for (const check of [{ user: anna }, { user: undefined }]) {
      expect(nextAuth(READY, check)).toBe(READY);
      for (const local of [{ ...READY, status: "offline", profile: null }, { ...START, status: "offline" }] as AuthState[]) {
        expect(nextAuth(local, check)).toBe(local);
      }
      expect(nextAuth(SIGNED_OUT, { user: undefined })).toBe(SIGNED_OUT);
    }
  });

  it("not on the list, then on it: the next check opens the editor, and without an answer it isn't said again", () => {
    const refused = nextAuth(START, { user: anna, profile: null });
    expect(nextAuth(refused, { user: anna, profile })).toEqual(READY);
    for (const check of [{ user: anna }, { user: undefined }]) {
      expect(nextAuth(refused, check)).toMatchObject({ status: "no_answer", email: "anna@example.com" });
    }
  });

  it("working without the server ends when it answers", () => {
    expect(nextAuth({ ...READY, status: "offline", profile: null }, { user: anna, profile })).toEqual(READY);
  });

  it("a real 'no' still counts: taken off the list, signed out, or somebody else in another tab", () => {
    expect(nextAuth(READY, { user: anna, profile: null }).status).toBe("no_access");
    expect(nextAuth(READY, { user: null })).toEqual(SIGNED_OUT);
    expect(nextAuth(READY, { user: ben })).toEqual({ status: "no_answer", userId: "b", email: "ben@example.com", profile: null });
  });

  it("an empty list is asked about first: only a clear 'no' means that this person is out", () => {
    expect([{ user: anna, profile: null }, { user: null }].map(saidNo)).toEqual([true, true]);
    expect([{ user: anna, profile }, { user: anna }, { user: undefined }].map(saidNo)).toEqual([false, false, false]);
  });
});
