import { scopeProjectRef, scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";

import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useDelegatedUnderParent, useThreadShells } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { shellText } from "./textShell";

const touched = (thread: EnvironmentThreadShell) =>
  thread.latestUserMessageAt ?? thread.updatedAt ?? "";

export const isRunning = (thread: EnvironmentThreadShell) => thread.runtime?.status === "running";
export const needsYou = (thread: EnvironmentThreadShell) =>
  thread.hasPendingApprovals || thread.hasPendingUserInput;

/** Every chat that is not archived, newest first. */
export function useNishThreads(): ReadonlyArray<EnvironmentThreadShell> {
  // Without delegated sub-agent threads and moved copies, like the desktop list.
  const delegatedUnderParent = useDelegatedUnderParent();
  return filterVisibleThreadListThreads(useThreadShells(), { delegatedUnderParent })
    .toSorted((a, b) => touched(b).localeCompare(touched(a)));
}

export function useNishProjects(): ReadonlyArray<SidebarProjectSnapshot> {
  return useSidebarProjectGroups().filter((group) => !group.archived);
}

export function threadsOf(
  project: SidebarProjectSnapshot,
  threads: ReadonlyArray<EnvironmentThreadShell>,
) {
  const members = new Set(
    project.memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
  );
  return threads.filter((thread) => members.has(`${thread.environmentId}:${thread.projectId}`));
}

export function threadStatus(thread: EnvironmentThreadShell): string {
  if (needsYou(thread)) return shellText.needsYou;
  if (isRunning(thread)) return shellText.working;
  return shellText.done;
}

export const threadKey = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

export const ago = (thread: EnvironmentThreadShell) =>
  touched(thread) ? formatRelativeTimeLabel(touched(thread)) : "";

export function useOpenThread() {
  const navigate = useNavigate();
  return (thread: EnvironmentThreadShell) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
}

/** Starts a chat in the given project, or in the newest one. */
export function useNewChat() {
  const start = useNewThreadHandler();
  const navigate = useNavigate();
  const projects = useNishProjects();
  return (project?: SidebarProjectSnapshot) => {
    const target = (project ?? projects[0])?.memberProjectRefs[0];
    if (!target) return void navigate({ to: "/" });
    void start(scopeProjectRef(target.environmentId, target.projectId));
  };
}

/** The agent account NISH is using: the first signed-in provider on this phone. */
export function useCurrentProvider() {
  const providers = useAtomValue(primaryServerProvidersAtom);
  return providers.find((provider) => provider.auth.status === "authenticated") ?? null;
}
