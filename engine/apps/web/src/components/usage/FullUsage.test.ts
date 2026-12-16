import { createElement } from "react";
import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProviderDriverKind } from "@t3tools/contracts";
import { collectLimitPools, type LimitAccount } from "@t3tools/shared/usageLimits";
import { FullUsage } from "./FullUsage";

const now = Date.parse("2026-06-30T12:00:00Z");
function account(key: string, usedPercent: number, weekly: boolean): LimitAccount {
  return {
    key,
    driver: ProviderDriverKind.make("antigravity"),
    displayName: null,
    email: undefined,
    plan: undefined,
    accentColor: undefined,
    environments: [],
    sourceLabel: null,
    redeem: null,
    limits: {
      checkedAt: new Date(now).toISOString(),
      windows: [
        {
          kind: "session",
          id: "gemini-5h",
          label: "Session",
          windowDurationMins: 300,
          usedPercent,
          resetsAt: new Date(now + 3600000).toISOString(),
        },
        ...(weekly
          ? [{ kind: "weekly" as const, id: "gemini-weekly", label: "Weekly", usedPercent: 75 }]
          : []),
      ],
    },
  };
}
describe("Full Usage", () => {
  const [pool] = collectLimitPools([account("a", 20, true), account("b", 60, false)], now);
  function render(kind: string, showUsed = false) {
    const quota = pool?.windows.find((w) => w.kind === kind);
    if (!quota) throw new Error("Missing window");
    return renderToStaticMarkup(
      createElement(FullUsage, {
        window: quota,
        label: quota.label,
        color: "currentColor",
        now,
        showUsed,
      }),
    ).replace(/<[^>]+>/g, " ");
  }
  it("combines matching sessions and respects the used setting", () => {
    expect(render("session")).toContain("60%");
    expect(render("session")).toContain("Gemini");
    expect(render("session", true)).toContain("40%");
  });
  it("excludes accounts without a reported weekly limit", () => {
    expect(render("weekly")).toContain("25%");
    expect(render("weekly")).toContain("1 / 2");
  });
});
