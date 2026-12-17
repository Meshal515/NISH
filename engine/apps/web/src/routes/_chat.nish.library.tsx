import { createFileRoute } from "@tanstack/react-router";

import { isLibraryKind, Library } from "../components/nish/Library";
import type { LibraryKind } from "../components/nish/fileLibrary.logic";

export const Route = createFileRoute("/_chat/nish/library")({
  validateSearch: (search: Record<string, unknown>): { kind?: LibraryKind } =>
    isLibraryKind(search.kind) ? { kind: search.kind } : {},
  component: function LibraryRoute() {
    const { kind } = Route.useSearch();
    return <Library key={kind} kind={kind} />;
  },
});
