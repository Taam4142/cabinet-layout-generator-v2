import { expect, it } from "vitest";
import { decimalComma, pastedNumber } from "./decimalComma";

it("one or two digits behind a comma are decimals, three are thousands", () => {
  expect([["70", "705"], ["-3", "-325"], ["1", "1250"], ["1", "1234.5"], ["70", "70"], ["", "705"], ["70", "805"], ["1", "12345"]].map(([a, b]) => decimalComma(a, b)))
    .toEqual(["70.5", "-3.25", "1250", "1234.5", "70", "705", "805", "1.2345"]);
});
it("the same when it is pasted", () => {
  expect([" 70,5 ", "70,5 mm", "1,250", "70.5", "1,234.5", "a,5", ""].map(pastedNumber)).toEqual(["70.5", "70.5", "1250", null, null, null, null]);
});
