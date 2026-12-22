import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, SourceControlOwnRepository } from "@t3tools/contracts";

/** `github.com/owner/name`, which is how the engine names a checkout's repository. */
export const repositoryKey = (url: string) =>
  url
    .trim()
    .toLowerCase()
    .replace(/^[a-z+]+:\/\/(?:[^/@]+@)?/, "")
    .replace(/^[^/@]+@([^/:]+):/, "$1/")
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");

const checkoutKeys = (project: Pick<EnvironmentProject, "repositoryIdentity">) => {
  const identity = project.repositoryIdentity;
  return identity
    ? [identity.canonicalKey.toLowerCase(), repositoryKey(identity.locator.remoteUrl)]
    : [];
};

/** The project a repository is already cloned into, so it is opened instead of cloned twice. */
export function checkoutOf<
  P extends Pick<EnvironmentProject, "environmentId" | "repositoryIdentity">,
>(
  repository: Pick<SourceControlOwnRepository, "url">,
  projects: ReadonlyArray<P>,
  environmentId: EnvironmentId,
): P | null {
  const key = repositoryKey(repository.url);
  return (
    projects.find(
      (project) => project.environmentId === environmentId && checkoutKeys(project).includes(key),
    ) ?? null
  );
}

/** Every word of the query appears in the name or the description. */
export function matchesQuery(text: ReadonlyArray<string | null | undefined>, query: string) {
  const haystack = text.filter(Boolean).join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
