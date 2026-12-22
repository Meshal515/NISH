import { useMatches, useNavigate } from "@tanstack/react-router";
import { DownloadIcon } from "lucide-react";
import { startTransition, useState, type ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useThreadActionMenu } from "../../hooks/useThreadActionMenu";
import { cn, isMacPlatform } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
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
import { openRepositoryPicker } from "./RepositoryPicker";
import { isArabic, nishChatTitle, nishDir } from "./text";
import { shellText as t } from "./textShell";
import { startNishUpdate, useNishUpdate } from "./update";
import {
  NishThreadStatusBadge,
  nishThreadStatusLabel,
  nishThreadStatusRailClass,
  resolveNishThreadState,
  type NishThreadVisualState,
} from "./ThreadStatusBadge";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";

/** The palette's keys as this machine names them. */
const paletteKeys =
  typeof navigator !== "undefined" && isMacPlatform(navigator.platform) ? "⌘K" : "Ctrl K";

const press =
  "touch-manipulation outline-none transition-[background-color,scale] duration-150 active:scale-[0.98] active:bg-[var(--nish-raised)] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-foreground/30";

type AttentionFilter = "all" | "attention" | "working" | "done";

function resolveCustomIconProject(project: SidebarProjectSnapshot) {
  if (project.projectIcon || project.faviconPath) return project;
  return (
    project.memberProjects.find((member) => Boolean(member.projectIcon || member.faviconPath)) ??
    null
  );
}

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
      aria-label={[nishChatTitle(thread.title), statusLabel].filter(Boolean).join(" · ")}
      // A long press on the phone.
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu({ x: event.clientX, y: event.clientY });
      }}
      className={cn(
        "relative flex w-full items-center gap-2.5 rounded-xl px-3 text-start",
        sidebarCompact ? "min-h-[38px] py-1" : "min-h-11 py-1.5",
        active
          ? "bg-[var(--nish-surface)] font-medium text-foreground"
          : "text-foreground/92 hover:bg-[var(--nish-surface)]/70",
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
          state === "done" || state === "approval" || state === "question"
            ? "font-medium text-foreground"
            : null,
        )}
      >
        <bdi>{nishChatTitle(thread.title)}</bdi>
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
/** Chats outside any project are NISH's own: the drawer names them so, not "No project". */
const projectName = (project: SidebarProjectSnapshot) =>
  project.isScratch ? "NISH" : project.displayName;

export function NishDrawer() {
  const navigate = useNavigate();
  const { setOpenMobile, isMobile, toggleSidebar } = useSidebar();
  const threads = useNishThreads();
  const projects = useNishProjects();
  const openThread = useOpenThread();
  const newChat = useNewChat();
  const provider = useCurrentProvider();
  const updateVersion = useNishUpdate();
  const visitedMap = useUiStateStore((state) => state.threadLastVisitedAtById);
  const { sidebarStatusPulse, sidebarActiveDock } = useNishPreferences();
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
  const [searchQuery, setSearchQuery] = useState("");
  const [dockExpanded, setDockExpanded] = useState(false);
  const [shown, setShown] = useState(12);

  const close = () => setOpenMobile(false);
  const after = (run: () => void) => startTransition(run);
  const go = (to: string, search?: object) => {
    setSearchQuery("");
    close();
    after(() => void navigate({ to, ...(search ? { search } : {}) } as never));
  };
  const open = (thread: EnvironmentThreadShell) => {
    setSearchQuery("");
    close();
    after(() => openThread(thread));
  };

  const stateByKey = new Map<string, NishThreadVisualState>();
  const workingThreads: EnvironmentThreadShell[] = [];
  const attentionThreads: EnvironmentThreadShell[] = [];
  const doneThreads: EnvironmentThreadShell[] = [];
  let hasApprovalAttention = false;

  for (const thread of threads) {
    const key = threadKey(thread);
    const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visitedMap[key]);
    const state = resolveNishThreadState({ ...thread, lastVisitedAt });
    stateByKey.set(key, state);
    if (state === "working") workingThreads.push(thread);
    if (state === "approval" || state === "question") {
      attentionThreads.push(thread);
      if (state === "approval") hasApprovalAttention = true;
    }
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

  const wanted = searchQuery.trim().toLowerCase();
  const isSearching = wanted.length > 0;
  const projectNameByMemberKey = new Map<string, string>();
  for (const project of projects) {
    for (const ref of project.memberProjectRefs) {
      projectNameByMemberKey.set(`${ref.environmentId}:${ref.projectId}`, projectName(project));
    }
  }

  const matchesProjectSearch = (project: SidebarProjectSnapshot) =>
    !isSearching ||
    projectName(project).toLowerCase().includes(wanted) ||
    project.memberProjects.some((member) => member.workspaceRoot.toLowerCase().includes(wanted));

  const matchesThreadSearch = (thread: EnvironmentThreadShell) =>
    !isSearching ||
    thread.title.toLowerCase().includes(wanted) ||
    (projectNameByMemberKey
      .get(`${thread.environmentId}:${thread.projectId}`)
      ?.toLowerCase()
      .includes(wanted) ??
      false);

  const matchesFilter = (thread: EnvironmentThreadShell) => {
    if (effectiveFilter === "all") return true;
    const state = stateByKey.get(threadKey(thread)) ?? "idle";
    if (effectiveFilter === "working") return state === "working";
    if (effectiveFilter === "attention") return state === "approval" || state === "question";
    return state === "done";
  };

  const pinnedChats = threads.filter(
    (thread) => thread.pinnedAt != null && matchesFilter(thread) && matchesThreadSearch(thread),
  );
  const recentChats = threads.filter(
    (thread) => thread.pinnedAt == null && matchesFilter(thread) && matchesThreadSearch(thread),
  );
  const pinnedProjects = projects.filter(
    (project) => project.pinned && matchesProjectSearch(project),
  );
  const otherProjects = projects.filter(
    (project) => !project.pinned && matchesProjectSearch(project),
  );
  const visibleRecentChats = isSearching ? recentChats : recentChats.slice(0, shown);
  const remainingCount = isSearching ? 0 : Math.max(0, recentChats.length - shown);
  const totalSearchMatches =
    pinnedProjects.length + otherProjects.length + pinnedChats.length + recentChats.length;
  const showActiveDock = sidebarActiveDock && runningAndWaiting.length > 0;

  const openFullPalette = () => {
    const pending = searchQuery.trim();
    setSearchQuery("");
    close();
    openCommandPalette(pending ? { query: pending } : undefined);
  };

  const projectRow = (project: (typeof projects)[number]) => {
    const iconProject = resolveCustomIconProject(project);
    return (
      <div key={project.projectKey} className="flex items-center">
        <button
          type="button"
          onClick={() => go("/nish/project", { key: project.projectKey })}
          className={cn(
            "flex h-10 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-start",
            press,
          )}
        >
          {iconProject ? (
            <ProjectFavicon project={iconProject} className="size-[18px] shrink-0" defer />
          ) : (
            <NishIcon name="folder" className="size-[18px] shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1 truncate text-sm">
            <bdi>{projectName(project)}</bdi>
          </span>
        </button>
        <button
          type="button"
          aria-label={t.projectSettings}
          onClick={() =>
            go("/settings/projects", { project: project.projectKey, machine: undefined })
          }
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground",
            press,
          )}
        >
          <NishIcon name="more" className="size-[18px]" />
        </button>
      </div>
    );
  };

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
      <span className="text-[11px] opacity-65 tabular-nums">{count}</span>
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
          aria-label={isMobile ? t.close : t.hideSidebar}
          onClick={isMobile ? close : toggleSidebar}
          className={cn(
            "-me-2 grid size-10 place-items-center rounded-full text-muted-foreground hover:text-foreground",
            press,
          )}
        >
          {isMobile ? (
            <NishIcon name="close" className="size-[22px]" />
          ) : (
            <NishIcon name="panel" className="size-5 ltr:-scale-x-100" />
          )}
        </button>
      </header>
      <div
        data-nish-drawer-scroll=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-2.5 pb-4"
      >
        <div
          role="search"
          data-nish-drawer-search=""
          className="mx-0.5 mb-2 flex h-11 w-[calc(100%-0.25rem)] items-center gap-2 rounded-[14px] bg-[var(--nish-surface)] ps-3 pe-1.5 text-muted-foreground ring-1 ring-inset ring-transparent transition-[box-shadow,background-color] duration-150 focus-within:ring-foreground/25"
        >
          <NishIcon name="search" className="size-[18px] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && searchQuery) {
                event.stopPropagation();
                setSearchQuery("");
              }
            }}
            dir="auto"
            aria-label={isArabic ? "بحث في المشاريع والمحادثات" : "Search projects and chats"}
            placeholder={t.search}
            className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-[15px]"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label={isArabic ? "مسح البحث" : "Clear search"}
              onClick={() => setSearchQuery("")}
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground",
                press,
              )}
            >
              <NishIcon name="close" className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={isArabic ? "فتح البحث الشامل والأوامر" : "Open command palette"}
            title={
              isArabic
                ? `البحث الشامل والأوامر (${paletteKeys})`
                : `Command palette (${paletteKeys})`
            }
            onClick={openFullPalette}
            className={cn(
              "inline-flex h-8 shrink-0 items-center justify-center gap-0.5 rounded-lg px-2 text-[11.5px] font-medium text-muted-foreground hover:text-foreground",
              press,
            )}
          >
            <span dir="ltr" className="leading-none">
              {paletteKeys}
            </span>
          </button>
        </div>

        {!isSearching ? (
          <>
            <Item icon="newchat" label={t.newChat} onClick={() => (close(), after(newChat))} />
            <Item
              icon="tasks"
              label={t.running}
              expanded={showRunning}
              onClick={() => setShowRunning((value) => !value)}
              trailing={
                runningAndWaiting.length > 0 ? (
                  <span className="flex items-center gap-3 text-[12px] font-medium tabular-nums">
                    {attentionThreads.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#F5B759]">
                        <span className="size-1.5 rounded-full bg-[#D97706] dark:bg-[#F5B759]" />
                        {attentionThreads.length}
                      </span>
                    ) : null}
                    {workingThreads.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#60BFFF]">
                        {sidebarStatusPulse ? (
                          <NishWorkingMark
                            size="sm"
                            className="size-3.5 text-[#0284C7] dark:text-[#60BFFF]"
                          />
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
            <Item icon="library" label={t.library} onClick={() => go("/nish/library")} />
            <Item icon="plugins" label={t.plugins} onClick={() => go("/settings/tools")} />
            <Item
              icon="auto"
              label={t.automations}
              onClick={() => go("/settings/scheduled-tasks")}
            />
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
              <Item
                small
                icon="pr"
                label={t.pullRequests}
                onClick={() => go("/pull-requests", readPullRequestListPreferences())}
              />
              <Item
                small
                icon="issue"
                label={t.issues}
                onClick={() => go("/issues", readIssueListPreferences())}
              />
              <Item small icon="flow" label={t.workflows} onClick={() => go("/workflows")} />
              <Item small icon="usage" label={t.usage} onClick={() => go("/usage")} />
              <Item
                small
                icon="archive"
                label={t.archived}
                onClick={() => go("/settings/archived")}
              />
            </Fold>

            <div className="mx-3 my-3 h-px bg-[var(--nish-line)]" />
          </>
        ) : null}

        {isSearching && totalSearchMatches === 0 ? (
          <div role="status" className="flex flex-col items-center gap-3 px-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              {isArabic ? "لا توجد مشاريع أو محادثات مطابقة." : "No matching projects or chats."}
            </p>
            <button
              type="button"
              onClick={openFullPalette}
              className={cn(
                "inline-flex h-10 items-center gap-2 rounded-full bg-[var(--nish-surface)] px-4 text-xs font-medium text-foreground ring-1 ring-inset ring-[var(--nish-edge)]",
                press,
              )}
            >
              <NishIcon name="search" className="size-3.5" />
              <span>
                {isArabic ? "بحث شامل في الرسائل والأوامر" : "Search all messages & commands"}
              </span>
            </button>
          </div>
        ) : null}

        {!isSearching || pinnedProjects.length + otherProjects.length > 0 ? (
          <>
            <div className="flex items-center ps-3">
              <h2 className="flex-1 text-[15px] font-semibold">{t.projects}</h2>
              <button
                type="button"
                aria-label={t.addProject}
                onClick={() => {
                  setSearchQuery("");
                  close();
                  openRepositoryPicker();
                }}
                className={cn("grid size-10 place-items-center rounded-full", press)}
              >
                <NishIcon name="plus" className="size-5" />
              </button>
            </div>
            {!isSearching && projects.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">{t.noProjects}</p>
            ) : null}
            {pinnedProjects.length > 0 ? (
              <>
                {head("pin", t.pinned, pinnedProjects.length, isSearching || showPinned, () =>
                  setShowPinned((value) => !value),
                )}
                <Fold open={isSearching || showPinned}>
                  {isSearching || showPinned ? pinnedProjects.map(projectRow) : null}
                </Fold>
              </>
            ) : null}
            {otherProjects.length > 0 ? (
              <>
                {head("auto", t.recent, otherProjects.length, isSearching || showRecent, () =>
                  setShowRecent((value) => !value),
                )}
                <Fold open={isSearching || showRecent}>
                  {isSearching || showRecent ? otherProjects.map(projectRow) : null}
                </Fold>
              </>
            ) : null}
          </>
        ) : null}

        {!isSearching ||
        (pinnedProjects.length + otherProjects.length > 0 &&
          pinnedChats.length + recentChats.length > 0) ? (
          <div className="mx-3 my-3 h-px bg-[var(--nish-line)]" />
        ) : null}

        {!isSearching && hasAttentionStrip ? (
          <div
            data-nish-drawer-filters=""
            className="mb-1.5 flex items-center gap-4 overflow-x-auto border-b border-[var(--nish-line)] px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
                        label: isArabic ? "مكتملة" : "Done",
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
                    "relative inline-flex h-9 shrink-0 items-center gap-1.5 text-xs font-medium transition-colors",
                    active
                      ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full after:bg-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>{chip.label}</span>
                  <span className="text-[11px] opacity-65 tabular-nums">{chip.count}</span>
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
              isSearching || showPinnedChats,
              () => setShowPinnedChats((value) => !value),
            )}
            <Fold open={isSearching || showPinnedChats}>
              {isSearching || showPinnedChats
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
        {(recentChats.length > 0 || (!isSearching && threads.length === 0)) && (
          <div className="flex items-center justify-between px-3 pt-2 pb-1">
            <h2 className="text-xs text-muted-foreground">{t.recentChats}</h2>
            {recentChats.length > 0 ? (
              <span className="text-[11px] text-muted-foreground/75 tabular-nums">
                {recentChats.length}
              </span>
            ) : null}
          </div>
        )}
        {!isSearching && threads.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{t.noChats}</p>
        ) : null}
        <div className="flex flex-col gap-0.5">
          {visibleRecentChats.map((thread) => {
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
        {!isSearching && (remainingCount > 0 || shown > 12) ? (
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
      {showActiveDock ? (
        <div
          data-nish-drawer-dock=""
          className="shrink-0 border-t border-[var(--nish-line)] bg-[var(--nish-drawer)]"
        >
          <Fold open={dockExpanded}>
            <div
              data-nish-drawer-dock-list=""
              className="flex max-h-44 flex-col gap-0.5 overflow-y-auto overscroll-contain border-b border-[var(--nish-line)] px-2.5 py-1.5"
            >
              {dockExpanded
                ? runningAndWaiting.map((thread) => {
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
            </div>
          </Fold>
          <button
            type="button"
            aria-expanded={dockExpanded}
            aria-label={
              isArabic ? "المهام الجارية والطلبات التي تحتاجك" : "Active and waiting chats"
            }
            onClick={() => setDockExpanded((value) => !value)}
            className={cn("flex min-h-11 w-full items-center gap-3 px-4 py-1.5 text-start", press)}
          >
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-4 text-[12px] font-medium tabular-nums">
              {workingThreads.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#0284C7] dark:text-[#60BFFF]">
                  {sidebarStatusPulse ? (
                    <NishWorkingMark
                      size="sm"
                      className="size-3.5 text-[#0284C7] dark:text-[#60BFFF]"
                    />
                  ) : (
                    <span className="size-1.5 rounded-full bg-[#0284C7] dark:bg-[#60BFFF]" />
                  )}
                  <span>
                    {isArabic
                      ? `يعمل الآن (${workingThreads.length})`
                      : `Working (${workingThreads.length})`}
                  </span>
                </span>
              ) : null}
              {attentionThreads.length > 0 ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5",
                    hasApprovalAttention
                      ? "text-[#B45309] dark:text-[#F5B759]"
                      : "text-[#6D28D9] dark:text-[#C4A0FF]",
                  )}
                >
                  <span className="relative inline-flex size-1.5 shrink-0 items-center justify-center">
                    {sidebarStatusPulse ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "nish-status-pulse-ring absolute -inset-1 rounded-full",
                          hasApprovalAttention
                            ? "bg-[#D97706] dark:bg-[#F5B759]"
                            : "bg-[#7C3AED] dark:bg-[#C4A0FF]",
                        )}
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative size-1.5 rounded-full",
                        hasApprovalAttention
                          ? "bg-[#D97706] dark:bg-[#F5B759]"
                          : "bg-[#7C3AED] dark:bg-[#C4A0FF]",
                      )}
                    />
                  </span>
                  <span>
                    {isArabic
                      ? `تحتاجك (${attentionThreads.length})`
                      : `Needs you (${attentionThreads.length})`}
                  </span>
                </span>
              ) : null}
            </span>
            <NishIcon
              name="chev"
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
                !dockExpanded && "rotate-180",
              )}
            />
          </button>
        </div>
      ) : null}
      <footer
        data-nish-drawer-footer=""
        className="shrink-0 border-t border-[var(--nish-line)] bg-[var(--nish-drawer)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => go("/nish/account")}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-start",
              press,
            )}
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
          {updateVersion ? (
            <button
              type="button"
              aria-label={
                isArabic ? `تنزيل تحديث نيش ${updateVersion}` : `Update NISH to ${updateVersion}`
              }
              onClick={startNishUpdate}
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full bg-[#171717] text-[#f4f1e9]",
                press,
              )}
            >
              <DownloadIcon aria-hidden="true" className="size-[22px] motion-safe:animate-pulse" />
            </button>
          ) : null}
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
