import { createFileRoute } from "@tanstack/react-router";
import { CanvasPage } from "../components/nish/canvas/CanvasPage";

export const Route = createFileRoute("/_chat/nish/canvas")({
  validateSearch: (search: Record<string, unknown>): { board?: string } =>
    typeof search.board === "string" ? { board: search.board } : {},
  component: function CanvasRoute() {
    const { board } = Route.useSearch();
    return <CanvasPage key={board} board={board} />;
  },
});
