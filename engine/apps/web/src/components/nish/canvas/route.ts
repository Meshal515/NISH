import { useLocation, useMatches, useNavigate } from "@tanstack/react-router";
import type { AgentRecord } from "@t3tools/contracts";
import { resolveThreadRouteRef } from "../../../threadRoutes";
type Origin = Pick<AgentRecord, "agentId" | "threadId" | "environmentId"> & { board: string };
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
