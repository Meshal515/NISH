import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";

import { cn } from "../../lib/utils";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { ago, threadKey, useNishProjects, useNishThreads, useOpenThread } from "./data";
import { accountColour } from "./family";
import { isArabic, nishChatTitle, nishDir } from "./text";
import {
  NishThreadStatusBadge,
  resolveNishThreadState,
  type NishThreadVisualState,
} from "./ThreadStatusBadge";

const URGENCY: Partial<Record<NishThreadVisualState, number>> = {
  approval: 0,
  question: 0,
  failed: 1,
  limited: 1,
  working: 2,
  done: 3,
  plan: 3,
};
const ROWS = 4;

/** The home's one list: what waits for you, what is running, then where you left off. */
export function NishHomeNow() {
  const threads = useNishThreads();
  const projects = useNishProjects();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const open = useOpenThread();
  const rows = threads
    .map((thread) => ({
      thread,
      state: resolveNishThreadState({
        ...thread,
        lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, visited[threadKey(thread)]),
      }),
    }))
    // Stable, so equals keep the newest first.
    .toSorted((a, b) => (URGENCY[a.state] ?? 4) - (URGENCY[b.state] ?? 4))
    .slice(0, ROWS);
  const projectName = (thread: (typeof threads)[number]) =>
    projects.find((project) =>
      project.memberProjectRefs.some(
        (ref) => ref.environmentId === thread.environmentId && ref.projectId === thread.projectId,
      ),
    )?.displayName;
  return (
    <div
      data-nish-home-now=""
      dir={nishDir}
      className="pointer-events-auto mt-6 w-full max-w-md px-4 sm:px-0"
    >
      <HomeLimits />
      {rows.length > 0 ? (
        <div data-nish-late="">
          <ul className="nish-card divide-y divide-border text-start">
            {rows.map(({ thread, state }) => (
              <li key={threadKey(thread)}>
                <button
                  type="button"
                  onClick={() => open(thread)}
                  className="flex min-h-14 w-full touch-manipulation items-center gap-3 px-4 py-2 text-start outline-none transition-colors hover:bg-[var(--nish-surface)] active:bg-[var(--nish-surface)] focus-visible:bg-[var(--nish-surface)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] text-foreground">
                      <bdi>{nishChatTitle(thread.title)}</bdi>
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      <bdi>{projectName(thread) ?? ""}</bdi>
                    </span>
                  </span>
                  {state === "idle" ? (
                    <span className="shrink-0 text-xs text-[var(--nish-faint)] tabular-nums">
                      {ago(thread)}
                    </span>
                  ) : (
                    <NishThreadStatusBadge state={state} style="svg-label" pulse />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** What each account has left, in its own colour. Accounts that report nothing are left out. */
function HomeLimits() {
  const navigate = useNavigate();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const accounts = entries.flatMap((entry) => {
    const windows = entry.snapshot.usageLimits?.windows ?? [];
    if (windows.length === 0) return [];
    // The tightest window is the one that stops the work.
    const left = Math.max(
      0,
      Math.floor(100 - Math.max(...windows.map((window) => window.usedPercent))),
    );
    return [
      {
        id: entry.instanceId,
        name: entry.displayName,
        left,
        colour: accountColour(entries, entry),
      },
    ];
  });
  if (accounts.length === 0) return null;
  return (
    <div data-nish-late="">
      <div>
        <button
          type="button"
          onClick={() => void navigate({ to: "/usage" })}
          aria-label={isArabic ? "الباقي من حصة حساباتك" : "What your accounts have left"}
          className="mb-3 flex w-full flex-wrap gap-x-5 gap-y-2 rounded-xl px-1 py-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
        >
          {accounts.map((account) => (
            <span key={account.id} className="flex min-w-28 flex-1 items-center gap-2 text-xs">
              <bdi className="min-w-0 truncate" style={{ color: account.colour }}>
                {account.name}
              </bdi>
              <span
                aria-hidden
                className="h-1 min-w-8 flex-1 overflow-hidden rounded-full bg-[var(--nish-raised)]"
              >
                <span
                  className={cn("block h-full rounded-full", account.left < 10 && "bg-[#FF7A68]")}
                  style={{
                    width: `${account.left}%`,
                    ...(account.left < 10 ? {} : { background: account.colour }),
                  }}
                />
              </span>
              <span className="text-muted-foreground tabular-nums">{account.left}%</span>
            </span>
          ))}
        </button>
      </div>
    </div>
  );
}
