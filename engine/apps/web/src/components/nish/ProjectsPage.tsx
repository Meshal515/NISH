import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useProjectPin } from "../../hooks/useProjectGroupUpdate";
import { cn } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useUiStateStore } from "../../uiStateStore";
import { ProjectFavicon } from "../ProjectFavicon";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import {
  ago,
  isRunning,
  needsYou,
  threadKey,
  threadStatus,
  threadsOf,
  useNewChat,
  useNishProjects,
  useNishThreads,
  useOpenThread,
} from "./data";
import { NishIcon } from "./icons";
import { NishHead, NishPage, NishTitle, press } from "./Page";
import { useNishPreferences } from "./preferences";
import { NishProjectGlance } from "./ProjectGlance";
import { openRepositoryPicker } from "./RepositoryPicker";
import { isArabic } from "./text";
import { shellText as t } from "./textShell";
import {
  NishThreadStatusBadge,
  nishThreadStatusLabel,
  nishThreadStatusRailClass,
  resolveNishThreadState,
  type NishThreadVisualState,
} from "./ThreadStatusBadge";

const STATE_PRIORITY: Readonly<Record<NishThreadVisualState, number>> = {
  approval: 7,
  question: 6,
  working: 5,
  failed: 4,
  limited: 3,
  done: 2,
  plan: 1,
  idle: 0,
};

function resolveCustomIconProject(project: SidebarProjectSnapshot) {
  if (project.projectIcon || project.faviconPath) return project;
  return (
    project.memberProjects.find((member) => Boolean(member.projectIcon || member.faviconPath)) ??
    null
  );
}

function ProjectAvatar({ project }: { project: SidebarProjectSnapshot }) {
  const iconProject = resolveCustomIconProject(project);
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--nish-surface)]">
      {iconProject ? (
        <ProjectFavicon project={iconProject} className="size-5" defer />
      ) : (
        <NishIcon name={project.pinned ? "pin" : "folder"} className="size-5" />
      )}
    </span>
  );
}

export function NishProjectsPage() {
  const projects = useNishProjects();
  const threads = useNishThreads();
  const visitedMap = useUiStateStore((state) => state.threadLastVisitedAtById);
  const { sidebarStatusStyle, sidebarStatusPulse } = useNishPreferences();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const found = projects.filter(
    (project) =>
      project.displayName.toLowerCase().includes(wanted) ||
      project.memberProjects.some((member) => member.workspaceRoot.toLowerCase().includes(wanted)),
  );

  const row = (project: (typeof projects)[number]) => {
    const chats = threadsOf(project, threads);
    const busy = chats.filter(isRunning).length;
    const waiting = chats.some(needsYou);
    const newest = chats[0];
    let projectState: NishThreadVisualState = "idle";
    for (const chat of chats) {
      const key = threadKey(chat);
      const lastVisitedAt = resolveThreadLastVisitedAt(chat.lastVisitedAt, visitedMap[key]);
      const nextState = resolveNishThreadState({ ...chat, lastVisitedAt });
      if (STATE_PRIORITY[nextState] > STATE_PRIORITY[projectState]) {
        projectState = nextState;
      }
    }
    const sub = [
      waiting ? t.needsYou : busy > 0 ? t.agentsWorking(busy) : t.chatCount(chats.length),
      newest ? ago(newest) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <div key={project.projectKey} className="flex items-center">
        <button
          type="button"
          onClick={() =>
            void navigate({ to: "/nish/project", search: { key: project.projectKey } })
          }
          className={`flex min-h-[54px] min-w-0 flex-1 items-center gap-3.5 rounded-xl py-1.5 text-start ${press}`}
        >
          <ProjectAvatar project={project} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">
              <bdi>{project.displayName}</bdi>
            </span>
            <span className="block truncate text-xs text-muted-foreground">{sub}</span>
          </span>
          {projectState !== "idle" ? (
            <NishThreadStatusBadge
              state={projectState}
              style={sidebarStatusStyle}
              pulse={sidebarStatusPulse}
            />
          ) : null}
        </button>
        <button
          type="button"
          aria-label={t.projectSettings}
          onClick={() =>
            void navigate({
              to: "/settings/projects",
              search: { project: project.projectKey, machine: undefined },
            })
          }
          className={`-me-2 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground ${press}`}
        >
          <NishIcon name="more" className="size-[18px]" />
        </button>
      </div>
    );
  };

  const pinned = found.filter((project) => project.pinned);
  const recent = found.filter((project) => !project.pinned);
  return (
    <NishPage>
      <NishTitle
        title={t.projects}
        end={
          <button
            type="button"
            aria-label={t.addProject}
            onClick={() => openRepositoryPicker()}
            className={`-me-2 grid size-11 place-items-center rounded-full ${press}`}
          >
            <NishIcon name="plus" className="size-6" />
          </button>
        }
      />
      <div
        role="search"
        className="flex h-11 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/30"
      >
        <NishIcon name="search" className="size-[19px] shrink-0" />
        <input
          aria-label={t.searchProjects}
          dir={query ? "auto" : undefined}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.searchProjects}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query && (
          <button
            type="button"
            aria-label={isArabic ? "مسح البحث" : "Clear search"}
            onClick={() => setQuery("")}
            className="-me-3 grid size-11 place-items-center"
          >
            <NishIcon name="close" className="size-4" />
          </button>
        )}
      </div>
      {wanted && projects.length > 0 && found.length === 0 && (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          {isArabic ? "لا يوجد مشروع بهذا الاسم أو المسار." : "No project matches that name or path."}
        </p>
      )}
      {projects.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <NishIcon name="folder" className="size-12 text-[var(--nish-faint)]" />
          <p className="text-[17px] font-medium">{t.noProjects}</p>
          <button
            type="button"
            onClick={() => openRepositoryPicker()}
            className="h-11 rounded-full bg-foreground px-6 text-sm font-medium text-background active:scale-95"
          >
            {t.addProject}
          </button>
        </div>
      ) : null}
      {pinned.length > 0 ? <NishHead>{t.pinned}</NishHead> : null}
      {pinned.map(row)}
      {recent.length > 0 ? <NishHead>{t.recent}</NishHead> : null}
      {recent.map(row)}
    </NishPage>
  );
}

export function NishProjectPage({ projectKey }: { projectKey: string }) {
  const project = useNishProjects().find((entry) => entry.projectKey === projectKey);
  const threads = useNishThreads();
  const visitedMap = useUiStateStore((state) => state.threadLastVisitedAtById);
  const { sidebarStatusStyle, sidebarStatusPulse } = useNishPreferences();
  const openThread = useOpenThread();
  const newChat = useNewChat();
  const navigate = useNavigate();
  const { canPinProjectGroup, setProjectGroupPinned } = useProjectPin();
  if (!project) {
    return (
      <NishPage>
        <NishTitle back title={t.projects} />
        {/* an old link or a removed project: say so, and the way back */}
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <p className="text-[15px] text-muted-foreground">
            {isArabic ? "هذا المشروع غير موجود الآن." : "This project isn't here any more."}
          </p>
          <button
            type="button"
            onClick={() => void navigate({ to: "/nish/projects" })}
            className="h-10 rounded-full border border-foreground/20 px-5 text-sm font-medium outline-none active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30"
          >
            {isArabic ? "كل المشاريع" : "All projects"}
          </button>
        </div>
      </NishPage>
    );
  }
  const chats = threadsOf(project, threads).toSorted(
    (a, b) => Number(needsYou(b)) - Number(needsYou(a)),
  );
  const member = project.memberProjects[0];
  return (
    <NishPage
      footer={
        <button
          type="button"
          data-nish-project-new-chat=""
          onClick={() => newChat(project)}
          className="flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-medium text-background transition-[scale] active:scale-[0.98]"
        >
          <NishIcon name="newchat" className="size-5" />
          {t.newChat}
        </button>
      }
    >
      <NishTitle
        back
        title={project.displayName}
        end={
          <>
            {canPinProjectGroup(project) ? (
              <button
                type="button"
                aria-label={t.pinned}
                aria-pressed={project.pinned}
                onClick={() => setProjectGroupPinned(project, !project.pinned)}
                className={`grid size-11 place-items-center rounded-full ${press} ${project.pinned ? "text-foreground" : "text-muted-foreground"}`}
              >
                <NishIcon name="pin" className="size-5" />
              </button>
            ) : null}
            <button
              type="button"
              aria-label={t.projectSettings}
              onClick={() =>
                void navigate({
                  to: "/settings/projects",
                  search: { project: project.projectKey, machine: undefined },
                })
              }
              className={`-me-2 grid size-11 place-items-center rounded-full ${press}`}
            >
              <NishIcon name="more" className="size-5" />
            </button>
          </>
        }
      />
      <div className="-mt-1 mb-4 flex items-center gap-3">
        <ProjectAvatar project={project} />
        <div className="min-w-0 flex-1">
          {member ? (
            <p
              dir="ltr"
              className="truncate font-mono text-xs text-muted-foreground rtl:text-right"
            >
              {member.workspaceRoot}
            </p>
          ) : null}
          <p className="truncate text-xs text-muted-foreground/85">{t.chatCount(chats.length)}</p>
        </div>
      </div>
      {member ? (
        <NishProjectGlance environmentId={member.environmentId} cwd={member.workspaceRoot} />
      ) : null}
      {chats.some(needsYou) ? <NishHead>{t.needsYou}</NishHead> : null}
      {chats.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t.noChats}</p>
      ) : null}
      {chats.map((thread, index) => {
        const key = threadKey(thread);
        const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, visitedMap[key]);
        const state = resolveNishThreadState({ ...thread, lastVisitedAt });
        const rail = nishThreadStatusRailClass(state);
        const statusText = nishThreadStatusLabel(state) ?? threadStatus(thread);
        return (
          <div key={key}>
            {!needsYou(thread) && (index === 0 || needsYou(chats[index - 1]!)) && (
              <NishHead>{t.chats}</NishHead>
            )}
            <button
              type="button"
              onClick={() => openThread(thread)}
              className={cn(
                "relative -mx-2 flex min-h-[54px] w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2.5 py-1.5 text-start",
                press,
              )}
            >
              {rail ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-y-2.5 start-0.5 w-[2.5px] rounded-full opacity-85",
                    rail,
                  )}
                />
              ) : null}
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-[15px]",
                    state === "done" || state === "approval" || state === "question"
                      ? "font-medium text-foreground"
                      : null,
                  )}
                >
                  <bdi>{thread.title}</bdi>
                </span>
                <span className="block truncate text-xs text-muted-foreground">{statusText}</span>
              </span>
              {state !== "idle" ? (
                <NishThreadStatusBadge
                  state={state}
                  style={sidebarStatusStyle}
                  pulse={sidebarStatusPulse}
                />
              ) : null}
              <span className="shrink-0 text-xs text-[var(--nish-faint)] tabular-nums">
                {ago(thread)}
              </span>
            </button>
          </div>
        );
      })}
    </NishPage>
  );
}
