import { hasAnyThreadSubagents } from "@t3tools/client-runtime/state/thread-subagents";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type OrchestrationV2PendingBackgroundTask,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { ScrollTextIcon, SquareIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import {
  useDescendantSubagentShells,
  useQuietThreadProjection,
  useThreadShells,
} from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useUiStateStore } from "../../uiStateStore";
import { CommandOutputPanel, useCommandOutputStreaming } from "../chat/CommandOutputPanel";
import { ShellCommandBlock } from "../chat/ShellCommandBlock";
import { ThreadSubagentsPanel } from "../chat/ThreadSubagentsPanel";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { NishAgentBrowserButton } from "./AgentBrowserButton";
import { isRunning, threadKey } from "./data";
import { nishChatTitle, nishDir, nishText } from "./text";
import {
  NishThreadStatusGlyph,
  nishThreadStatusLabel,
  resolveNishThreadState,
} from "./ThreadStatusBadge";

const heading = "px-3 pb-1 pt-4 text-xs font-medium text-muted-foreground";
const row = "flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl px-3 text-start text-sm";
const action =
  "inline-flex h-9 shrink-0 touch-manipulation items-center gap-1.5 rounded-full border px-3 text-xs text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30 disabled:opacity-45";

interface CommandEntry {
  readonly task: OrchestrationV2PendingBackgroundTask;
  readonly ownerId: ThreadId;
  readonly ownerTitle: string;
  readonly ownerRunning: boolean;
}

function CommandRow(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: CommandEntry;
}) {
  const { task, ownerId, ownerTitle, ownerRunning } = props.entry;
  const [logOpen, setLogOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const interruptTurn = useAtomCommand(threadEnvironment.interruptTurn);
  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const streams = useCommandOutputStreaming(props.environmentId);
  const title = task.description?.trim() || task.command?.trim() || nishText.command;
  const waiting = backgroundWorkHoldsCompletion([task]);
  const outputThreadId = task.sourceThreadId ?? ownerId;
  // Interrupting a live run stops the run first, not this work; the agent's own Stop owns that.
  const stopDisabled = stopping || ownerRunning || !canOperate;
  return (
    <li className={cn(row, "py-2")} data-nish-team-command="">
      <span aria-hidden data-nish-team-dot="working" className="size-2 shrink-0 rounded-full" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium" dir="auto">
          {title}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {ownerTitle} · {waiting ? nishText.waitingOn : nishText.running}
          {ownerRunning ? ` · ${nishText.stopsWithAgent}` : ""}
        </span>
      </span>
      {task.itemId && streams ? (
        <button
          type="button"
          data-nish-team-action=""
          className={action}
          onClick={() => setLogOpen(true)}
        >
          <ScrollTextIcon aria-hidden className="size-3.5" />
          <span>{nishText.commandLog}</span>
        </button>
      ) : null}
      <button
        type="button"
        data-nish-team-action=""
        className={action}
        disabled={stopDisabled}
        aria-label={`${nishText.stop}: ${title}`}
        onClick={async () => {
          setStopping(true);
          await interruptTurn({
            environmentId: props.environmentId,
            input: { threadId: ownerId },
          });
          setStopping(false);
        }}
      >
        {stopping ? (
          <Spinner size="xs" />
        ) : (
          <SquareIcon aria-hidden className="size-3 fill-current" />
        )}
        <span>{nishText.stop}</span>
      </button>
      {task.itemId && streams ? (
        <Dialog open={logOpen} onOpenChange={setLogOpen}>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <div className="space-y-3" dir="ltr">
                {task.command ? (
                  <div className="rounded-xl border border-border p-3 font-mono text-xs whitespace-pre-wrap break-words">
                    <ShellCommandBlock command={task.command} />
                  </div>
                ) : null}
                <div className="font-mono text-xs whitespace-pre-wrap break-words">
                  <CommandOutputPanel
                    environmentId={props.environmentId}
                    threadId={outputThreadId}
                    itemId={task.itemId}
                  />
                </div>
              </div>
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : null}
    </li>
  );
}

/**
 * The team behind one chat: its own agent, the agents it sent (at any depth, through the
 * subagents tree), the commands left running under whoever started them, and the side chats.
 */
export function NishTeamPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { environmentId, threadId } = threadRef;
  const threads = useThreadShells();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const descendants = useDescendantSubagentShells(threadRef);
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const main = threads.find((t) => t.environmentId === environmentId && t.id === threadId) ?? null;

  const stateOf = (thread: (typeof threads)[number]) =>
    resolveNishThreadState({
      ...thread,
      lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, visited[threadKey(thread)]),
    });

  const hasAgents =
    (main?.runningSubagentCount ?? 0) > 0 ||
    (main?.pendingBackgroundTasks.some((task) => task.kind === "subagent") ?? false) ||
    hasAnyThreadSubagents({ currentThreadId: threadId, projection, shells: descendants });

  const owners = [
    ...(main
      ? [
          {
            id: main.id,
            title: nishText.mainAgent,
            tasks: main.pendingBackgroundTasks,
            running: isRunning(main),
          },
        ]
      : []),
    ...descendants.map((shell) => ({
      id: shell.id,
      title: nishChatTitle(shell.title),
      tasks: shell.pendingBackgroundTasks,
      running: shell.activeRunId !== null,
    })),
  ];
  const commands: CommandEntry[] = owners.flatMap(({ id, title, tasks, running }) =>
    (tasks ?? [])
      .filter((task) => task.kind !== "subagent")
      .map((task) => ({
        task,
        ownerId: id,
        ownerTitle: title,
        ownerRunning: running,
      })),
  );

  const sideChats = threads
    .filter(
      (t) =>
        t.environmentId === environmentId &&
        t.archivedAt == null &&
        t.lineage.parentThreadId === threadId &&
        t.lineage.sideChat === true &&
        t.latestUserMessageAt != null,
    )
    .map((thread) => ({ thread, state: stateOf(thread) }));

  const mainState = main ? stateOf(main) : "idle";
  const mainLabel = nishThreadStatusLabel(mainState);

  return (
    <div
      data-nish-team=""
      dir={nishDir}
      className="flex h-full min-h-0 flex-col"
      aria-label={nishText.team}
    >
      <div className={cn(row, "mt-1.5 shrink-0")} data-nish-team-main="">
        {mainState === "idle" ? (
          <span aria-hidden data-nish-team-dot="settled" className="size-2 shrink-0 rounded-full" />
        ) : (
          <NishThreadStatusGlyph state={mainState} className="size-4" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {main ? nishChatTitle(main.title) : nishText.thisChat}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {nishText.mainAgent}
            {mainLabel ? ` · ${mainLabel}` : ""}
          </span>
        </span>
        <NishAgentBrowserButton environmentId={environmentId} threadId={threadId} current />
      </div>

      {hasAgents ? (
        <div className="min-h-0 flex-1 border-t border-border/60" data-nish-team-agents="">
          <ThreadSubagentsPanel threadRef={threadRef} />
        </div>
      ) : null}

      {commands.length > 0 || sideChats.length > 0 ? (
        <div
          className={cn(
            "overflow-y-auto pb-3",
            hasAgents ? "max-h-[45%] shrink-0 border-t border-border/60" : "min-h-0 flex-1",
          )}
        >
          {commands.length > 0 ? (
            <section aria-label={nishText.backgroundWork}>
              <h3 className={heading}>{nishText.backgroundWork}</h3>
              <ul className="m-0 flex list-none flex-col p-0 px-1.5">
                {commands.map((entry) => (
                  <CommandRow
                    key={`${entry.ownerId}:${entry.task.taskId}`}
                    environmentId={environmentId}
                    entry={entry}
                  />
                ))}
              </ul>
            </section>
          ) : null}
          {sideChats.length > 0 ? (
            <section aria-label={nishText.sideChats}>
              <h3 className={heading}>{nishText.sideChats}</h3>
              <ul className="m-0 flex list-none flex-col p-0 px-1.5">
                {sideChats.map(({ thread, state }) => (
                  <li key={threadKey(thread)}>
                    <button
                      type="button"
                      data-nish-team-row=""
                      className={cn(
                        row,
                        "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground/30",
                      )}
                      onClick={() => useRightPanelStore.getState().openThread(threadRef, thread.id)}
                    >
                      {state === "idle" ? (
                        <span
                          aria-hidden
                          data-nish-team-dot="settled"
                          className="size-2 shrink-0 rounded-full"
                        />
                      ) : (
                        <NishThreadStatusGlyph state={state} className="size-4" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{nishChatTitle(thread.title)}</span>
                        {nishThreadStatusLabel(state) ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {nishThreadStatusLabel(state)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {!hasAgents && commands.length === 0 && sideChats.length === 0 ? (
        <p className="px-4 pt-6 text-sm text-pretty text-muted-foreground">{nishText.teamEmpty}</p>
      ) : null}
    </div>
  );
}
