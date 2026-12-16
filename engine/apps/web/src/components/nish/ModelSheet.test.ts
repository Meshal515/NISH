import { describe, expect, it } from "vite-plus/test";
import type { ServerProviderUsageLimits } from "@t3tools/contracts";

import { formatLimitWindowLabel, remaining, windowsForModel } from "./ModelSheet";

const ANTIGRAVITY_LIMITS: ServerProviderUsageLimits = {
  checkedAt: "2026-12-15T21:00:00.000Z",
  windows: [
    { id: "gemini-5h", kind: "session", label: "Session", usedPercent: 1 },
    { id: "gemini-weekly", kind: "weekly", label: "Weekly", usedPercent: 3 },
    { id: "3p-5h", kind: "session", label: "Claude and GPT session", usedPercent: 100 },
    { id: "3p-weekly", kind: "weekly", label: "Claude and GPT weekly", usedPercent: 100 },
  ],
};

describe("ModelSheet quota filtering", () => {
  it("scopes Antigravity usage windows to the selected model family without duplicate Session/Week rows", () => {
    const geminiWindows = windowsForModel(ANTIGRAVITY_LIMITS, "gemini-4-neon");
    expect(geminiWindows.map((w) => w.id)).toEqual(["gemini-5h", "gemini-weekly"]);
    expect(remaining(ANTIGRAVITY_LIMITS, "gemini-4-neon")).toBe(97);

    const claudeWindows = windowsForModel(ANTIGRAVITY_LIMITS, "claude-opus-5-5");
    expect(claudeWindows.map((w) => w.id)).toEqual(["3p-5h", "3p-weekly"]);
    expect(remaining(ANTIGRAVITY_LIMITS, "claude-opus-5-5")).toBe(0);
  });

  it("prefixes duplicate kinds cleanly when no model narrows the pool", () => {
    const all = windowsForModel(ANTIGRAVITY_LIMITS, null);
    expect(all).toHaveLength(4);
    expect(formatLimitWindowLabel(all[0]!, true, true)).toBe("Gemini · الجلسة");
    expect(formatLimitWindowLabel(all[2]!, true, true)).toBe("Claude/GPT · الجلسة");
  });
});
