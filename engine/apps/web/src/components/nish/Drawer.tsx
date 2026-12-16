import { useNavigate } from "@tanstack/react-router";
import { startTransition, useState, type ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useThreadActionMenu } from "../../hooks/useThreadActionMenu";
import { cn } from "../../lib/utils";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { useSidebar } from "../ui/sidebar";
import {
  ago,
  isRunning,
  needsYou,
  threadKey,
  useCurrentProvider,
  useNewChat,
  useNishProjects,
  useNishThreads,
  useOpenThread,
} from "./data";
import { NishIcon, NishLogo, type NishIconName } from "./icons";
import { isArabic, nishDir } from "./text";
import { shellText as t } from "./textShell";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";

const press = "touch-manipulation outline-none transition-[background-color,scale] duration-150 active:scale-[0.98] active:bg-[var(--nish-raised)] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-foreground/30";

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
        props.small ? "h-11 ps-6 text-sm text-muted-foreground" : "h-11 text-[15px]",
        press,
      )}
    >
      <NishIcon name={props.icon} className={props.small ? "size-[18px]" : "size-[21px]"} />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.trailing}
    </button>
  );
}

const Dot = () => <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-[#8fb89a]" />;

/** Grid rows animate, so opening a section never jumps. */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="overflow-hidden">{children}</div>
    </div>
  );
}

function ThreadRow({ thread, onOpen }: { thread: EnvironmentThreadShell; onOpen: () => void }) {
  const { openMenu } = useThreadActionMenu({
    threadRef: scopeThreadRef(thread.environmentId, thread.id),
    projectCwd: null,
    canShareWithGuest: false,
  });
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={[thread.title, needsYou(thread) ? t.needsYou : isRunning(thread) ? t.working : null].filter(Boolean).join(" · ")}
      // A long press on the phone.
      onContextMenu={(event) => {
        event.preventDefault();
        openMenu({ x: event.clientX, y: event.clientY });
      }}
      className={cn("flex h-11 w-full items-center gap-3 rounded-xl px-3 text-start", press)}
    >
      <span className="min-w-0 flex-1 truncate text-sm">
        <bdi>{thread.title}</bdi>
      </span>
      {needsYou(thread) ? (
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-[#d9a45b]" />
      ) : isRunning(thread) ? (
        <Dot />
      ) : (
        <span className="shrink-0 text-xs text-[var(--nish-faint)]">{ago(thread)}</span>
      )}
    </button>
  );
}

/** The phone's side panel, as drawn in Figma (01 Sidebar, 02 More). */
export function NishDrawer() {
  const navigate = useNavigate();
  const { setOpenMobile, isMobile, toggleSidebar } = useSidebar();
  const threads = useNishThreads();
  const projects = useNishProjects();
  const openThread = useOpenThread();
  const newChat = useNewChat();
  const provider = useCurrentProvider();
  const [more, setMore] = useState(false);
  const [showRunning, setShowRunning] = useState(false);
  const [showPinned, setShowPinned] = useState(true);
  const [showRecent, setShowRecent] = useState(true);
  const [showPinnedChats, setShowPinnedChats] = useState(true);
  const [shown, setShown] = useState(8);

  const close = () => setOpenMobile(false);
  // Let the close update take priority, without queuing taps behind two animation frames.
  const after = (run: () => void) => startTransition(run);
  const go = (to: string, search?: object) => {
    close();
    after(() => void navigate({ to, ...(search ? { search } : {}) } as never));
  };
  const open = (thread: EnvironmentThreadShell) => {
    close();
    after(() => openThread(thread));
  };
  const running = threads.filter(isRunning);
  const pinnedChats = threads.filter((thread) => thread.pinnedAt != null);
  const recentChats = threads.filter((thread) => thread.pinnedAt == null);
  const pinnedProjects = projects.filter((project) => project.pinned);
  const otherProjects = projects.filter((project) => !project.pinned);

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

  const head = (icon: NishIconName, label: string, expanded: boolean, toggle: () => void) => (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={toggle}
      className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-foreground/30"
    >
      <NishIcon name={icon} className="size-[15px]" />
      <span>{label}</span>
      <NishIcon
        name="chev"
        className={cn(
          "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
          !expanded && "-rotate-90 rtl:rotate-90",
        )}
      />
    </button>
  );

  return (
    <div data-nish-drawer="" dir={nishDir} className="flex h-full min-h-0 flex-col bg-[var(--nish-drawer)] text-foreground">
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        <button
          type="button"
          onClick={() => {
            close();
            openCommandPalette();
          }}
          className="mx-1 mb-2 flex h-11 w-[calc(100%-0.5rem)] items-center gap-3 rounded-[14px] bg-[var(--nish-surface)] px-3 text-[15px] text-muted-foreground"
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
            running.length > 0 ? (
              <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
                {running.length}
                <Dot />
              </span>
            ) : null
          }
        />
        <Fold open={showRunning}>
          {running.length === 0 ? (
            <p className="px-6 py-2 text-[13px] text-muted-foreground">{t.nothingRunning}</p>
          ) : null}
          {showRunning && running.map((thread) => (
            <ThreadRow key={threadKey(thread)} thread={thread} onOpen={() => open(thread)} />
          ))}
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
              className={cn("size-4 text-muted-foreground transition-transform duration-200", more && "rotate-180")}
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
            {head("pin", t.pinned, showPinned, () => setShowPinned((value) => !value))}
            <Fold open={showPinned}>{pinnedProjects.map(projectRow)}</Fold>
          </>
        ) : null}
        {otherProjects.length > 0 ? (
          <>
            {head("auto", t.recent, showRecent, () => setShowRecent((value) => !value))}
            <Fold open={showRecent}>{otherProjects.map(projectRow)}</Fold>
          </>
        ) : null}

        <div className="mx-3 my-3 h-px bg-[var(--nish-line)]" />
        {pinnedChats.length > 0 && (
          <>
            {head("pin", isArabic ? "المحادثات المثبّتة" : "Pinned chats", showPinnedChats, () => setShowPinnedChats((open) => !open))}
            <Fold open={showPinnedChats}>
              {pinnedChats.map((thread) => (
                <ThreadRow key={threadKey(thread)} thread={thread} onOpen={() => open(thread)} />
              ))}
            </Fold>
          </>
        )}
        {(recentChats.length > 0 || threads.length === 0) && (
          <h2 className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{t.recentChats}</h2>
        )}
        {threads.length === 0 ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{t.noChats}</p>
        ) : null}
        {recentChats.slice(0, shown).map((thread) => (
          <ThreadRow key={threadKey(thread)} thread={thread} onOpen={() => open(thread)} />
        ))}
        {recentChats.length > shown ? (
          <button
            type="button"
            onClick={() => setShown((value) => value + 20)}
            className="h-10 px-3 text-sm text-muted-foreground"
          >
            {t.more}
          </button>
        ) : null}
      </div>
      <footer className="shrink-0 border-t border-[var(--nish-line)] px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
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
