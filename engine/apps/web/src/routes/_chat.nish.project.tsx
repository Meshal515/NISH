import { createFileRoute } from "@tanstack/react-router";

import { NishProjectPage } from "../components/nish/ProjectsPage";

export const Route = createFileRoute("/_chat/nish/project")({
  validateSearch: (search: Record<string, unknown>) => ({
    key: typeof search.key === "string" ? search.key : "",
  }),
  component: function NishProjectRoute() {
    return <NishProjectPage projectKey={Route.useSearch().key} />;
  },
});
