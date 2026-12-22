import { expect, it } from "vite-plus/test";

import { doneByPhone, isBareNishGo, nishGoOrder, openPhoneOrb } from "./nishGo";

it("only the command alone opens the circle; with an order it goes to the agent", () => {
  expect(isBareNishGo("/nishgo")).toBe(true);
  expect(isBareNishGo("  /NishGo \n")).toBe(true);
  expect(isBareNishGo("/nishgo افتح قوقل بلاي")).toBe(false);
  expect(isBareNishGo("/nishgold")).toBe(false);
});

it("a plain order is done by the phone; the rest, and an older app, leave it to the agent", () => {
  expect(nishGoOrder("/nishgo افتح واتساب ")).toBe("افتح واتساب");
  expect(nishGoOrder("افتح واتساب")).toBe(null);
  const before = Reflect.get(globalThis, "window");
  const phone = (NishNative: unknown) => Reflect.set(globalThis, "window", { NishNative });
  try {
    phone({
      go: (order: string) => (order === "" ? "open" : order === "افتح واتساب" ? "done" : "handed"),
    });
    expect(openPhoneOrb()).toBe(true);
    expect(doneByPhone("افتح واتساب")).toBe(true);
    expect(doneByPhone("اكتب قصة")).toBe(false);
    phone({ orb: () => true });
    expect(openPhoneOrb()).toBe(true);
    expect(doneByPhone("افتح واتساب")).toBe(false);
    phone(undefined);
    expect(openPhoneOrb()).toBe(false);
  } finally {
    Reflect.set(globalThis, "window", before);
  }
});
