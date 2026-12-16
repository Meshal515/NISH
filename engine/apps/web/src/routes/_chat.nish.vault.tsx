import { createFileRoute } from "@tanstack/react-router";
import { Vault } from "../components/nish/Vault";
export const Route = createFileRoute("/_chat/nish/vault")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { page?: string; folder?: string; mode?: string } => ({
    ...(typeof s.page === "string" ? { page: s.page } : {}),
    ...(typeof s.folder === "string" ? { folder: s.folder } : {}),
    ...(typeof s.mode === "string" ? { mode: s.mode } : {}),
  }),
  component: function VaultRoute() {
    const search = Route.useSearch();
    return <Vault key={[search.page, search.folder, search.mode].join("/")} {...search} />;
  },
});
