import { describe, expect, it } from "vite-plus/test";

import { isNishPhoneWindow, isPhoneWidthMediaQuery } from "./phoneEnv";

describe("phoneEnv", () => {
  it("recognizes pure phone upper-bound width queries and ignores desktop/range queries", () => {
    expect(isPhoneWidthMediaQuery("(max-width: 639px)")).toBe(true);
    expect(isPhoneWidthMediaQuery("(max-width: 767px)")).toBe(true);
    expect(isPhoneWidthMediaQuery("(width < 48rem)")).toBe(true);
    expect(isPhoneWidthMediaQuery("(width < 768px)")).toBe(true);
    expect(isPhoneWidthMediaQuery("(min-width: 640px)")).toBe(false);
    expect(isPhoneWidthMediaQuery("(min-width: 640px) and (max-width: 767px)")).toBe(false);
    expect(isPhoneWidthMediaQuery("(max-width: 1024px)")).toBe(false);
    expect(isPhoneWidthMediaQuery("(pointer: coarse)")).toBe(false);
  });

  it("treats windows with NishNative as NISH phone shells regardless of width", () => {
    const fakeWindow = {
      NishNative: {},
      matchMedia: () => ({ matches: false }),
    } as unknown as Window;
    expect(isNishPhoneWindow(fakeWindow)).toBe(true);
  });

  it("treats coarse-pointer short landscape viewports as phone shells and desktop as false", () => {
    const landscapePhone = {
      matchMedia: (q: string) => ({
        matches: q.includes("pointer: coarse") && q.includes("max-height: 540px"),
      }),
    } as unknown as Window;
    const desktop = {
      matchMedia: () => ({ matches: false }),
    } as unknown as Window;
    expect(isNishPhoneWindow(landscapePhone)).toBe(true);
    expect(isNishPhoneWindow(desktop)).toBe(false);
  });
});
