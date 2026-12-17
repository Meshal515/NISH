import { describe, expect, it } from "vite-plus/test";

import {
  nishThreadStatusLabel,
  resolveNishThreadState,
  type NishThreadStateInput,
} from "./ThreadStatusBadge";

function makeThread(overrides: Partial<NishThreadStateInput> = {}): NishThreadStateInput {
  return {
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    pendingGuestMessageCount: 0,
    runtime: null,
    blockedOnThreadWait: false,
    connectionPhase: "connected",
    remoteWorking: false,
    latestRun: null,
    lastVisitedAt: "2026-12-16T10:00:00.000Z",
    hasActionableProposedPlan: false,
    ...overrides,
  };
}

describe("resolveNishThreadState", () => {
  it("prioritizes pending approval above working and done", () => {
    const state = resolveNishThreadState(
      makeThread({
        hasPendingApprovals: true,
        runtime: { status: "running" } as NishThreadStateInput["runtime"],
      }),
    );
    expect(state).toBe("approval");
    expect(nishThreadStatusLabel(state, true)).toBe("موافقة");
    expect(nishThreadStatusLabel(state, false)).toBe("Approval");
  });

  it("distinguishes pending user question from approval", () => {
    const state = resolveNishThreadState(
      makeThread({
        hasPendingUserInput: true,
      }),
    );
    expect(state).toBe("question");
    expect(nishThreadStatusLabel(state, true)).toBe("سؤال");
  });

  it("detects actively working threads", () => {
    const state = resolveNishThreadState(
      makeThread({
        runtime: { status: "running" } as NishThreadStateInput["runtime"],
      }),
    );
    expect(state).toBe("working");
    expect(nishThreadStatusLabel(state, true)).toBe("يعمل");
  });

  it("marks unseen completed runs as done and settled visited runs as idle", () => {
    const doneState = resolveNishThreadState(
      makeThread({
        latestRun: {
          status: "completed",
          completedAt: "2026-12-16T11:00:00.000Z",
        } as NishThreadStateInput["latestRun"],
        lastVisitedAt: "2026-12-16T10:00:00.000Z",
      }),
    );
    expect(doneState).toBe("done");
    expect(nishThreadStatusLabel(doneState, true)).toBe("اكتمل");

    const idleState = resolveNishThreadState(
      makeThread({
        latestRun: {
          status: "completed",
          completedAt: "2026-12-16T09:00:00.000Z",
        } as NishThreadStateInput["latestRun"],
        lastVisitedAt: "2026-12-16T10:00:00.000Z",
      }),
    );
    expect(idleState).toBe("idle");
    expect(nishThreadStatusLabel(idleState, true)).toBeNull();
  });

  it("shows actionable plan when ready and visited", () => {
    const state = resolveNishThreadState(
      makeThread({
        hasActionableProposedPlan: true,
      }),
    );
    expect(state).toBe("plan");
    expect(nishThreadStatusLabel(state, true)).toBe("خطة");
  });

  it("reports failed and usage-limited threads accurately", () => {
    const failed = resolveNishThreadState(
      makeThread({
        runtime: { status: "failed" } as NishThreadStateInput["runtime"],
      }),
    );
    expect(failed).toBe("failed");

    const limited = resolveNishThreadState(
      makeThread({
        runtime: { status: "failed", lastErrorClass: "usage_limit" } as NishThreadStateInput["runtime"],
      }),
    );
    expect(limited).toBe("limited");
  });
});
