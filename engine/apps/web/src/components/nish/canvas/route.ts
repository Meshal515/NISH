import { useLocation, useMatches, useNavigate, useRouter } from "@tanstack/react-router";
import type { AgentRecord, CanvasRestore } from "@t3tools/contracts";
import { useRef } from "react";
import { device, useCanvas } from "./client";
import { resolveThreadRouteRef } from "../../../threadRoutes";
type AgentOrigin = Pick<AgentRecord, "agentId" | "threadId" | "environmentId">;
type Origin = AgentOrigin & { board: string };
type ChildRef = Pick<AgentOrigin, "threadId" | "environmentId">;
declare module "@tanstack/react-router" {
  interface HistoryState {
    canvasOrigin?: Origin;
  }
}
export function useCanvasOrigin() {
  const origin = useLocation({ select: (location) => location.state.canvasOrigin });
  const current = useMatches({
    select: (matches) => {
      const ref = resolveThreadRouteRef(matches.at(-1)?.params ?? {});
      return (
        !!ref && ref.threadId === origin?.threadId && ref.environmentId === origin.environmentId
      );
    },
  });
  return current ? origin : undefined;
}
export function useAgentChat(board: string) {
  const navigate = useNavigate();
  return ({ agentId, threadId, environmentId }: AgentRecord) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: { threadId, environmentId },
      state: { canvasOrigin: { agentId, threadId, environmentId, board } },
    });
}

/** A thread chip is an entry point to the existing card, not a second copy of the work. */
export function findCanvasChildChat(
  board: Pick<CanvasRestore, "agents" | "nodes" | "edges">,
  parent: AgentOrigin,
  child: ChildRef,
) {
  if (child.environmentId !== parent.environmentId) return undefined;
  const matches = board.agents.filter(
    (agent) =>
      agent.threadId === child.threadId &&
      agent.environmentId === child.environmentId &&
      agent.state !== "Archived" &&
      agent.delegation?.parentAgentId === parent.agentId &&
      agent.delegation.parentThreadId === parent.threadId,
  );
  if (matches.length !== 1) return undefined;
  const agent = matches[0]!;
  const parentCards = new Set(
    board.nodes
      .filter((node) => node.type === "agent" && node.refId === parent.agentId)
      .map((node) => node.nodeId),
  );
  const childCards = new Set(
    board.nodes
      .filter((node) => node.type === "agent" && node.refId === agent.agentId)
      .map((node) => node.nodeId),
  );
  return board.edges.some(
    (edge) =>
      edge.type === "delegation" && parentCards.has(edge.source) && childCards.has(edge.target),
  )
    ? agent
    : undefined;
}

export function useCanvasChildChat() {
  const origin = useCanvasOrigin();
  const router = useRouter();
  const load = useCanvas(origin?.environmentId);
  const open = useAgentChat(origin?.board ?? "");
  const newest = useRef(0);

  return async (child: ChildRef, ordinaryOpen: () => void) => {
    if (!origin || origin.environmentId !== child.environmentId) {
      ordinaryOpen();
      return;
    }
    const request = ++newest.current;
    const result = await load({ type: "open", projectId: origin.board, deviceId: device() }).catch(
      () => null,
    );
    const current = router.state.location.state.canvasOrigin;
    const route = router.state.matches.at(-1);
    const ref = resolveThreadRouteRef(route?.params ?? {});
    if (
      request !== newest.current ||
      !current ||
      current.board !== origin.board ||
      current.agentId !== origin.agentId ||
      ref?.environmentId !== origin.environmentId ||
      ref.threadId !== origin.threadId
    )
      return;
    const match =
      result?.type === "open" ? findCanvasChildChat(result.workspace, origin, child) : undefined;
    if (match) open(match);
    else ordinaryOpen();
  };
}
