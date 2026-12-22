/* oxlint-disable shadcn/no-unknown-classes -- Scoped styles live in canvas.css. */
import type { AgentRecord, CanvasRestore, TaskRecord } from "@t3tools/contracts";
import { Check, GripHorizontal, RotateCcw, Trash2, UserRound } from "lucide-react";
import { useState } from "react";

import { Sheet } from "./Pages";
import { tr } from "./client";

type State = TaskRecord["state"];
type Tone = "quiet" | "live" | "ask" | "bad" | "done";
const names: Partial<Record<State, readonly [string, Tone]>> = {
  Draft: [tr("مسودة", "Draft"), "quiet"],
  Created: [tr("جاهزة", "Ready"), "quiet"],
  Ready: [tr("جاهزة", "Ready"), "quiet"],
  Assigned: [tr("مُسندة", "Assigned"), "quiet"],
  Queued: [tr("في الدور", "Queued"), "quiet"],
  Running: [tr("قيد العمل", "In progress"), "live"],
  Waiting: [tr("متوقفة", "Blocked"), "bad"],
  "Waiting for Dependency": [tr("تنتظر مهمة أخرى", "Waits for a task"), "quiet"],
  Deferred: [tr("مؤجلة", "Deferred"), "quiet"],
  "Needs Review": [tr("تنتظر مراجعتك", "Needs review"), "ask"],
  "Needs Fix": [tr("تحتاج إصلاحًا", "Needs a fix"), "bad"],
  Failed: [tr("تعذّرت", "Failed"), "bad"],
  "Needs Intervention": [tr("تحتاج تدخّلك", "Needs you"), "ask"],
  Completed: [tr("اكتملت", "Done"), "done"],
  Cancelled: [tr("أُلغيت", "Cancelled"), "quiet"],
};
export const closed = (state: State) => state === "Completed" || state === "Cancelled";
/** Waits for the person, so it counts under "needs you". */
export const asks = (state: State) => names[state]?.[1] === "ask";

export function TaskState({ state }: { state: State }) {
  const [label, tone] = names[state] ?? [state, "quiet" as const];
  return (
    <span className="nc-state" data-tone={tone}>
      {tone === "done" ? <Check size={13} strokeWidth={2.4} aria-hidden /> : <i aria-hidden />}
      {label}
    </span>
  );
}

/** Tasks drawn on the board as "this one waits for that one" that are not finished yet. */
function waitsFor(record: CanvasRestore, task: TaskRecord) {
  const refs = new Map(
    record.nodes.filter((n) => n.type === "task").map((n) => [n.nodeId, n.refId]),
  );
  const ids = new Set(task.dependencies);
  for (const e of record.edges) {
    const needed = refs.get(e.target);
    if (e.type === "dependency" && refs.get(e.source) === task.taskId && needed) ids.add(needed);
  }
  return record.tasks.filter((t) => ids.has(t.taskId) && t.state !== "Completed");
}

const START = [
  "Draft",
  "Created",
  "Ready",
  "Assigned",
  "Deferred",
  "Failed",
  "Needs Fix",
  "Waiting",
];

/** The one thing worth doing with a task right now. */
function nextStep(record: CanvasRestore, task: TaskRecord) {
  if (task.state === "Needs Review") return "review" as const;
  if (closed(task.state) || !START.includes(task.state)) return null;
  if (!task.assigneeId) return "assign" as const;
  return waitsFor(record, task).length ? null : ("start" as const);
}

export function TaskBody({
  record,
  task,
  text,
  locked,
  open,
  start,
  approve,
}: {
  record: CanvasRestore;
  task: TaskRecord | undefined;
  text: string;
  locked: boolean;
  open: () => void;
  start: () => void;
  approve: () => void;
}) {
  // Drawn a moment ago and still on its way to the engine.
  if (!task)
    return (
      <>
        <header className="nc-head">
          <span className="nc-state">{tr("مسودة", "Draft")}</span>
        </header>
        <p dir="auto" className="nc-text">
          {text || tr("مهمة جديدة", "New task")}
        </p>
      </>
    );
  const owner = record.agents.find((a) => a.agentId === task.assigneeId);
  const waiting = waitsFor(record, task);
  const step = nextStep(record, task);
  const about = waiting.length
    ? tr("تنتظر: ", "Waits for: ") + waiting.map((t) => t.title).join(tr("، ", ", "))
    : task.reason;
  return (
    <>
      <header className="nc-head">
        <TaskState state={task.state} />
        <GripHorizontal size={16} aria-hidden />
      </header>
      <button type="button" className="nc-open" onClick={open}>
        <span dir="auto" className="nc-text">
          {text || tr("ما المطلوب؟", "What needs doing?")}
        </span>
        {about ? (
          <span dir="auto" className="nc-about">
            {about}
          </span>
        ) : null}
      </button>
      <footer className="nc-foot">
        <span className="nc-owner">
          {owner ? <bdi>{owner.name}</bdi> : tr("بلا مسؤول", "No owner")}
        </span>
        {step && !locked ? (
          <button
            type="button"
            className="nc-do"
            onClick={step === "start" ? start : step === "review" ? approve : open}
          >
            {step === "start"
              ? tr("ابدأ", "Start")
              : step === "review"
                ? tr("اعتماد", "Approve")
                : tr("إسناد", "Assign")}
          </button>
        ) : null}
      </footer>
    </>
  );
}

const row =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start text-[15px] hover:bg-muted disabled:opacity-40";
const main =
  "min-h-12 w-full rounded-full bg-foreground px-5 text-[15px] font-medium text-background disabled:opacity-40";

export function TaskSheet({
  record,
  task,
  text,
  locked,
  close,
  write,
  assign,
  start,
  approve,
  sendBack,
  reset,
  remove,
}: {
  record: CanvasRestore;
  task: TaskRecord;
  text: string;
  locked: boolean;
  close: () => void;
  write: (text: string) => void;
  assign: (agent: AgentRecord | null) => void;
  start: () => void;
  approve: () => void;
  sendBack: (note: string) => void;
  reset: () => void;
  remove: () => void;
}) {
  const [note, setNote] = useState("");
  const draft = task.state === "Draft" && !task.lease && !task.pendingRecovery;
  const waiting = waitsFor(record, task);
  const step = nextStep(record, task);
  const members = record.agents.filter((a) => a.state !== "Archived");
  return (
    <Sheet title={tr("المهمة", "Task")} close={close}>
      <div className="space-y-4 px-2">
        <TaskState state={task.state} />
        {draft && !locked ? (
          <textarea
            dir="auto"
            rows={4}
            aria-label={tr("ما المطلوب؟", "What needs doing?")}
            placeholder={tr("ما المطلوب؟", "What needs doing?")}
            defaultValue={text}
            onBlur={(e) => write(e.currentTarget.value)}
            className="w-full resize-y rounded-2xl bg-muted p-3 text-base leading-relaxed outline-none focus:ring-1 focus:ring-ring"
          />
        ) : (
          <p
            dir="auto"
            className="max-h-52 overflow-auto whitespace-pre-wrap text-[15px] leading-relaxed wrap-anywhere select-text"
          >
            {text}
          </p>
        )}
        {task.reason ? (
          <p
            dir="auto"
            className="rounded-2xl bg-muted p-3 text-sm leading-relaxed wrap-anywhere select-text"
          >
            {task.reason}
          </p>
        ) : null}
        {waiting.length > 0 && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {tr("تبدأ بعد اكتمال: ", "Starts after: ")}
            <bdi>{waiting.map((t) => t.title).join(tr("، ", ", "))}</bdi>
          </p>
        )}
      </div>

      <h3 className="mt-5 mb-1 px-2 text-xs text-muted-foreground">{tr("المسؤول", "Owner")}</h3>
      {members.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">
          {tr("أضف وكيلًا إلى اللوحة لتسند إليه المهمة.", "Add an agent to the board first.")}
        </p>
      ) : (
        members
          .filter((a) => (draft && !locked) || a.agentId === task.assigneeId)
          .map((a) => {
            const mine = a.agentId === task.assigneeId;
            return (
              <button
                key={a.agentId}
                type="button"
                className={row}
                aria-pressed={mine}
                disabled={!draft || locked}
                onClick={() => assign(mine ? null : a)}
              >
                <UserRound size={18} />
                <bdi className="min-w-0 flex-1 truncate">{a.name}</bdi>
                {mine && <Check size={18} />}
              </button>
            );
          })
      )}

      {!locked && (
        <div className="mt-5 space-y-2 px-2">
          {step === "start" && (
            <button type="button" className={main} onClick={start}>
              {task.state === "Draft"
                ? tr("ابدأ العمل", "Start work")
                : tr("أكمل العمل", "Continue")}
            </button>
          )}
          {(step === "review" || task.state === "Completed") && (
            <>
              {step === "review" && (
                <button type="button" className={main} onClick={approve}>
                  {tr("اعتماد النتيجة", "Approve the result")}
                </button>
              )}
              <textarea
                dir="auto"
                rows={2}
                value={note}
                maxLength={600}
                aria-label={tr("ما الذي يحتاج إلى إصلاح؟", "What must be fixed?")}
                placeholder={tr("ما الذي يحتاج إلى إصلاح؟", "What must be fixed?")}
                onChange={(e) => setNote(e.target.value)}
                className="w-full resize-y rounded-2xl bg-muted p-3 text-base outline-none focus:ring-1 focus:ring-ring"
              />
              <button
                type="button"
                className="min-h-12 w-full rounded-full border border-border px-5 text-[15px] disabled:opacity-40"
                disabled={!note.trim()}
                onClick={() => sendBack(note.trim())}
              >
                {tr("أعدها للإصلاح", "Send back")}
              </button>
            </>
          )}
          <div className="flex pt-1">
            {!draft && (
              <button type="button" className={row} onClick={reset}>
                <RotateCcw size={18} />
                {tr("أعدها مسودة", "Back to draft")}
              </button>
            )}
            {(draft || closed(task.state)) && (
              <button type="button" className={row + " text-destructive"} onClick={remove}>
                <Trash2 size={18} />
                {tr("حذف البطاقة", "Delete card")}
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
