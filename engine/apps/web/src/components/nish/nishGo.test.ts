import { expect, it } from "vite-plus/test";

import { isBareNishGo } from "./nishGo";

it("only the command alone opens the circle; with an order it goes to the agent", () => {
  expect(isBareNishGo("/nishgo")).toBe(true);
  expect(isBareNishGo("  /NishGo \n")).toBe(true);
  expect(isBareNishGo("/nishgo افتح قوقل بلاي")).toBe(false);
  expect(isBareNishGo("/nishgold")).toBe(false);
});
