import { describe, expect, it } from "vite-plus/test";

import { parseNishInteractiveSpec } from "./InteractiveBlock";

describe("parseNishInteractiveSpec", () => {
  it("parses quiz, choice, form, and compare blocks cleanly", () => {
    const quiz = parseNishInteractiveSpec(
      JSON.stringify({
        kind: "quiz",
        title: "اختبار سريع",
        questions: [
          {
            prompt: "ما المحرك المستخدم لتشغيل المتصفح على Alpine؟",
            options: ["glibc headless", "Alpine musl Chromium"],
            correctIndex: 1,
            explanation: "نسخة Alpine الأصلية متوافقة مع musl.",
          },
        ],
      }),
    );
    expect(quiz?.kind).toBe("quiz");

    const form = parseNishInteractiveSpec(
      JSON.stringify({
        kind: "form",
        title: "ضبط المعايير",
        fields: [
          { id: "ram", label: "الذاكرة", kind: "slider", min: 256, max: 2048, defaultValue: 1024, unit: "MB" },
          { id: "auto", label: "الترجمة التلقائية", kind: "toggle", defaultValue: true },
        ],
      }),
    );
    expect(form?.kind).toBe("form");

    const choice = parseNishInteractiveSpec(
      JSON.stringify({
        kind: "decision",
        title: "اختر الوضع",
        options: [
          { id: "fast", label: "سريع", badge: "موصى به" },
          { id: "deep", label: "عميق" },
        ],
      }),
    );
    expect(choice?.kind).toBe("choice");

    const compare = parseNishInteractiveSpec(
      JSON.stringify({
        kind: "compare",
        title: "مقارنة النماذج",
        items: [
          { id: "h", title: "Hydrogen", recommended: true, metrics: [{ label: "التوكنز", value: "أقل بـ 95%" }] },
          { id: "n", title: "Neon", metrics: [{ label: "التوكنز", value: "مرتفع" }] },
        ],
      }),
    );
    expect(compare?.kind).toBe("compare");
  });

  it("rejects malformed or incomplete streaming JSON safely without throwing", () => {
    expect(parseNishInteractiveSpec('{"kind":"quiz","title":"Incomplete')).toBeNull();
    expect(parseNishInteractiveSpec('{"kind":"quiz","title":"Empty","questions":[]}')).toBeNull();
    expect(parseNishInteractiveSpec("not json")).toBeNull();
  });
});
