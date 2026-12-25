import { describe, expect, it } from "vitest";
import { Plain, SIGN_IN_AGAIN, why } from "./why";

describe("errors in words for people", () => {
  it.each([
    ["Chrome", new TypeError("Failed to fetch")],
    ["Firefox", new TypeError("NetworkError when attempting to fetch resource.")],
    ["Safari", new TypeError("Load failed")],
    ["the database client", { message: "TypeError: Failed to fetch", details: "at …", hint: "", code: "" }],
  ])("no internet, as %s says it", (_, e) => {
    expect(why(e)).toBe("The server didn't answer. Check your internet connection and try again.");
  });

  it("the sign-in has run out", () => {
    expect(why({ message: "JWT expired", code: "PGRST303" })).toBe(SIGN_IN_AGAIN);
    expect(why({ message: "invalid JWT: unable to parse", code: "" })).toBe(SIGN_IN_AGAIN);
  });

  it("the access rules say no; the server needs too long", () => {
    expect(why({ message: 'new row violates row-level security policy for table "projects"', code: "42501" })).toMatch(/not allowed/);
    expect(why({ message: "canceling statement due to statement timeout", code: "57014" })).toMatch(/too long/);
  });

  it("a text for people stays as it is", () => {
    expect(why(new Plain("The JWT museum is closed."))).toBe("The JWT museum is closed.");
  });

  it("something unexpected keeps its own words", () => {
    expect(why(new RangeError("Invalid string length"))).toBe("Try again. If that doesn't help, show the admin this: Invalid string length");
    expect(why("just a text")).toMatch(/: just a text$/);
    for (const nothing of [undefined, null, {}, ""]) expect(why(nothing)).toMatch(/show the admin this: \S/);
  });
});
