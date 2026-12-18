import { describe, expect, it } from "vite-plus/test";
import { lightReturnDue } from "./nishLightReturn.ts";

const turn = (usedTokens: number, promptCacheExpiresAt: string | undefined, providerThreadId = "pt") => ({
  providerThreadId,
  tokenUsage: { usedTokens, updatedAt: "2026-12-18T10:00:00.000Z", ...(promptCacheExpiresAt ? { promptCacheExpiresAt } : {}) },
});
const projection = (turns: ReturnType<typeof turn>[]) => ({ providerTurns: turns }) as never;
const base = { mode: "summaryOnReturn", driver: "claudeAgent", providerThreadId: "pt", slashCommand: false, nowMs: Date.parse("2026-12-18T12:00:00.000Z") };

describe("lightReturnDue", () => {
  it("starts from the summary once a large thread's cache has expired", () => {
    expect(lightReturnDue(projection([turn(150_000, "2026-12-18T11:00:00.000Z")]), base)).toBe(true);
  });
  it("resumes while the cache is alive", () => {
    expect(lightReturnDue(projection([turn(150_000, "2026-12-18T13:00:00.000Z")]), base)).toBe(false);
  });
  it("resumes a thread too small for a summary to pay", () => {
    expect(lightReturnDue(projection([turn(20_000, "2026-12-18T11:00:00.000Z")]), base)).toBe(false);
  });
  it("resumes when the expiry is unknown, for another mode, provider or a slash command", () => {
    const expired = projection([turn(150_000, "2026-12-18T11:00:00.000Z")]);
    expect(lightReturnDue(projection([turn(150_000, undefined)]), base)).toBe(false);
    expect(lightReturnDue(expired, { ...base, mode: "onReturn" })).toBe(false);
    expect(lightReturnDue(expired, { ...base, driver: "codex" })).toBe(false);
    expect(lightReturnDue(expired, { ...base, slashCommand: true })).toBe(false);
  });
  it("reads only this provider thread's turns", () => {
    expect(lightReturnDue(projection([turn(150_000, "2026-12-18T11:00:00.000Z", "other")]), base)).toBe(false);
  });
});
