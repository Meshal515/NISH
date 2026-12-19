import {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  ThreadId,
  type AgentRecord,
  type CanvasEdge,
  type CanvasNode,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { findCanvasChildChat } from "./route";

const environmentId = EnvironmentId.make("fixture-env");
const parent = { environmentId, threadId: ThreadId.make("parent-thread"), agentId: "parent" };
const child: AgentRecord = {
  environmentId,
  threadId: ThreadId.make("child-thread"),
  agentId: "child",
  role: "Delegated agent",
  name: "Study reviewer",
  canCoordinate: false,
  providerSessionId: null,
  driver: ProviderDriverKind.make("codex"),
  instanceId: ProviderInstanceId.make("fixture"),
  state: "Created",
  handoff: null,
  visual: { logoKey: "codex", colorToken: "ink" },
  sessions: [],
  delegation: {
    parentAgentId: parent.agentId,
    parentThreadId: parent.threadId,
    parentRunId: RunId.make("parent-run"),
    taskId: "original-task",
  },
};
const nodes: CanvasNode[] = [parent, child].map(({ agentId }) => ({
  nodeId: agentId + "-card",
  refId: agentId,
  type: "agent",
  x: 0,
  y: 0,
  width: 150,
  height: 120,
}));
const edges: CanvasEdge[] = [
  { type: "delegation", edgeId: "issued-edge", source: "parent-card", target: "child-card" },
];
const board = { agents: [child], nodes, edges };
const ref = { environmentId, threadId: child.threadId };

describe("Canvas conversation navigation", () => {
  it("routes a direct child chip to the same registered card", () => {
    expect(findCanvasChildChat(board, parent, ref)).toBe(child);
  });
  it("keeps a side chat, revoked connection, other parent and other environment on ordinary navigation", () => {
    expect(findCanvasChildChat({ ...board, edges: [] }, parent, ref)).toBeUndefined();
    const { delegation: _delegation, ...unboundChild } = child;
    expect(findCanvasChildChat({ ...board, agents: [unboundChild] }, parent, ref)).toBeUndefined();
    expect(
      findCanvasChildChat(board, { ...parent, agentId: "another-parent" }, ref),
    ).toBeUndefined();
    expect(
      findCanvasChildChat(board, parent, { ...ref, environmentId: EnvironmentId.make("outside") }),
    ).toBeUndefined();
  });
});
