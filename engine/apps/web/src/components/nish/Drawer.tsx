import { useMatches, useNavigate } from "@tanstack/react-router";
import { startTransition, useState, type ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useThreadActionMenu } from "../../hooks/useThreadActionMenu";
import { cn } from "../../lib/utils";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { useSidebar } from "../ui/sidebar";
import { NishWorkingMark } from "./ActivityIcon";
import {
  ago,
  threadKey,
  useCurrentProvider,
  useNewChat,
  useNishProjects,
  useNishThreads,
  useOpenThread,
} from "./data";
import { NishIcon, NishLogo, type NishIconName } from "./icons";
import { useNishPreferences } from "./preferences";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";
import {
  NishThreadStatusBadge,
  nishThreadStatusLabel,
  nishThreadStatusRailClass,
  resolveNishThreadState,
  type NishThreadVisualState,
} from "./ThreadStatusBadge";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";

const press =
  "touch-manipulation outline-none transition-[background-color,scale] duration-150 active:scale-[0.98] active:bg-[var(--nish-raised)] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-foreground/30";

type AttentionFilter = "all" | "attention" | "working" | "done";

function Item(props: {
  icon: NishIconName;
  label: string;
  onClick: () => void;
  trailing?: ReactNode;
  small?: boolean;
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      aria-expanded={props.expanded}
      onClick={props.onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-3 text-start",
        props.small ? "h-10 ps-6 text-sm text-muted-foreground" : "h-11 text-[15px]",
        press,
      )}
    >
      <NishIcon name={props.icon} className={props.small ? "size-[18px]" : "size-[21px]"} />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.trailing}
    </button>
  );
}

/** Grid rows animate, so opening a section never jumps. */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-260 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function ThreadRow({
  thread,
  state,
  active,
  onOpen,
}: {
  thread: EnvironmentThreadShell;
  state: NishThreadVisualState;
  active: boolean;
  onOpen: () => void;
}) {
  const { sidebarStatusStyle, sidebarStatusPulse, sidebarCompact } = useNishPreferences();
  const { openMenu } = useThreadActionMenu({
    threadRef: scopeThreadRef(thread.environmentId, thread.id),
    projectCwd: null,
    canShareWithGuest: false,
  });
  const statusLabel = nishThreadStatusLabel(state);
  const rail = nishThreadStatusRailClass(state);

  return (
    <button
      type="button"
      data-nish-drawer-thread={state}
      aria-current={active ? "page" : undefined}
      onClick={onOpen}
      aria-label={[thread.title, statusLabel].filter(Boolean).join(" · ")}
      // A long press on the phone.
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu({ x: event.clientX, y: event.clientY });
      }}
      className={cn(
        "relative flex w-full items-center gap-2.5 rounded-xl px-3 text-start",
        sidebarCompact ? "min-h-[38px] py-1" : "min-h-11 py-1.5",
        active
          ? "bg-[var(--nish-raised)] font-medium text-foreground ring-1 ring-inset ring-[var(--nish-edge)]"
          : "text-foreground/92 hover:bg-[var(--nish-surface)]/80",
        press,
      )}
    >
      {rail ? (
        <span
          aria-hidden="true"
          className={cn("absolute inset-y-2.5 start-0.5 w-[2.5px] rounded-full opacity-85", rail)}
        />
      ) : null}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          sidebarCompact ? "text-[13.5px]" : "text-sm",
          state === "done" || state === "approval" || state === "question" ? "font-medium text-foreground" : null,
        )}
      >
        <bdi>{thread.title}</bdi>
      </span>
      {state !== "idle" ? (
        <NishThreadStatusBadge
          state={state}
          style={sidebarStatusStyle}
          pulse={sidebarStatusPulse}
        />
      ) : (
        <span className="shrink-0 text-[11.5px] text-[var(--nish-faint)] tabular-nums">
          {ago(thread)}
        </span>
      )}
    </button>
  );
}

/** The phone's side panel, built for silky daily use even with 100+ threads. */
export function NishDrawer() {
  const navigate = useNavigate();
  const { setOpenMobile, isMobile, toggleSidebar } = useSidebar();
  const threads = useNishThreads();
  const projects = useNishProjects();
  const openThread = useOpenThread();
  const newChat = useNewChat();
  const provider = useCurrentProvider();
  const visitedMap = useUiStateStore((state) => state.threadLastVisitedAtById);
  const { sidebarStatusPulse } = useNishPreferences();
  const activeRouteKey = useMatches({
    select: (matches) => {
      const ref = resolveThreadRouteRef(matches.at(-1)?.params ?? {});
      return ref ? scopedThreadKey(ref) : null;
    },
  });

  const [more, setMore] = useState(false);
  const [showRunning, setShowRunning] = useState(false);
  const [showPinned, setShowPinned] = useState(true);
  const [showRecent, setShowRecent] = useState(true);
  const [showPinnedChats, setShowPinnedChats] = useState(true);
  const [filter, setFilter] = useState<AttentionFilter>("all");
  const [shown, setShown] = useState(12);

  const close = () => setOpenMobile(false);
  const after = (run: () => void) => startTransition(run);
  const go = (to: string, search?: object) => {
    close();
    after(() => void navigate({ to, ...(search ? { search } : {}) } as never));
  };
  const open = (thread: EnvironmentThreadShell) => {
    close();
    after(() => openThread(thread));
  };

  const stateByKey = new Map<string, NishThreadVisualState>();
  const workingThreads: EnvironmentThreadShell[] = [];
  const attentionThreads: EnvironmentThreadShell[] = [];
  const doneThreads: EnvironmentThreadShell[] = [];

  for (const thread of threads) {
    const key = threadKey(thread);
    const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visitedMap[key]);
    const state = resolveNishThreadState({ ...thread, lastVisitedAt });
    stateByKey.set(key, state);
    if (state === "working") workingThreads.push(thread);
    if (state === "approval" || state === "question") attentionThreads.push(thread);
    if (state === "done") doneThreads.push(thread);
  }

  const runningAndWaiting = [...attentionThreads, ...workingThreads];
  const hasAttentionStrip =
    workingThreads.length > 0 || attentionThreads.length > 0 || doneThreads.length > 0;
  const effectiveFilter: AttentionFilter =
    filter === "working" && workingThreads.length === 0
      ? "all"
      : filter === "attention" && attentionThreads.length === 0
        ? "all"
        : filter === "done" && doneThreads.length === 0
          ? "all"
          : filter;

  const matchesFilter = (thread: EnvironmentThreadShell) => {
    if (effectiveFilter === "all") return true;
    const state = stateByKey.get(threadKey(thread)) ?? "idle";
    if (effectiveFilter === "working") return state === "working";
    if (effectiveFilter === "attention") return state === "approval" || state === "question";
    return state === "done";
  };

  const pinnedChats = threads.filter((thread) => thread.pinnedAt != null && matchesFilter(thread));
  const recentChats = threads.filter((thread) => thread.pinnedAt == null && matchesFilter(thread));
  const pinnedProjects = projects.filter((project) => project.pinned);
  const otherProjects = projects.filter((project) => !project.pinned);
  const remainingCount = Math.max(0, recentChats.length - shown);

  const projectRow = (project: (typeof projects)[number]) => (
    <div key={project.projectKey} className="flex items-center">
      <button
        type="button"
        onClick={() => go("/nish/project", { key: project.projectKey })}
        className={cn("flex h-10 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-start", press)}
      >
        <NishIcon name="folder" className="size-[18px] shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm">
          <bdi>{project.displayName}</bdi>
        </span>
      </button>
      <button
        type="button"
        aria-label={t.projectSettings}
        onClick={() => go("/settings/projects", { project: project.projectKey, machine: undefined })}
        className={cn("grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground", press)}
      >
        <NishIcon name="more" className="size-[18px]" />
      </button>
    </div>
  );

  const head = (
    icon: NishIconName,
    label: string,
    count: number,
    expanded: boolean,
    toggle: () => void,
  ) => (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={toggle}
      className="flex h-10 w-full items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      <NishIcon name={icon} className="size-[15px]" />
      <span>{label}</span>
      <span className="rounded-full bg-[var(--nish-surface)] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums">
        {count}
      </span>
      <NishIcon
        name="chev"
        className={cn(
          "ms-auto size-3.5 transition-transform duration-200 motion-reduce:transition-none",
          !expanded && "-rotate-90 rtl:rotate-90",
        )}
      />
    </button>
  );

  return (
    <div
      data-nish-drawer=""
      dir={nishDir}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--nish-drawer)] text-foreground"
    >
      <header className="flex shrink-0 items-center gap-2.5 px-5 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
        <NishLogo className="h-7" />
        <span className="flex-1 text-[19px] font-semibold">NISH</span>
        <button
          type="button"
          aria-label={t.close}
          onClick={isMobile ? close : toggleSidebar}
          className={cn("-me-2 grid size-10 place-items-center rounded-full text-muted-foreground", press)}
        >
          <NishIcon name="close" className="size-[22px]" />
        </button>
      </header>
      <div
        data-nish-drawer-scroll=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-2.5 pb-4"
      >
        <button
          type="button"
          onClick={() => {
            close();
            openCommandPalette();
          }}
          className="mx-0.5 mb-2 flex h-11 w-[calc(100%-0.25rem)] items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-[15px] text-muted-foreground"
        >
          <NishIcon name="search" className="size-[19px]" />
          {t.search}
        </button>
        <Item icon="newchat" label={t.newChat} onClick={() => (close(), after(newChat))} />
        <Item
          icon="tasks"
          label={t.running}
          expanded={showRunning}
          onClick={() => setShowRunning((value) => !value)}
          trailing={
            runningAndWaiting.length > 0 ? (
              <span className="flex items-center gap-1.5">
                {attentionThreads.length > 0 ? (
                  <span className="inline-flex h-5.5 items-center gap-1 rounded-full bg-[#F5B759]/15 px-2 text-[11px] font-medium text-[#B45309] ring-1 ring-inset ring-[#F5B759]/30 dark:text-[#F7C774] tabular-nums">
                    <span className="size-1.5 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
                    {attentionThreads.length}
                  </span>
                ) : null}
                {workingThreads.length > 0 ? (
                  <span className="inline-flex h-5.5 items-center gap-1 rounded-full bg-[#60BFFF]/12 px-2 text-[11px] font-medium text-[#0284C7] ring-1 ring-inset ring-[#60BFFF]/25 dark:text-[#7CCBFF] tabular-nums">
                    {sidebarStatusPulse ? (
                      <NishWorkingMark size="sm" className="size-3 text-[#0284C7] dark:text-[#60BFFF]" />
                    ) : (
                      <span className="size-1.5 rounded-full bg-[#0284C7] dark:bg-[#60BFFF]" />
                    )}
                    {workingThreads.length}
                  </span>
                ) : null}
              </span>
            ) : null
          }
        />
        <Fold open={showRunning}>
          {runningAndWaiting.length === 0 ? (
            <p className="px-6 py-2 text-[13px] text-muted-foreground">{t.nothingRunning}</p>
          ) : null}
          {showRunning &&
            runningAndWaiting.map((thread) => {
              const key = threadKey(thread);
              return (
                <ThreadRow
                  key={key}
                  thread={thread}
                  state={stateByKey.get(key) ?? "idle"}
                  active={key === activeRouteKey}
                  onOpen={() => open(thread)}
                />
              );
            })}
        </Fold>
        <Item icon="canvas" label={t.canvas} onClick={() => go("/nish/canvas")} />
        <Item icon="vault" label={t.vault} onClick={() => go("/nish/vault")} />
        <Item icon="plugins" label={t.plugins} onClick={() => go("/settings/tools")} />
        <Item icon="auto" label={t.automations} onClick={() => go("/settings/scheduled-tasks")} />
        <Item
          icon="more"
          label={t.more}
          expanded={more}
          onClick={() => setMore((value) => !value)}
          trailing={
            <NishIcon
              name="chev"
              className={cn(
                "size-4 text-muted-foreground transition-transform duration-200",
                more && "rotate-180",
              )}
            />
          }
        />
        <Fold open={more}>
          <Item small icon="pr" label={t.pullRequests} onClick={() => go("/pull-requests", readPullRequestListPreferences())} />
          <Item small icon="issue" label={t.issues} onClick={() => go("/issues", readIssueListPreferences())} />
          <Item small icon="flow" label={t.workflows} onClick={() => go("/workflows")} />
          <Item small icon="usage" label={t.usage} onClick={() => go("/usage")} />
          <Item small icon="archive" label={t.archived} onClick={() => go("/settings/archived")} />
        </Fold>

        <div className="mx-3 my-3 h-px bg-[var(--nish-line)]" />
        <div className="flex items-center ps-3">
          <h2 className="flex-1 text-[15px] font-semibold">{t.projects}</h2>
          <button
            type="button"
            aria-label={t.addProject}
            onClick={() => {
              close();
              openCommandPalette({ open: "add-project" });
            }}
            className={cn("grid size-10 place-items-center rounded-full", press)}
          >
            <NishIcon name="plus" className="size-5" />
          </button>
        </div>
        {projects.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{t.noProjects}</p>
        ) : null}
        {pinnedProjects.length > 0 ? (
          <>
            {head("pin", t.pinned, pinnedProjects.length, showPinned, () =>
              setShowPinned((value) => !value),
            )}
            <Fold open={showPinned}>{showPinned ? pinnedProjects.map(projectRow) : null}</Fold>
          </>
        ) : null}
        {otherProjects.length > 0 ? (
          <>
            {head("auto", t.recent, otherProjects.length, showRecent, () =>
              setShowRecent((value) => !value),
            )}
            <Fold open={showRecent}>{showRecent ? otherProjects.map(projectRow) : null}</Fold>
          </>
        ) : null}

        <div className="mx-3 my-3 h-px bg-[var(--nish-line)]" />
        {hasAttentionStrip ? (
          <div
            data-nish-drawer-filters=""
            className="mb-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {(
              [
                { id: "all", label: isArabic ? "الكل" : "All", count: threads.length },
                ...(attentionThreads.length > 0
                  ? [
                      {
                        id: "attention" as const,
                        label: isArabic ? "تحتاجك" : "Needs you",
                        count: attentionThreads.length,
                      },
                    ]
                  : []),
                ...(workingThreads.length > 0
                  ? [
                      {
                        id: "working" as const,
                        label: isArabic ? "يعمل" : "Working",
                        count: workingThreads.length,
                      },
                    ]
                  : []),
                ...(doneThreads.length > 0
                  ? [
                      {
                        id: "done" as const,
                        label: isArabic ? "خلصت" : "Done",
                        count: doneThreads.length,
                      },
                    ]
                  : []),
              ] as const
            ).map((chip) => {
              const active = effectiveFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(chip.id)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                    active
                      ? "bg-foreground text-background"
                      : "bg-[var(--nish-surface)] text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{chip.label}</span>
                  <span className="opacity-70 tabular-nums">{chip.count}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {pinnedChats.length > 0 && (
          <>
            {head(
              "pin",
              isArabic ? "المحادثات المثبّتة" : "Pinned chats",
              pinnedChats.length,
              showPinnedChats,
              () => setShowPinnedChats((value) => !value),
            )}
            <Fold open={showPinnedChats}>
              {showPinnedChats
                ? pinnedChats.map((thread) => {
                    const key = threadKey(thread);
                    return (
                      <ThreadRow
                        key={key}
                        thread={thread}
                        state={stateByKey.get(key) ?? "idle"}
                        active={key === activeRouteKey}
                        onOpen={() => open(thread)}
                      />
                    );
                  })
                : null}
            </Fold>
          </>
        )}
        {(recentChats.length > 0 || threads.length === 0) && (
          <div className="flex items-center justify-between px-3 pt-2 pb-1">
            <h2 className="text-xs text-muted-foreground">{t.recentChats}</h2>
            {recentChats.length > 0 ? (
              <span className="text-[11px] text-muted-foreground/75 tabular-nums">
                {recentChats.length}
              </span>
            ) : null}
          </div>
        )}
        {threads.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{t.noChats}</p>
        ) : null}
        <div className="flex flex-col gap-0.5">
          {recentChats.slice(0, shown).map((thread) => {
            const key = threadKey(thread);
            return (
              <ThreadRow
                key={key}
                thread={thread}
                state={stateByKey.get(key) ?? "idle"}
                active={key === activeRouteKey}
                onOpen={() => open(thread)}
              />
            );
          })}
        </div>
        {remainingCount > 0 || shown > 12 ? (
          <div className="mt-2 flex items-center gap-2 px-1">
            {remainingCount > 0 ? (
              <button
                type="button"
                onClick={() => setShown((value) => value + 20)}
                className={cn(
                  "flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--nish-surface)] px-3 text-xs font-medium text-foreground/85",
                  press,
                )}
              >
                <span>
                  {isArabic
                    ? `عرض المزيد (${remainingCount} متبقّية)`
                    : `Show more (${remainingCount} left)`}
                </span>
              </button>
            ) : null}
            {shown > 12 ? (
              <button
                type="button"
                onClick={() => setShown(12)}
                className={cn(
                  "flex h-10 shrink-0 items-center justify-center rounded-xl px-3 text-xs text-muted-foreground",
                  press,
                )}
              >
                {isArabic ? "طيّ" : "Less"}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <footer
        data-nish-drawer-footer=""
        className="shrink-0 border-t border-[var(--nish-line)] bg-[var(--nish-drawer)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => go("/nish/account")}
            className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-start", press)}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--nish-raised)]">
              {provider ? (
                <ProviderInstanceIcon
                  driverKind={provider.driver}
                  displayName={provider.displayName ?? provider.driver}
                  showBadge={false}
                />
              ) : (
                <NishIcon name="user" className="size-[18px]" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm">
                {provider ? (provider.displayName ?? provider.driver) : t.account}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {provider ? t.currentAccount : t.noAccount}
              </span>
            </span>
          </button>
          <button
            type="button"
            aria-label={t.settings}
            onClick={() => go("/settings")}
            className={cn("grid size-10 shrink-0 place-items-center rounded-full", press)}
          >
            <NishIcon name="gear" className="size-[22px]" />
          </button>
        </div>
      </footer>
    </div>
  );
}
