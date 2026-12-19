import { describe, expect, it } from "vite-plus/test";

import { runtimeModeChangeForSend } from "./runtimeModeChange";

describe("runtimeModeChangeForSend", () => {
  const change = { chosen: "auto", current: "full-access", switchesInSession: false } as const;
  it("never restarts the session under a running reply", () => {
    expect(runtimeModeChangeForSend({ ...change, running: true })).toBe("after-reply");
  });
  it("applies between replies, and inside sessions that can switch", () => {
    expect(runtimeModeChangeForSend({ ...change, running: false })).toBe("apply");
    expect(runtimeModeChangeForSend({ ...change, running: true, switchesInSession: true })).toBe("apply");
  });
  it("does nothing for the same mode", () => {
    expect(runtimeModeChangeForSend({ ...change, chosen: "full-access", running: true })).toBe("none");
  });
});
