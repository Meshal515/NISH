import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedProjectRef } from "@t3tools/contracts";

type RecentThread = Pick<EnvironmentThreadShell,
  "id" | "projectId" | "environmentId" | "title" | "updatedAt" | "archivedAt" | "snoozedUntil" |
  "hasPendingApprovals" | "hasPendingUserInput" | "delegatedFrom" | "workflowRun" | "visibleItemCount"
>;

function priority(thread: RecentThread) {
  return thread.hasPendingApprovals ? 2 : thread.hasPendingUserInput ? 1 : 0;
}

export function recentForProject<T extends RecentThread>(
  visible: readonly T[], project: ScopedProjectRef | null, now: number,
): T[] {
  if (!project) return [];
  const result: T[] = [];
  for (const thread of visible) {
    if (thread.environmentId !== project.environmentId || thread.projectId !== project.projectId ||
        thread.archivedAt || thread.delegatedFrom || thread.workflowRun ||
        (thread.snoozedUntil && Date.parse(thread.snoozedUntil) > now) ||
        (!thread.visibleItemCount && !priority(thread))) continue;
    const index = result.findIndex((other) =>
      priority(thread) > priority(other) ||
      (priority(thread) === priority(other) && Date.parse(thread.updatedAt) > Date.parse(other.updatedAt)),
    );
    if (index >= 0) result.splice(index, 0, thread);
    else if (result.length < 3) result.push(thread);
    if (result.length > 3) result.pop();
  }
  return result;
}
