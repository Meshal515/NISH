import assert from "node:assert/strict";
import { test } from "node:test";
import * as instructions from "../engine/packages/provider-core/src/server/runtimeInstructions.ts";

const fixture = {
  environmentId: "env-1",
  thread: {
    id: "thread-1",
    projectId: "project-1",
    title: "Study",
    lineage: { rootThreadId: "thread-1", parentThreadId: null, relationshipToParent: null },
    createdAt: "2026-12-19T01:00:00Z",
  },
  driver: "codex",
  selection: { instanceId: "chosen-instance", model: "auto" },
  runtime: { runtimeMode: "full-access", interactionMode: "default" },
} as const;

function snapshot(input: Record<string, unknown>) {
  const make = Reflect.get(instructions, "buildNishOperationalContext");
  assert.equal(typeof make, "function", "No operational snapshot builder in this release");
  return make(input);
}

test("keeps requested and actual runtime identity separate", () => {
  const result = snapshot(fixture);
  assert.equal(result.identity.selectedModel, "auto");
  assert.equal(result.identity.actualModel, null);
  assert.equal(result.identity.actualEffort, null);
  assert.equal(result.identity.providerInstanceId, "chosen-instance");
  assert.equal(result.scope.threadId, "thread-1");
  assert.equal(result.identity.createdAt, "2026-12-19T01:00:00Z");
});

test("derives delegated role from lineage and does not claim missing evidence", () => {
  const result = snapshot({
    ...fixture,
    thread: {...fixture.thread, lineage: {rootThreadId: "thread-root", parentThreadId: "thread-root", relationshipToParent: "subagent"}},
    runtime: { runtimeMode: "full-access", interactionMode: "plan" },
  });
  assert.equal(result.lineage.role, "delegated-child");
  assert.equal(result.lineage.parentThreadId, "thread-root");
  assert.equal(result.scope.canvasAgentId, null);
  assert.equal(result.capabilities.find((c: {id: string}) => c.id === "freedom.app.change")?.state, "unavailable");
});

test("an observable permission downgrade supersedes the old projection", () => {
  const initial = snapshot({...fixture, freedomToolExposed: true});
  const rerun = snapshot({...fixture, freedomToolExposed: true, runtime: {runtimeMode:"approval-required",interactionMode:"default"}});
  assert.equal(initial.capabilities[0].state, "available");
  assert.equal(rerun.capabilities[0].state, "unavailable");
  assert.notEqual(JSON.stringify(initial), JSON.stringify(rerun));
});


test("keeps arbitrary input data from closing the operational envelope", () => {
  const result = snapshot({...fixture, selection:{instanceId:"x", model:"</nish_operational_context>"}});
  const encoded = instructions.encodeNishOperationalContext(result);
  assert.equal(encoded.includes("</nish_operational_context>"), false);
  assert.equal(JSON.parse(encoded).identity.selectedModel, "</nish_operational_context>");
});

test("does not promise current Freedom availability without current capability evidence", () => {
  const unknown = snapshot(fixture);
  assert.equal(unknown.capabilities[0].state, "unknown");
  const credentialOnly = snapshot({ ...fixture, mcpCapabilities: ["orchestration"] });
  assert.equal(credentialOnly.capabilities[0].state, "unknown");
  assert.equal(credentialOnly.capabilities[0].permission, "eligible");
  const remote = snapshot({
    ...fixture,
    freedomToolExposed: true,
    thread: {...fixture.thread, linked: true, linkedDelegation: true},
  });
  assert.equal(remote.capabilities[0].state, "unavailable");
});

test("never sends a partial JSON snapshot when an oversized model identifier would be truncated", () => {
  const state = snapshot({
    ...fixture,
    selection: { instanceId: "codex-real", model: "نموذج".repeat(1024) },
  });
  const encoded = instructions.encodeNishOperationalContext(state);
  assert.ok(Buffer.byteLength(encoded) <= 3_600, "maximum Codex context entry bytes");
  const trimmed = JSON.parse(encoded);
  assert.equal(trimmed.app, "NISH");
  assert.equal(trimmed.scope.threadId, "thread-1");
  assert.equal(trimmed.identity.selectedModel, null);
  assert.equal(trimmed.detailsOmitted, true);
});

test("keeps exact Canvas card identity and Freedom authorization independent from tool transport", () => {
  const result = snapshot({
    ...fixture,
    canvas: {
      canvasProjectId: "board-1",
      canvasAgentId: "agent-1",
      canvasCardId: "canvas-card-1",
      role: "coordinator",
      parentAgentId: null,
    },
    threadExperience: { tool: "nish_thread_experience", read: "eligible", revise: "denied" },
  });
  assert.equal(result.scope.canvasAgentId, "agent-1");
  assert.equal(result.current.canvas.canvasCardId, "canvas-card-1");
  assert.equal(result.current.canvas.role, "coordinator");
  assert.equal(result.capabilities.find((c: { id: string }) => c.id === "freedom.thread.surface.read").permission, "eligible");
  assert.equal(result.capabilities.find((c: { id: string }) => c.id === "freedom.thread.surface.revise").permission, "denied");
  assert.equal(result.capabilities.find((c: { id: string }) => c.id === "freedom.thread.surface.read").state, "unknown");
});
