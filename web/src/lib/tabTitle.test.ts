import { expect, it } from "vitest";
import { tabTitle } from "./tabTitle";

it("names the layout first, and only the app while it has no name", () => {
  expect(tabTitle("RTU-07 Pump Station")).toBe("RTU-07 Pump Station · Cabinet Layout Generator");
  expect(tabTitle("  ")).toBe("Cabinet Layout Generator");
});
