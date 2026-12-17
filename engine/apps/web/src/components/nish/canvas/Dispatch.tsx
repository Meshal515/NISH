import { useRef, useState } from "react";
import { AuthOrchestrationOperateScope, type CanvasRestore } from "@t3tools/contracts";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { newMessageId } from "../../../lib/utils";
import { readEnvironmentScope } from "../../../state/session";
import { threadEnvironment } from "../../../state/threads";
import { useOrchestrationCommand } from "../../../state/use-orchestration-command";
import { needsYou, useNishThreads } from "../data";
import { device, tr, useCanvas } from "./client";
import type { useCanvasOrigin } from "./route";
import { Sheet } from "./Pages";

export function Dispatch({
  origin,
  workspace,
  draft,
  close,
}: {
  origin: NonNullable<ReturnType<typeof useCanvasOrigin>>;
  workspace: CanvasRestore;
  draft: string;
  close: () => void;
}) {
  const threads = useNishThreads();
  const get = useCanvas(origin.environmentId);
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const [selected, pick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [states, mark] = useState<Record<string, string>>({});
  const started = useRef(false);
  const submitted = busy || Object.keys(states).length > 0;
  const targets = workspace.agents.flatMap((a) => {
    const thread = threads.find((t) => t.id === a.threadId && t.environmentId === a.environmentId);
    return thread && a.environmentId === origin.environmentId && a.state !== "Archived"
      ? [{ a, thread }]
      : [];
  });
  const phone = useMediaQuery("max-sm");
  const policy = workspace.project.policy;
  const limit = phone ? policy.mobileConcurrency : policy.desktopConcurrency;
  const ready = targets.filter((t) => selected.includes(t.a.agentId) && !needsYou(t.thread));
  async function send() {
    if (
      started.current ||
      !draft ||
      !ready.length ||
      (limit !== "adaptive" && ready.length > limit)
    )
      return;
    started.current = true;
    setBusy(true);
    try {
      const fresh = await get({ type: "open", projectId: origin.board, deviceId: device() });
      for (const { a, thread } of ready) {
        let result = tr("لم يُرسل", "Not sent");
        if (
          fresh?.type === "open" &&
          fresh.workspace.version === workspace.version &&
          !["Archived", "Completed", "Paused"].includes(fresh.workspace.project.state) &&
          readEnvironmentScope(a.environmentId, AuthOrchestrationOperateScope)
        ) {
          try {
            const response = await start({
              environmentId: a.environmentId,
              input: {
                threadId: a.threadId,
                message: { messageId: newMessageId(), role: "user", text: draft, attachments: [] },
                runtimeMode: thread.runtimeMode,
                interactionMode: thread.interactionMode,
                dispatchMode: "queue",
              },
            });
            result =
              response._tag === "Success"
                ? tr("قُبل الطلب", "Accepted")
                : tr("تحقّق من المحادثة", "Check chat");
          } catch {
            result = tr("تحقّق من المحادثة", "Check chat");
          }
        }
        mark((s) => ({ ...s, [a.agentId]: result }));
      }
    } catch {
      mark(
        Object.fromEntries(
          ready.map(({ a }) => [
            a.agentId,
            tr("تعذّر التحقق من المشروع", "Could not verify project"),
          ]),
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={tr("إرسال المسودة إلى الفريق", "Send draft to team")}
      close={() => {
        if (!busy) close();
      }}
    >
      {draft ? (
        <p
          dir="auto"
          className="mb-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-2xl bg-muted p-3 text-sm wrap-anywhere"
        >
          {draft}
        </p>
      ) : (
        <p className="p-3 text-sm">
          {tr(
            "اكتب نصًا في المحادثة أولًا. الإرسال الجماعي يدعم النص وحده.",
            "Write a plain text draft in the chat first. Attachments and context chips are not supported.",
          )}
        </p>
      )}
      {targets.map(({ a, thread }) => (
        <label key={a.agentId} className="flex min-h-12 items-center gap-2 px-2 text-sm">
          <input
            type="checkbox"
            disabled={
              submitted ||
              needsYou(thread) ||
              (limit !== "adaptive" && ready.length >= limit && !selected.includes(a.agentId))
            }
            checked={selected.includes(a.agentId)}
            onChange={(e) =>
              pick(
                e.target.checked
                  ? [...selected, a.agentId]
                  : selected.filter((id) => id !== a.agentId),
              )
            }
          />
          <bdi className="truncate">{a.name}</bdi>
          <small className="ms-auto text-muted-foreground">
            {states[a.agentId] ??
              (needsYou(thread) ? tr("بانتظارك", "Needs you") : thread.modelSelection.model)}
          </small>
        </label>
      ))}
      {limit !== "adaptive" && targets.length > limit && (
        <p className="pt-2 text-xs">
          {tr("الحد الأقصى للمستلمين في الدفعة", "Maximum recipients per batch")} · {limit}
        </p>
      )}
      <p className="my-3 text-xs leading-relaxed text-muted-foreground">
        {tr(
          "سيُرسل النص إلى كل محادثة محددة، وقد يُحتسب استهلاك مستقل لكل وكيل. تبقى المسودة في المحادثة الأصلية.",
          "Each recipient gets a separate request and may incur usage. The original draft stays in your chat.",
        )}
      </p>
      {!submitted ? (
        <button
          className="min-h-11 w-full rounded-full bg-foreground text-sm text-background disabled:opacity-50"
          type="button"
          onClick={() => void send()}
          disabled={!draft || !ready.length}
        >
          {tr("إرسال إلى المحددين", "Send to selected")} ({ready.length})
        </button>
      ) : (
        <button className="min-h-11 w-full text-sm" type="button" disabled={busy} onClick={close}>
          {busy ? tr("جارٍ الإرسال…", "Sending…") : tr("إغلاق", "Close")}
        </button>
      )}
    </Sheet>
  );
}
