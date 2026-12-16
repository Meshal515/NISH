import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { canonicalJsonDigest, type CanvasVaultRef, type VaultProvider } from "@t3tools/contracts";
import type { Project } from "../../types";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";

export function vaultKey(project: Pick<Project, "environmentId" | "id">) {
  return (
    "markdown/" + encodeURIComponent(project.environmentId) + "/" + encodeURIComponent(project.id)
  );
}
export function isNotePath(path: string) {
  return (
    /\.md(?:own|x)?$|\.markdown$/i.test(path) &&
    !/[\\:\0]/.test(path) &&
    path.split("/").every((part) => part !== "" && part !== ".." && part !== ".")
  );
}

// The workspace is resolved from the authorized project list. A saved card cannot supply a cwd.
export function markdownVault(project: Project): VaultProvider {
  const { environmentId, workspaceRoot: cwd } = project;
  const providerId = vaultKey(project);
  const reference = (sourceId: string, versionHash: string): CanvasVaultRef => ({
    providerId,
    sourceId,
    kind: "markdown",
    versionHash,
    refId: canonicalJsonDigest([providerId, sourceId]),
  });
  const readContent = async (ref: CanvasVaultRef) => {
    if (ref.providerId !== providerId || !isNotePath(ref.sourceId))
      throw new Error("Invalid reference");
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({ environmentId, input: { cwd, relativePath: ref.sourceId } }),
      { refresh: true, reportFailure: false },
    );
    if (
      result._tag !== "Success" ||
      result.value.truncated ||
      result.value.exists === false ||
      result.value.readOnly
    )
      throw new Error("Unavailable reference");
    return result.value.contents;
  };
  const getVersionHash = async (ref: CanvasVaultRef) => canonicalJsonDigest(await readContent(ref));
  return {
    mode: "read",
    readContent,
    getVersionHash,
    async resolveRef(path) {
      const ref = reference(path, "pending");
      try {
        return reference(path, await getVersionHash(ref));
      } catch {
        return null;
      }
    },
    async searchRefs(query) {
      const result = await executeAtomQuery(
        appAtomRegistry,
        projectEnvironment.searchEntries({
          environmentId,
          input: { cwd, query: query.trim() || ".md", limit: 200, kind: "file" },
        }),
        { reportFailure: false },
      );
      if (result._tag !== "Success") throw new Error("Search unavailable");
      return result.value.entries
        .filter((e) => isNotePath(e.path) && !e.ignored)
        .map((e) => reference(e.path, "pending"));
    },
  };
}
