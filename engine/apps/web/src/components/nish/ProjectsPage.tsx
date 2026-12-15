import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useProjectPin } from "../../hooks/useProjectGroupUpdate";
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
import { NishProjectGlance } from "./ProjectGlance";
import { NishHead, NishPage, NishTitle, press } from "./Page";
import { shellText as t } from "./textShell";
import { isArabic } from "./text";

export function NishProjectsPage() {
  const projects = useNishProjects();
  const threads = useNishThreads();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const found = projects.filter((project) =>
    project.displayName.toLowerCase().includes(wanted) ||
    project.memberProjects.some((member) => member.workspaceRoot.toLowerCase().includes(wanted)),
  );

  const row = (project: (typeof projects)[number]) => {
    const chats = threadsOf(project, threads);
    const busy = chats.filter(isRunning).length;
    const waiting = chats.some(needsYou);
    const newest = chats[0];
    const sub = [waiting ? t.needsYou : busy > 0 ? t.agentsWorking(busy) : t.chatCount(chats.length), newest ? ago(newest) : ""]
      .filter(Boolean)
      .join(" · ");
    return (
      <div key={project.projectKey} className="flex items-center">
        <button
          type="button"
          onClick={() => void navigate({ to: "/nish/project", search: { key: project.projectKey } })}
          className={`flex min-h-[54px] min-w-0 flex-1 items-center gap-3.5 rounded-xl py-1.5 text-start ${press}`}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--nish-surface)]">
            <NishIcon name={project.pinned ? "pin" : "folder"} className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">
              <bdi>{project.displayName}</bdi>
            </span>
            <span className="block truncate text-xs text-muted-foreground">{sub}</span>
          </span>
          {waiting ? <span className="size-[7px] shrink-0 rounded-full bg-[#d9a45b]" /> : busy > 0 ? <span className="size-[7px] shrink-0 rounded-full bg-[#8fb89a]" /> : null}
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
            onClick={() => openCommandPalette({ open: "add-project" })}
            className={`-me-2 grid size-11 place-items-center rounded-full ${press}`}
          >
            <NishIcon name="plus" className="size-6" />
          </button>
        }
      />
      <div role="search" className="flex h-11 items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-foreground/30">
        <NishIcon name="search" className="size-[19px] shrink-0" />
        <input
          aria-label={t.searchProjects}
          dir={query ? "auto" : undefined}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.searchProjects}
          className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query && <button type="button" aria-label={isArabic ? "مسح البحث" : "Clear search"}
          onClick={() => setQuery("")} className="-me-3 grid size-11 place-items-center">
          <NishIcon name="close" className="size-4" />
        </button>}
      </div>
      {wanted && projects.length > 0 && found.length === 0 && (
        <p role="status" className="py-12 text-center text-sm text-muted-foreground">
          {isArabic ? "ما لقينا مشروعًا بهذا الاسم أو المسار." : "No project matches that name or path."}
        </p>
      )}
      {projects.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <NishIcon name="folder" className="size-12 text-[var(--nish-faint)]" />
          <p className="text-[17px] font-medium">{t.noProjects}</p>
          <button
            type="button"
            onClick={() => openCommandPalette({ open: "add-project" })}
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
  const chats = threadsOf(project, threads).toSorted((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  const member = project.memberProjects[0];
  return (
    <NishPage
      footer={
        <button
          type="button"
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
      {member ? (
        <p dir="ltr" className="-mt-2 mb-4 truncate font-mono text-xs text-muted-foreground rtl:text-right">
          {member.workspaceRoot}
        </p>
      ) : null}
      {member ? (
        <NishProjectGlance environmentId={member.environmentId} cwd={member.workspaceRoot} />
      ) : null}
      {chats.some(needsYou) ? <NishHead>{t.needsYou}</NishHead> : null}
      {chats.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t.noChats}</p>
      ) : null}
      {chats.map((thread, index) => (
        <div key={threadKey(thread)}>
        {!needsYou(thread) && (index === 0 || needsYou(chats[index - 1]!)) && <NishHead>{t.chats}</NishHead>}
        <button
          type="button"
          onClick={() => openThread(thread)}
          className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl py-1.5 text-start ${press}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">
              <bdi>{thread.title}</bdi>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {threadStatus(thread)}
            </span>
          </span>
          {isRunning(thread) ? <span className="size-[7px] rounded-full bg-[#8fb89a]" /> : null}
          <span className="shrink-0 text-xs text-[var(--nish-faint)]">{ago(thread)}</span>
        </button>
        </div>
      ))}
    </NishPage>
  );
}
