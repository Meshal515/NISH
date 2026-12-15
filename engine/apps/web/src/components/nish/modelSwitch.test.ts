import { ProviderInstanceId, RunId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { pendingModelSwitch } from "./modelSwitch";

const claude = { instanceId: ProviderInstanceId.make("claude"), model: "opus" };
const codex = { instanceId: ProviderInstanceId.make("codex"), model: "astra" };
const id = RunId.make("run-1");
const runs = [{ id, modelSelection: claude }];

describe("picking another model while one works", () => {
  it("names who works and who is next", () => {
    expect(pendingModelSwitch({ running: true, activeRunId: id, runs, next: codex })).toEqual({ from: claude, to: codex });
  });
  it.each([
    ["nothing runs", { running: false, activeRunId: id, runs, next: codex }],
    ["the same model stays picked", { running: true, activeRunId: id, runs, next: claude }],
    ["nothing was picked", { running: true, activeRunId: id, runs, next: null }],
    ["the run is not loaded yet", { running: true, activeRunId: id, runs: undefined, next: codex }],
  ] as const)("stays quiet when %s", (_, input) => {
    expect(pendingModelSwitch(input)).toBeNull();
  });
});
