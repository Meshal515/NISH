import type {
  EnvironmentId,
  NishThreadExperienceRpcRequest,
  NishThreadExperienceView,
  ThreadId,
} from "@t3tools/contracts";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { buildExperiencePrompt } from "./threadExperienceAction";
import { Pick } from "./Pick";

function ExperienceInput({
  label,
  hint,
  value,
  disabled,
  save,
  isArabic,
}: {
  readonly label: string;
  readonly hint?: string | undefined;
  readonly value: string;
  readonly disabled: boolean;
  readonly save: (next: string) => void;
  readonly isArabic: boolean;
}) {
  const t = (ar: string, en: string) => (isArabic ? ar : en);
  const [draft, setDraft] = useState(value);
  const [priorValue, setPriorValue] = useState(value);
  if (priorValue !== value) {
    setPriorValue(value);
    if (draft === priorValue) setDraft(value);
  }
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save(draft);
      }}
    >
      <label className="grid gap-2">
        <span>{label}</span>
        <textarea
          value={draft}
          placeholder={hint}
          maxLength={1000}
          rows={2}
          onChange={(event) => setDraft(event.currentTarget.value)}
          className="w-full rounded-md border border-border bg-background p-2"
        />
      </label>
      <button
        type="submit"
        disabled={disabled || draft === value}
        className="justify-self-start rounded-md border border-border px-3 py-1 disabled:opacity-50"
      >
        {t("حفظ الإجابة", "Save response")}
      </button>
    </form>
  );
}

export interface ThreadExperienceProps {
  readonly threadId: ThreadId;
  readonly environmentId: EnvironmentId;
  readonly working: boolean;
  readonly onStagePrompt?: ((prompt: string) => boolean) | undefined;
}

export type ThreadExperienceTransport = (
  target: { readonly environmentId: EnvironmentId; readonly input: NishThreadExperienceRpcRequest },
  signal: AbortSignal,
) => Promise<NishThreadExperienceView | null>;

interface ThreadExperienceRouteProps extends ThreadExperienceProps {
  readonly isArabic: boolean;
  readonly dir: "rtl" | "ltr";
  readonly requestExperience: ThreadExperienceTransport;
}

interface ExperienceSession {
  readonly threadId: ThreadId;
  readonly environmentId: EnvironmentId;
  readonly controller: AbortController;
  reading: boolean;
  writing: boolean;
  refreshQueued: boolean;
  wasWorking: boolean;
  generation: number;
}

/** The same thread ID in two environments is two different experiences, including its local drafts. */
export function ThreadExperienceRoute(props: ThreadExperienceRouteProps) {
  return (
    <ThreadExperienceSession
      key={JSON.stringify([props.environmentId, props.threadId])}
      {...props}
    />
  );
}

function ThreadExperienceSession({
  threadId,
  environmentId,
  working,
  onStagePrompt,
  isArabic,
  dir,
  requestExperience,
}: ThreadExperienceRouteProps) {
  const t = (ar: string, en: string) => (isArabic ? ar : en);
  const [view, setView] = useState<NishThreadExperienceView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [action, setAction] = useState<{
    revision: number;
    id: string;
    included: readonly string[];
  } | null>(null);
  const [actionBlocked, setActionBlocked] = useState(false);
  const session = useRef<ExperienceSession | null>(null);

  const request = async (
    input: NishThreadExperienceRpcRequest,
    active: ExperienceSession | null = session.current,
    revalidateWhenPending = false,
  ) => {
    if (!active || active.threadId !== input.threadId || active.controller.signal.aborted) return;
    const signal = active.controller.signal;
    const reading = input.type === "read";
    if (active.writing) {
      if (reading) active.refreshQueued = true;
      return;
    }
    if (reading) {
      if (active.reading) {
        active.refreshQueued ||= revalidateWhenPending;
        return;
      }
      active.reading = true;
      active.refreshQueued = false;
    } else {
      active.writing = true;
      setBusy(true);
      setProblem(null);
    }
    const requestGeneration = ++active.generation;
    const isCurrent = () => !signal.aborted && requestGeneration === active.generation;
    const showFailure = () =>
      setProblem(
        t(
          "تعذّر الحفظ. نحدّث النسخة الحالية؛ راجعها ثم جرّب مرة ثانية.",
          "Could not save. Refreshing the current version; review it and try again.",
        ),
      );
    try {
      const result = await requestExperience(
        { environmentId: active.environmentId, input },
        signal,
      );
      if (!isCurrent()) return;
      if (result) setView(result);
      else if (!reading) showFailure();
    } catch {
      if (isCurrent() && !reading) showFailure();
    } finally {
      if (!signal.aborted) {
        if (reading) {
          active.reading = false;
        } else {
          active.writing = false;
          active.refreshQueued = true;
          setBusy(false);
        }
        // A write can supersede a pending read. Revalidate once both settle, not before.
        if (active.refreshQueued && !active.reading && !active.writing) {
          void request({ type: "read", threadId: active.threadId }, active);
        }
      }
    }
  };

  const refresh = useEffectEvent((active: ExperienceSession, revalidateWhenPending = false) => {
    void request({ type: "read", threadId: active.threadId }, active, revalidateWhenPending);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Own this thread's RPC abort signal and window focus subscription; release both when this route leaves.
  useEffect(() => {
    const active: ExperienceSession = {
      environmentId,
      threadId,
      controller: new AbortController(),
      reading: false,
      writing: false,
      refreshQueued: false,
      wasWorking: false,
      generation: 0,
    };
    session.current = active;
    const onFocus = () => refresh(active, true);
    window.addEventListener("focus", onFocus);
    refresh(active);
    return () => {
      active.controller.abort();
      window.removeEventListener("focus", onFocus);
      if (session.current === active) session.current = null;
    };
  }, [environmentId, threadId]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Poll the external RPC while the agent can change the surface and refresh once when it settles.
  useEffect(() => {
    const active = session.current;
    if (!active) return;
    const agentSettled = active.wasWorking && !working;
    active.wasWorking = working;
    // A response that began before the final model turn may not contain its last revision.
    refresh(active, agentSettled);
    if (!working) return;
    const timer = window.setInterval(() => refresh(active), 2500);
    return () => window.clearInterval(timer);
  }, [working]);

  const current = view?.current;
  if (!view || !current || (!current.definition && !view.history.length)) return null;
  const definition = current.definition;
  const chosen =
    action?.revision === current.revision
      ? definition?.commands?.find((entry) => entry.id === action.id)
      : undefined;
  const proposed =
    chosen && action && definition
      ? buildExperiencePrompt(definition, chosen.id, view.responses, action.included)
      : null;
  const parent = view.history[0];
  const restore = (targetRevision: number) =>
    request({ type: "restore", threadId, baseRevision: current.revision, targetRevision });
  const respond = (blockId: string, value: string | boolean | null) =>
    request({
      type: "respond",
      threadId,
      baseRevision: current.revision,
      blockId,
      previous: Object.hasOwn(view.responses, blockId) ? (view.responses[blockId] ?? null) : null,
      value,
    });

  return (
    <section
      aria-label={t("تجربة هذه المحادثة", "This chat’s experience")}
      className="mx-auto w-full max-w-[52rem] shrink-0 border-b border-border px-4 py-2 text-sm"
      dir={dir}
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t("هذه المحادثة فقط", "This chat only")}</p>
          <p dir="auto" className="break-words font-semibold">
            {definition?.title ?? t("المحادثة العادية", "Standard chat")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {parent ? (
            <button
              type="button"
              disabled={busy}
              className="min-h-9 underline underline-offset-4 disabled:opacity-50"
              onClick={() => void restore(parent.revision)}
            >
              {t("استعادة السابقة", "Restore previous")}
            </button>
          ) : null}
          {view.history.length > 1 ? (
            <Pick
              value=""
              disabled={busy}
              aria-label={t("استعادة نسخة محفوظة", "Restore a saved version")}
              className="max-w-[10rem] rounded-md border border-border bg-background px-2 py-1"
              onChange={(event) => void restore(Number(event.currentTarget.value))}
            >
              <option value="" disabled>
                {t("النسخ السابقة", "Version history")}
              </option>
              {view.history.map((record) => (
                <option key={record.revision} value={record.revision}>
                  {record.revision === 0
                    ? t("المحادثة العادية", "Standard chat")
                    : `#${record.revision} · ${record.label}`}
                </option>
              ))}
            </Pick>
          ) : null}
          {definition ? (
            <button
              type="button"
              aria-expanded={expanded}
              className="min-h-9"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? t("طي", "Collapse") : t("عرض", "Expand")}
            </button>
          ) : null}
        </div>
      </header>
      {problem ? (
        <p role="status" className="my-2 text-muted-foreground">
          {problem}
        </p>
      ) : null}
      {definition && expanded ? (
        <div className="max-h-[38dvh] overflow-y-auto overscroll-contain">
          <div className="grid min-w-0 gap-3 py-3">
            {definition.description ? (
              <p dir="auto" className="break-words text-muted-foreground">
                {definition.description}
              </p>
            ) : null}
            {onStagePrompt && (definition.commands?.length ?? 0) > 0 ? (
              <div className="grid gap-2 border-y border-border py-2">
                <p className="font-medium">{t("إجراءات هذه المحادثة", "Chat actions")}</p>
                <div className="flex flex-wrap gap-2">
                  {definition.commands?.map((entry) => (
                    <button
                      type="button"
                      key={entry.id}
                      className="min-h-9 rounded-md border border-border px-3"
                      onClick={() => {
                        setActionBlocked(false);
                        setAction({ revision: current.revision, id: entry.id, included: [] });
                      }}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
                {chosen && action && proposed ? (
                  <div className="grid gap-2 rounded-md border border-border p-3">
                    <p>
                      {t(
                        "معاينة الطلب. لن يُرسل شيء إلا إذا ضغطت إرسال في المحادثة.",
                        "Preview. Nothing is sent until you press Send in the chat.",
                      )}
                    </p>
                    {proposed.available.map((entry) => (
                      <label key={entry.id} className="flex min-h-9 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={action.included.includes(entry.id)}
                          onChange={(event) => {
                            setAction({
                              ...action,
                              included: event.currentTarget.checked
                                ? [...action.included, entry.id]
                                : action.included.filter((id) => id !== entry.id),
                            });
                          }}
                        />
                        <span>{entry.label}</span>
                      </label>
                    ))}
                    <p
                      dir="auto"
                      className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2"
                    >
                      {proposed.prompt}
                    </p>
                    {actionBlocked ? (
                      <p role="status">
                        {t(
                          "لا يمكن إدراج الطلب الآن. ارجع إلى محرر هذه المحادثة.",
                          "Could not insert right now. Return to this chat’s composer.",
                        )}
                      </p>
                    ) : null}
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="min-h-9 rounded-md border border-border px-3"
                        onClick={() => {
                          if (onStagePrompt(proposed.prompt)) setAction(null);
                          else setActionBlocked(true);
                        }}
                      >
                        {t("إدراج في المسودّة", "Insert into draft")}
                      </button>
                      <button type="button" className="min-h-9" onClick={() => setAction(null)}>
                        {t("إلغاء", "Cancel")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            {definition.blocks.map((block) => {
              const value = Object.hasOwn(view.responses, block.id)
                ? view.responses[block.id]
                : null;
              switch (block.kind) {
                case "heading":
                  return (
                    <h2 key={block.id} dir="auto" className="break-words font-semibold">
                      {block.label}
                    </h2>
                  );
                case "text":
                  return (
                    <div key={block.id} dir="auto" className="min-w-0 break-words">
                      <p className="font-medium">{block.label}</p>
                      <p className="whitespace-pre-wrap">{block.content}</p>
                    </div>
                  );
                case "input":
                  return (
                    <ExperienceInput
                      key={block.id}
                      isArabic={isArabic}
                      label={block.label}
                      hint={block.hint}
                      value={typeof value === "string" ? value : ""}
                      disabled={busy}
                      save={(next) => void respond(block.id, next || null)}
                    />
                  );
                case "toggle":
                  return (
                    <label key={block.id} className="flex min-h-9 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={value === true}
                        disabled={busy}
                        onChange={(event) => void respond(block.id, event.currentTarget.checked)}
                      />
                      <span dir="auto" className="min-w-0 break-words">
                        {block.label}
                      </span>
                    </label>
                  );
                case "choice":
                  return (
                    <label key={block.id} className="grid gap-2">
                      <span dir="auto">{block.label}</span>
                      <Pick
                        className="min-h-9 w-full rounded-md border border-border bg-background px-2"
                        disabled={busy}
                        value={typeof value === "string" ? value : ""}
                        onChange={(event) =>
                          void respond(block.id, event.currentTarget.value || null)
                        }
                      >
                        <option value="">{t("اختر", "Choose")}</option>
                        {block.choices.map((choice) => (
                          <option key={choice.id} value={choice.id}>
                            {choice.label}
                          </option>
                        ))}
                      </Pick>
                    </label>
                  );
              }
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
