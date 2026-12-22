import { describe, expect, it } from "vite-plus/test";
import { computeTurnQuotaWindows } from "./TurnQuotaStore.ts";

describe("computeTurnQuotaWindows", () => {
  it("computes consumed and remaining percentages across five-hour and weekly windows", () => {
    const result = computeTurnQuotaWindows(
      [
        {
          id: "five-hour",
          kind: "session",
          label: "5h",
          windowDurationMins: 300,
          usedPercent: 8.2,
          resetsAt: "2026-12-20T18:00:00.000Z",
        },
        {
          id: "weekly",
          kind: "weekly",
          label: "Weekly",
          usedPercent: 12.1,
          resetsAt: "2026-12-27T00:00:00.000Z",
        },
      ],
      [
        {
          id: "five-hour",
          kind: "session",
          label: "5h",
          windowDurationMins: 300,
          usedPercent: 10,
          resetsAt: "2026-12-20T18:00:00.000Z",
        },
        {
          id: "weekly",
          kind: "weekly",
          label: "Weekly",
          usedPercent: 12.5,
          resetsAt: "2026-12-27T00:00:00.000Z",
        },
      ],
    );

    expect(result).toEqual([
      {
        id: "five-hour",
        kind: "session",
        label: "5h",
        windowDurationMins: 300,
        beforeUsedPercent: 8.2,
        afterUsedPercent: 10,
        consumedPercent: 1.8,
        remainingPercent: 90,
        resetsAt: "2026-12-20T18:00:00.000Z",
        resetDuringTurn: false,
      },
      {
        id: "weekly",
        kind: "weekly",
        label: "Weekly",
        beforeUsedPercent: 12.1,
        afterUsedPercent: 12.5,
        consumedPercent: 0.4,
        remainingPercent: 87.5,
        resetsAt: "2026-12-27T00:00:00.000Z",
        resetDuringTurn: false,
      },
    ]);
  });

  it("does not emit a misleading delta when a window resets mid-turn", () => {
    const result = computeTurnQuotaWindows(
      [
        {
          id: "five-hour",
          kind: "session",
          label: "5h",
          usedPercent: 95,
          resetsAt: "2026-12-20T14:00:00.000Z",
        },
      ],
      [
        {
          id: "five-hour",
          kind: "session",
          label: "5h",
          usedPercent: 2,
          resetsAt: "2026-12-20T19:00:00.000Z",
        },
      ],
    );

    expect(result[0]?.resetDuringTurn).toBe(true);
    expect(result[0]?.consumedPercent).toBeNull();
    expect(result[0]?.remainingPercent).toBe(98);
  });

  it("handles missing before snapshot honestly", () => {
    const result = computeTurnQuotaWindows(
      [],
      [
        {
          id: "five-hour",
          kind: "session",
          label: "5h",
          usedPercent: 10,
        },
      ],
    );

    expect(result[0]?.beforeUsedPercent).toBeNull();
    expect(result[0]?.consumedPercent).toBeNull();
    expect(result[0]?.remainingPercent).toBe(90);
  });
});
