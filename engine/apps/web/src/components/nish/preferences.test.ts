import { describe, expect, it, vi } from "vite-plus/test";

import {
  resolveThinkingTargetLanguage,
  SUPPORTED_THINKING_LANGUAGES,
} from "./preferences";

describe("thinking language preferences", () => {
  it("supports at least 12 languages for automatic reasoning translation", () => {
    const codes = Object.keys(SUPPORTED_THINKING_LANGUAGES);
    expect(codes.length).toBeGreaterThanOrEqual(12);
    for (const code of ["ar", "en", "fr", "es", "de", "tr", "ja", "ko", "zh", "ru", "pt", "it"]) {
      expect(SUPPORTED_THINKING_LANGUAGES[code]).toBeDefined();
    }
    expect(SUPPORTED_THINKING_LANGUAGES.ar?.rtl).toBe(true);
    expect(SUPPORTED_THINKING_LANGUAGES.en?.rtl).toBe(false);
  });

  it("always resolves English mode to English", () => {
    const target = resolveThinkingTargetLanguage("en");
    expect(target.code).toBe("en");
    expect(target.englishName).toBe("English");
  });

  it("resolves app language mode from documentElement.lang across supported languages", () => {
    const fakeDocument = { documentElement: { lang: "ar-SA" } };
    vi.stubGlobal("document", fakeDocument);
    try {
      fakeDocument.documentElement.lang = "ar-SA";
      expect(resolveThinkingTargetLanguage("app").code).toBe("ar");

      fakeDocument.documentElement.lang = "tr-TR";
      expect(resolveThinkingTargetLanguage("app").code).toBe("tr");

      fakeDocument.documentElement.lang = "fr-FR";
      expect(resolveThinkingTargetLanguage("app").code).toBe("fr");

      fakeDocument.documentElement.lang = "ja-JP";
      expect(resolveThinkingTargetLanguage("app").code).toBe("ja");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
