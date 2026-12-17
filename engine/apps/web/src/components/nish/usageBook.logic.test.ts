import type { NishLedgerTurn } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { grouped, paceOf, slots, span, tally } from "./usageBook.logic";

const turn = (over: Partial<NishLedgerTurn> = {}) =>
  ({
    threadId: "t",
    runId: "r",
    model: "opus",
    at: "2026-01-02T10:00:00.000Z",
    durationMs: 60_000,
    reported: true,
    inputTokens: 10,
    cachedInputTokens: 100,
    cacheCreationTokens: 5,
    outputTokens: 20,
    reasoningTokens: 8,
    helperTokens: 0,
    commands: 1,
    edits: 0,
    searches: 0,
    tools: 0,
    ...over,
  }) as NishLedgerTurn;
const rates = new Map([["opus", { input: 1, cached: 0.1, written: 2, output: 5 }]]);

describe("usage book", () => {
  it("adds replies up once, with thinking inside what was written", () => {
    const sum = tally([turn(), turn({ model: "unknown" }), turn({ runId: "s" as never, reported: false, inputTokens: 0, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 0, reasoningTokens: 0 })], rates);
    expect(sum).toMatchObject({ replies: 2, silent: 1, total: 270, reasoning: 16 });
    expect(sum.usd).toBeCloseTo(130);
  });

  it("orders groups by what they used", () => {
    const groups = grouped([turn(), turn({ threadId: "big" as never, outputTokens: 900 })], (item) => item.threadId, rates);
    expect(groups.map((group) => group.key)).toEqual(["big", "t"]);
  });

  it("puts each reply in its hour", () => {
    const since = Date.parse("2026-01-02T08:00:00.000Z");
    const hours = slots([turn()], { since, until: since + 4 * 3_600_000, by: "hour" });
    expect(hours.map((hour) => hour.tokens)).toEqual([0, 0, 135, 0]);
  });

  it("warns only when a limit ends before it renews", () => {
    const now = Date.parse("2026-01-02T10:00:00.000Z");
    const resetsAt = "2026-01-02T12:00:00.000Z" as never;
    expect(paceOf({ usedPercent: 90, resetsAt, windowDurationMins: 300 as never }, now)).toEqual({
      left: 10,
      resetsIn: 7_200_000,
      emptyIn: 1_200_000,
    });
    expect(paceOf({ usedPercent: 20, resetsAt, windowDurationMins: 300 as never }, now).emptyIn).toBeNull();
    expect(paceOf({ usedPercent: 3, resetsAt: "2026-01-02T14:59:00.000Z" as never, windowDurationMins: 300 as never }, now).emptyIn).toBeNull();
  });

  it("words a length of time", () => {
    expect(span(3_600_000 * 26, true)).toBe("1 ي 2 س");
    expect(span(60_000 * 95, false)).toBe("1h 35m");
  });
});
