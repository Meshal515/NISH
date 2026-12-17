import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { UsageBook } from "../components/nish/UsageBook";
import { UsagePage } from "../components/usage/UsagePage";

export const Route = createFileRoute("/_chat/usage")({
  validateSearch: (search: Record<string, unknown>): { report?: "full" } =>
    search.report === "full" ? { report: "full" } : {},
  component: function UsageRoute() {
    const { report } = Route.useSearch();
    const navigate = useNavigate();
    if (report === "full") return <UsagePage />;
    return <UsageBook onFullReport={() => void navigate({ to: "/usage", search: { report: "full" } })} />;
  },
});
