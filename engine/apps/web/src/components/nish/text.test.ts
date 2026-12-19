import { afterEach, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("speaks the system's language where the app pins the browser's to English", async () => {
  vi.stubGlobal("navigator", { language: "en-US", languages: ["en-US"] });
  vi.stubGlobal("window", {
    localStorage: { getItem: () => null },
    desktopBridge: { getPreferredSystemLanguages: () => ["ar-SA", "en-US"] },
  });
  vi.resetModules();
  expect((await import("./text")).nishDir).toBe("rtl");
});
