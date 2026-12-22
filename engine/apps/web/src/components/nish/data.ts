import {
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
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
import { isArabic } from "./text";

const touched = (thread: EnvironmentThreadShell) =>
  thread.latestUserMessageAt ?? thread.updatedAt ?? "";

export const isRunning = (thread: EnvironmentThreadShell) => thread.runtime?.status === "running";
export const needsYou = (thread: EnvironmentThreadShell) =>
  thread.hasPendingApprovals || thread.hasPendingUserInput;

/** Every chat that is not archived, newest first. */
export function useNishThreads(): ReadonlyArray<EnvironmentThreadShell> {
  // Without delegated sub-agent threads and moved copies, like the desktop list.
  const delegatedUnderParent = useDelegatedUnderParent();
  return filterVisibleThreadListThreads(useThreadShells(), { delegatedUnderParent }).toSorted(
    (a, b) => touched(b).localeCompare(touched(a)),
  );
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

/** In Arabic without the catalog: a page opened first is drawn before its catalog has arrived. */
function arabicAgo(iso: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `قبل ${minutes} د`;
  if (minutes < 1440) return `قبل ${Math.floor(minutes / 60)} س`;
  return `قبل ${Math.floor(minutes / 1440)} ي`;
}

export const agoSince = (iso: string) => (isArabic ? arabicAgo(iso) : formatRelativeTimeLabel(iso));

export const ago = (thread: EnvironmentThreadShell) => {
  const when = touched(thread);
  return when ? agoSince(when) : "";
};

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
