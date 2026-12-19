import type { ScopedThreadRef } from "@t3tools/contracts";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { useThreadShells } from "../../state/entities";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { threadKey } from "./data";
import { NishIcon } from "./icons";
import { useCanvasChildChat } from "./canvas/route";
import { isArabic, nishChatTitle, nishDir } from "./text";
import {
  NishThreadStatusGlyph,
  nishThreadStatusLabel,
  resolveNishThreadState,
  type NishThreadVisualState,
} from "./ThreadStatusBadge";

const ORDER: Partial<Record<NishThreadVisualState, number>> = {
  approval: 0,
  question: 0,
  working: 1,
  failed: 2,
  limited: 2,
  done: 3,
};

/**
 * Whatever this chat set in motion, in sight above the field: agents it sent and its side chats, with what
 * each is doing. A tap opens one over the chat, ready to be written to.
 */
export function NishFamilyStrip(props: { readonly threadRef: ScopedThreadRef | null }) {
  const threads = useThreadShells();
  const openChild = useCanvasChildChat();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const ref = props.threadRef;
  if (!ref) return null;
  const family = threads
    .filter(
      (thread) =>
        thread.environmentId === ref.environmentId &&
        thread.archivedAt == null &&
        thread.id !== ref.threadId &&
        thread.lineage.parentThreadId === ref.threadId &&
        // A fork is a chat of its own, with its own row in the sidebar.
        (thread.lineage.relationshipToParent === "subagent" ||
          // A side chat nobody wrote in holds nothing to go back to: the panel opens a new one anyway.
          (thread.lineage.sideChat === true && thread.latestUserMessageAt != null)),
    )
    .map((thread) => ({
      thread,
      state: resolveNishThreadState({
        ...thread,
        lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, visited[threadKey(thread)]),
      }),
    }))
    .toSorted((a, b) => (ORDER[a.state] ?? 4) - (ORDER[b.state] ?? 4));
  if (family.length === 0) return null;
  return (
    <div
      data-nish-family=""
      dir={nishDir}
      role="group"
      aria-label={isArabic ? "الوكلاء والمحادثات الجانبية" : "Agents and side chats"}
      className="pointer-events-auto mb-2 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {family.map(({ thread, state }) => {
        const agent = thread.lineage.relationshipToParent === "subagent";
        const label = nishThreadStatusLabel(state);
        return (
          <button
            key={threadKey(thread)}
            type="button"
            data-nish-family-item={state}
            onClick={() => {
              const ordinaryOpen = () => useRightPanelStore.getState().openThread(ref, thread.id);
              if (agent)
                void openChild(
                  { threadId: thread.id, environmentId: thread.environmentId },
                  ordinaryOpen,
                );
              else ordinaryOpen();
            }}
            className={cn(
              "flex h-9 max-w-[15rem] shrink-0 touch-manipulation items-center gap-2 rounded-full border bg-background px-3 text-[13px] outline-none transition-colors active:bg-[var(--nish-surface)] focus-visible:ring-2 focus-visible:ring-foreground/30",
              state === "idle"
                ? "border-border text-muted-foreground"
                : "border-[var(--nish-edge)] text-foreground",
            )}
          >
            {state === "idle" ? (
              <NishIcon name={agent ? "flow" : "newchat"} className="size-4 shrink-0" />
            ) : (
              <NishThreadStatusGlyph state={state} className="size-4" />
            )}
            <span className="min-w-0 truncate">
              <bdi>{nishChatTitle(thread.title)}</bdi>
            </span>
            {label ? <span className="sr-only">{label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
