import {
  CheckCircle2Icon,
  CheckIcon,
  Code2Icon,
  RotateCcwIcon,
  SendHorizontalIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  XCircleIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { useComposerHandleContext } from "../../composerHandleContext";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { isArabic, nishDir } from "./text";

export interface NishQuizQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly options: ReadonlyArray<string>;
  readonly correctIndex: number;
  readonly explanation?: string;
}

export interface NishChoiceOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly badge?: string;
}

export interface NishFormField {
  readonly id: string;
  readonly label: string;
  readonly kind: "slider" | "toggle" | "select" | "text";
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly options?: ReadonlyArray<string>;
  readonly defaultValue?: number | boolean | string;
}

export interface NishCompareColumn {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly recommended?: boolean;
  readonly metrics: ReadonlyArray<{ readonly label: string; readonly value: string }>;
}

export type NishInteractiveSpec =
  | {
      readonly kind: "quiz";
      readonly title: string;
      readonly subtitle?: string;
      readonly questions: ReadonlyArray<NishQuizQuestion>;
    }
  | {
      readonly kind: "choice";
      readonly title: string;
      readonly subtitle?: string;
      readonly multiple?: boolean;
      readonly options: ReadonlyArray<NishChoiceOption>;
    }
  | {
      readonly kind: "form";
      readonly title: string;
      readonly subtitle?: string;
      readonly submitLabel?: string;
      readonly fields: ReadonlyArray<NishFormField>;
    }
  | {
      readonly kind: "compare";
      readonly title: string;
      readonly subtitle?: string;
      readonly items: ReadonlyArray<NishCompareColumn>;
    };

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Pure, safe JSON parser for declarative NISH interactive conversation blocks (zero eval). */
export function parseNishInteractiveSpec(raw: string): NishInteractiveSpec | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const kind = record.kind ?? record.type;
  const title = asString(record.title);
  if (!title) return null;
  const subtitle = asString(record.subtitle) ?? undefined;

  if (kind === "quiz" && Array.isArray(record.questions)) {
    const questions: NishQuizQuestion[] = [];
    for (let i = 0; i < record.questions.length; i++) {
      const q = record.questions[i];
      if (typeof q !== "object" || q === null) continue;
      const qr = q as Record<string, unknown>;
      const prompt = asString(qr.prompt ?? qr.question);
      const options = Array.isArray(qr.options)
        ? qr.options.map((o) => asString(o)).filter((o): o is string => o !== null)
        : [];
      const correctIndex = asFiniteNumber(qr.correctIndex ?? qr.answerIndex);
      if (!prompt || options.length < 2 || correctIndex === undefined) continue;
      if (correctIndex < 0 || correctIndex >= options.length) continue;
      const explanation = asString(qr.explanation);
      questions.push({
        id: asString(qr.id) ?? `q-${i}`,
        prompt,
        options,
        correctIndex,
        ...(explanation ? { explanation } : {}),
      });
    }
    if (questions.length === 0) return null;
    return {
      kind: "quiz",
      title,
      ...(subtitle ? { subtitle } : {}),
      questions,
    };
  }

  if ((kind === "choice" || kind === "decision") && Array.isArray(record.options)) {
    const options: NishChoiceOption[] = [];
    for (let i = 0; i < record.options.length; i++) {
      const o = record.options[i];
      if (typeof o === "string" && o.trim()) {
        options.push({ id: `opt-${i}`, label: o.trim() });
        continue;
      }
      if (typeof o !== "object" || o === null) continue;
      const or = o as Record<string, unknown>;
      const label = asString(or.label ?? or.title);
      if (!label) continue;
      const description = asString(or.description);
      const badge = asString(or.badge);
      options.push({
        id: asString(or.id) ?? `opt-${i}`,
        label,
        ...(description ? { description } : {}),
        ...(badge ? { badge } : {}),
      });
    }
    if (options.length === 0) return null;
    return {
      kind: "choice",
      title,
      ...(subtitle ? { subtitle } : {}),
      multiple: record.multiple === true,
      options,
    };
  }

  if ((kind === "form" || kind === "sliders") && Array.isArray(record.fields)) {
    const fields: NishFormField[] = [];
    for (let i = 0; i < record.fields.length; i++) {
      const f = record.fields[i];
      if (typeof f !== "object" || f === null) continue;
      const fr = f as Record<string, unknown>;
      const label = asString(fr.label);
      const fieldKind = fr.kind ?? fr.type;
      if (!label) continue;
      if (
        fieldKind !== "slider" &&
        fieldKind !== "toggle" &&
        fieldKind !== "select" &&
        fieldKind !== "text"
      ) {
        continue;
      }
      const options = Array.isArray(fr.options)
        ? fr.options.map((o) => asString(o)).filter((o): o is string => o !== null)
        : undefined;
      const min = asFiniteNumber(fr.min);
      const max = asFiniteNumber(fr.max);
      const step = asFiniteNumber(fr.step);
      const unit = asString(fr.unit);
      const defaultValue =
        typeof fr.defaultValue === "number" ||
        typeof fr.defaultValue === "boolean" ||
        typeof fr.defaultValue === "string"
          ? fr.defaultValue
          : undefined;
      fields.push({
        id: asString(fr.id) ?? `field-${i}`,
        label,
        kind: fieldKind,
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        ...(step !== undefined ? { step } : {}),
        ...(unit ? { unit } : {}),
        ...(options !== undefined ? { options } : {}),
        ...(defaultValue !== undefined ? { defaultValue } : {}),
      });
    }
    if (fields.length === 0) return null;
    const submitLabel = asString(record.submitLabel);
    return {
      kind: "form",
      title,
      ...(subtitle ? { subtitle } : {}),
      ...(submitLabel ? { submitLabel } : {}),
      fields,
    };
  }

  if (kind === "compare" && Array.isArray(record.items)) {
    const items: NishCompareColumn[] = [];
    for (let i = 0; i < record.items.length; i++) {
      const item = record.items[i];
      if (typeof item !== "object" || item === null) continue;
      const ir = item as Record<string, unknown>;
      const itemTitle = asString(ir.title ?? ir.name);
      if (!itemTitle) continue;
      const metrics: Array<{ readonly label: string; readonly value: string }> = [];
      if (Array.isArray(ir.metrics)) {
        for (const m of ir.metrics) {
          if (typeof m !== "object" || m === null) continue;
          const mr = m as Record<string, unknown>;
          const label = asString(mr.label);
          const value = asString(mr.value);
          if (label && value) metrics.push({ label, value });
        }
      }
      const itemSubtitle = asString(ir.subtitle);
      items.push({
        id: asString(ir.id) ?? `col-${i}`,
        title: itemTitle,
        ...(itemSubtitle ? { subtitle: itemSubtitle } : {}),
        recommended: ir.recommended === true,
        metrics,
      });
    }
    if (items.length === 0) return null;
    return {
      kind: "compare",
      title,
      ...(subtitle ? { subtitle } : {}),
      items,
    };
  }

  return null;
}

export function NishInteractiveBlock({
  code,
  isStreaming = false,
  onSubmitToAgent,
  fallback,
}: {
  readonly code: string;
  readonly isStreaming?: boolean;
  readonly onSubmitToAgent?: (summary: string) => void;
  readonly fallback?: React.ReactNode;
}) {
  const composerRef = useComposerHandleContext();
  const [showSource, setShowSource] = useState(false);
  const [draftStatus, setDraftStatus] = useState<"added" | "unavailable" | null>(null);
  const spec = useMemo(() => (isStreaming ? null : parseNishInteractiveSpec(code)), [code, isStreaming]);

  const dispatchResult = (summary: string) => {
    if (onSubmitToAgent) {
      onSubmitToAgent(summary);
      return;
    }
    const added = composerRef?.current?.insertTextAtEnd(summary, { ensureLeadingBoundary: true });
    setDraftStatus(added ? "added" : "unavailable");
  };

  if (isStreaming) {
    return (
      <div
        dir={nishDir}
        data-nish-interactive="streaming"
        className="my-3 flex items-center gap-2.5 rounded-2xl bg-[var(--nish-surface)] px-4 py-3 text-xs text-muted-foreground"
      >
        <SparklesIcon className="size-4 shrink-0 text-sky-400 motion-safe:animate-pulse" />
        <span>{isArabic ? "جارٍ تجهيز بطاقة تفاعلية…" : "Preparing interactive card…"}</span>
      </div>
    );
  }

  if (!spec) {
    return <>{fallback ?? null}</>;
  }

  return (
    <section
      dir={nishDir}
      data-nish-interactive={spec.kind}
      className="my-3.5 overflow-hidden rounded-2xl bg-[var(--nish-surface)] p-4 text-start"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontalIcon className="size-4 shrink-0 text-sky-400" aria-hidden />
            <h4 className="truncate text-[15px] font-semibold text-foreground">{spec.title}</h4>
          </div>
          {spec.subtitle ? (
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{spec.subtitle}</p>
          ) : null}
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={
            showSource
              ? isArabic
                ? "عرض البطاقة التفاعلية"
                : "Show interactive view"
              : isArabic
                ? "عرض المصدر"
                : "Show source"
          }
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={() => setShowSource((prev) => !prev)}
        >
          <Code2Icon className="size-3.5" />
        </Button>
      </div>

      {showSource ? (
        <pre
          dir="ltr"
          className="max-h-64 overflow-auto rounded-xl bg-background/70 p-3 font-mono text-xs text-foreground/85"
        >
          {code}
        </pre>
      ) : null}
      {/* The source view does not unmount the interaction or drop edited values. */}
      <div hidden={showSource}>
        {spec.kind === "quiz" ? (
          <QuizView spec={spec} onSubmit={dispatchResult} />
        ) : spec.kind === "choice" ? (
          <ChoiceView spec={spec} onSubmit={dispatchResult} />
        ) : spec.kind === "form" ? (
          <FormView spec={spec} onSubmit={dispatchResult} />
        ) : (
          <CompareView spec={spec} onSubmit={dispatchResult} />
        )}
      </div>

      {draftStatus === "unavailable" ? (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          {isArabic
            ? "ما أُضيفت اختياراتك؛ افتح مربع الرسالة وحاول مرة ثانية."
            : "Your selections weren’t added. Open the composer and try again."}
        </p>
      ) : null}
      {draftStatus === "added" ? (
        <div
          data-nish-interactive-sent=""
          className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-emerald-400"
        >
          <CheckIcon className="size-3.5 shrink-0" />
          <span>
            {isArabic
              ? "تمت إضافة اختياراتك إلى مربع الرسالة للمتابعة مع الوكيل"
              : "Added your selections to the composer for the agent"}
          </span>
        </div>
      ) : null}
    </section>
  );
}

function QuizView({
  spec,
  onSubmit,
}: {
  readonly spec: Extract<NishInteractiveSpec, { kind: "quiz" }>;
  readonly onSubmit: (summary: string) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const answeredCount = Object.keys(answers).length;
  const score = spec.questions.reduce(
    (total, q) => (answers[q.id] === q.correctIndex ? total + 1 : total),
    0,
  );
  const allAnswered = answeredCount === spec.questions.length;

  return (
    <div className="flex flex-col gap-3.5">
      {spec.questions.map((question, qIndex) => {
        const chosen = answers[question.id];
        const locked = chosen !== undefined;
        return (
          <div key={question.id} className="rounded-xl bg-background/60 p-3">
            <p className="mb-2.5 text-[13.5px] font-medium text-foreground">
              {qIndex + 1}. {question.prompt}
            </p>
            <div className="flex flex-col gap-1.5">
              {question.options.map((option, optIndex) => {
                const isSelected = chosen === optIndex;
                const isCorrect = optIndex === question.correctIndex;
                return (
                  <button
                    key={`${question.id}-${optIndex}`}
                    type="button"
                    disabled={locked}
                    onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: optIndex }))}
                    className={cn(
                      "flex min-h-10 w-full touch-manipulation items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-[13px] transition-colors outline-none",
                      !locked && "bg-[var(--nish-surface)] hover:bg-[var(--nish-raised)] active:scale-[0.99]",
                      locked && isCorrect && "bg-emerald-500/15 text-emerald-300",
                      locked && isSelected && !isCorrect && "bg-rose-500/15 text-rose-300",
                      locked && !isSelected && !isCorrect && "bg-[var(--nish-surface)]/50 text-muted-foreground",
                    )}
                  >
                    <span dir="auto" className="min-w-0 flex-1">{option}</span>
                    {locked && isCorrect ? (
                      <CheckCircle2Icon className="size-4 shrink-0 text-emerald-400" />
                    ) : locked && isSelected && !isCorrect ? (
                      <XCircleIcon className="size-4 shrink-0 text-rose-400" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            {locked && question.explanation ? (
              <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
                {question.explanation}
              </p>
            ) : null}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[12.5px] font-medium text-muted-foreground tabular-nums">
          {isArabic
            ? `النتيجة: ${score} / ${spec.questions.length}`
            : `Score: ${score} / ${spec.questions.length}`}
        </span>
        <div className="flex items-center gap-1.5">
          {answeredCount > 0 ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setAnswers({})}
              className="gap-1 text-muted-foreground"
            >
              <RotateCcwIcon className="size-3.5" />
              <span>{isArabic ? "إعادة" : "Reset"}</span>
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            disabled={!allAnswered}
            onClick={() => {
              const lines = spec.questions.map((q, i) => {
                const pick = answers[q.id];
                const ok = pick === q.correctIndex;
                return `${i + 1}. ${q.options[pick ?? 0] ?? "-"} (${ok ? "✓" : "✗"})`;
              });
              onSubmit(
                `${spec.title} — ${score}/${spec.questions.length}\n${lines.join("\n")}`,
              );
            }}
            className="gap-1.5"
          >
            <SendHorizontalIcon className="size-3.5" />
            <span>{isArabic ? "إرسال النتيجة للوكيل" : "Send score to agent"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function ChoiceView({
  spec,
  onSubmit,
}: {
  readonly spec: Extract<NishInteractiveSpec, { kind: "choice" }>;
  readonly onSubmit: (summary: string) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      if (spec.multiple) {
        return prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      }
      return prev[0] === id ? [] : [id];
    });
  };
  return (
    <div className="flex flex-col gap-2">
      {spec.options.map((option) => {
        const active = selectedIds.includes(option.id);
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => toggle(option.id)}
            className={cn(
              "flex w-full touch-manipulation items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 text-start transition-colors outline-none",
              active
                ? "bg-foreground/12 ring-1 ring-foreground/30"
                : "bg-background/60 hover:bg-background/85",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-[13.5px] font-medium text-foreground">
                <span>{option.label}</span>
                {option.badge ? (
                  <span className="text-[11px] font-medium text-sky-400">{option.badge}</span>
                ) : null}
              </span>
              {option.description ? (
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {option.description}
                </span>
              ) : null}
            </span>
            {active ? <CheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : null}
          </button>
        );
      })}
      <div className="flex justify-end pt-1">
        <Button
          type="button"
          size="xs"
          disabled={selectedIds.length === 0}
          onClick={() => {
            const labels = spec.options
              .filter((o) => selectedIds.includes(o.id))
              .map((o) => o.label);
            onSubmit(`${spec.title}: ${labels.join(", ")}`);
          }}
          className="gap-1.5"
        >
          <SendHorizontalIcon className="size-3.5" />
          <span>{isArabic ? "اعتماد وإرسال للوكيل" : "Confirm & send to agent"}</span>
        </Button>
      </div>
    </div>
  );
}

function FormView({
  spec,
  onSubmit,
}: {
  readonly spec: Extract<NishInteractiveSpec, { kind: "form" }>;
  readonly onSubmit: (summary: string) => void;
}) {
  const [values, setValues] = useState<Record<string, number | boolean | string>>(() =>
    Object.fromEntries(
      spec.fields.map((field) => [
        field.id,
        field.defaultValue ??
          (field.kind === "slider"
            ? (field.min ?? 0)
            : field.kind === "toggle"
              ? false
              : field.kind === "select"
                ? (field.options?.[0] ?? "")
                : ""),
      ]),
    ),
  );
  return (
    <div className="flex flex-col gap-3">
      {spec.fields.map((field) => {
        const value = values[field.id];
        if (field.kind === "slider") {
          const num = typeof value === "number" ? value : (field.min ?? 0);
          return (
            <label key={field.id} className="flex flex-col gap-1.5 rounded-xl bg-background/60 p-3">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-medium text-foreground">{field.label}</span>
                <span dir="ltr" className="font-mono text-xs font-semibold text-sky-400 tabular-nums">
                  {num}
                  {field.unit ? ` ${field.unit}` : ""}
                </span>
              </div>
              <input
                type="range"
                min={field.min ?? 0}
                max={field.max ?? 100}
                step={field.step ?? 1}
                value={num}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber;
                  if (Number.isFinite(value)) {
                    setValues((prev) => ({ ...prev, [field.id]: value }));
                  }
                }}
                className="h-2 w-full cursor-pointer accent-foreground"
              />
            </label>
          );
        }
        if (field.kind === "toggle") {
          const on = Boolean(value);
          return (
            <button
              key={field.id}
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() => setValues((prev) => ({ ...prev, [field.id]: !on }))}
              className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-background/60 px-3 py-2 text-start text-[13px]"
            >
              <span className="font-medium text-foreground">{field.label}</span>
              <span
                className={cn(
                  "flex h-6 w-10 items-center rounded-full p-0.5 transition-colors",
                  on ? "bg-foreground" : "bg-foreground/15",
                )}
              >
                <span
                  className={cn(
                    "size-5 rounded-full transition-transform",
                    on
                      ? "translate-x-4 bg-background rtl:-translate-x-4"
                      : "bg-foreground/70",
                  )}
                />
              </span>
            </button>
          );
        }
        if (field.kind === "select" && field.options && field.options.length > 0) {
          return (
            <div key={field.id} className="flex flex-col gap-1.5 rounded-xl bg-background/60 p-3">
              <span className="text-[13px] font-medium text-foreground">{field.label}</span>
              <div className="flex flex-wrap gap-1.5">
                {field.options.map((opt) => {
                  const selected = value === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setValues((prev) => ({ ...prev, [field.id]: opt }))}
                      className={cn(
                        "rounded-xl px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                        selected
                          ? "bg-foreground text-background"
                          : "bg-[var(--nish-surface)] text-foreground/80",
                      )}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }
        return (
          <label key={field.id} className="flex flex-col gap-1.5 rounded-xl bg-background/60 p-3">
            <span className="text-[13px] font-medium text-foreground">{field.label}</span>
            <input
              type="text"
              value={typeof value === "string" ? value : ""}
              onChange={(event) => {
                const { value } = event.currentTarget;
                setValues((prev) => ({ ...prev, [field.id]: value }));
              }}
              className="h-9 rounded-lg bg-[var(--nish-surface)] px-3 text-[13px] text-foreground outline-none focus:ring-1 focus:ring-foreground/30"
            />
          </label>
        );
      })}
      <div className="flex justify-end pt-1">
        <Button
          type="button"
          size="xs"
          onClick={() => {
            const summary = spec.fields
              .map((field) => {
                const val = values[field.id];
                const formatted =
                  typeof val === "boolean"
                    ? val
                      ? isArabic
                        ? "مفعّل"
                        : "On"
                      : isArabic
                        ? "متوقف"
                        : "Off"
                    : `${String(val ?? "")}${field.unit ? ` ${field.unit}` : ""}`;
                return `- ${field.label}: ${formatted}`;
              })
              .join("\n");
            onSubmit(`${spec.title}\n${summary}`);
          }}
          className="gap-1.5"
        >
          <SendHorizontalIcon className="size-3.5" />
          <span>{spec.submitLabel ?? (isArabic ? "إرسال القيم للوكيل" : "Send values to agent")}</span>
        </Button>
      </div>
    </div>
  );
}

function CompareView({
  spec,
  onSubmit,
}: {
  readonly spec: Extract<NishInteractiveSpec, { kind: "compare" }>;
  readonly onSubmit: (summary: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {spec.items.map((item) => (
        <div
          key={item.id}
          className={cn(
            "flex flex-col justify-between gap-3 rounded-xl p-3",
            item.recommended
              ? "bg-foreground/[0.07] ring-1 ring-emerald-400/40"
              : "bg-background/60",
          )}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-[14px] font-semibold text-foreground">{item.title}</h5>
              {item.recommended ? (
                <span className="text-[11px] font-semibold text-emerald-400">
                  {isArabic ? "موصى به" : "Recommended"}
                </span>
              ) : null}
            </div>
            {item.subtitle ? (
              <p className="mt-0.5 text-[12px] text-muted-foreground">{item.subtitle}</p>
            ) : null}
            <dl className="mt-2.5 flex flex-col gap-1.5 text-[12px]">
              {item.metrics.map((metric) => (
                <div key={metric.label} className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">{metric.label}</dt>
                  <dd className="font-medium text-foreground">{metric.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Button
            type="button"
            size="xs"
            variant={item.recommended ? "default" : "secondary"}
            onClick={() => onSubmit(`${spec.title}: ${item.title}`)}
            className="w-full"
          >
            {isArabic ? `اختيار ${item.title}` : `Choose ${item.title}`}
          </Button>
        </div>
      ))}
    </div>
  );
}
