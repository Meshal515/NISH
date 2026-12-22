import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  getAddProjectInitialQuery,
  getCloneDestinationPath,
  getCloneDirectoryPath,
} from "@t3tools/client-runtime/operations/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, SourceControlOwnRepository } from "@t3tools/contracts";

import { errorMessage } from "../CommandPalette.logic";
import { suggestAppAccessForRemote } from "../sourceControlAppAccessToast";
import { waitForClone } from "../../lib/addProjectToMachine";
import { newProjectId } from "../../lib/utils";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { waitForProject } from "../../state/entities";
import { environmentProjectClonesAtom } from "../../state/projectClones";
import { sourceControlEnvironment } from "../../state/sourceControl";

/**
 * Clones a repository into its own project. Resolves once the project exists; with `untilCloned`,
 * once its files are there too. Throws an error whose message can be shown.
 */
export async function cloneOwnRepository(input: {
  readonly environmentId: EnvironmentId;
  readonly repository: SourceControlOwnRepository;
  readonly baseDirectory: string | undefined;
  readonly ghqCloneLayout: boolean;
  readonly untilCloned: boolean;
}): Promise<EnvironmentProject> {
  const { environmentId, repository } = input;
  const earlier = appAtomRegistry.get(environmentProjectClonesAtom(environmentId));
  const started = await runAtomCommand(
    appAtomRegistry,
    sourceControlEnvironment.startProjectClone,
    {
      environmentId,
      input: {
        projectId: newProjectId(),
        title: repository.nameWithOwner.split("/").at(-1) ?? repository.nameWithOwner,
        createdAt: new Date().toISOString(),
        remoteUrl: repository.url,
        destinationPath: getCloneDestinationPath(
          getAddProjectInitialQuery(input.baseDirectory),
          getCloneDirectoryPath(repository.url, input.ghqCloneLayout),
        ),
      },
    },
    { label: "clone own repository", reportFailure: false },
  );
  if (started._tag === "Failure") throw new Error(errorMessage(squashAtomCommandFailure(started)));
  const { projectId } = started.value;
  void suggestAppAccessForRemote(environmentId, repository.url);
  const project = await waitForProject({ environmentId, projectId });
  if (input.untilCloned) {
    const clone = await waitForClone(
      environmentId,
      projectId,
      true,
      earlier.find((entry) => entry.projectId === projectId)?.startedAt,
    );
    if (clone?.phase !== "done") throw new Error(clone?.error ?? "");
  }
  return project;
}
