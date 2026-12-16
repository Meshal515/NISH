import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
} from "@t3tools/client-runtime/state/thread-status";

import { cn } from "../../lib/utils";
import { NishWorkingMark } from "./ActivityIcon";
import type { SidebarStatusStyle } from "./preferences";
import { isArabic } from "./text";

export type NishThreadVisualState =
  | "approval"
  | "question"
  | "working"
  | "done"
  | "plan"
  | "failed"
  | "limited"
  | "idle";

export type NishThreadStateInput = ThreadListRowStatusInput & {
  readonly hasActionableProposedPlan?: boolean | undefined;
};

/**
 * Resolves the single clearest daily-driver visual state for a thread row.
 * Priority: waiting on approval -> waiting on question/reply -> actively working ->
 * failed/limited -> newly finished (unseen completion) -> actionable plan -> idle.
 */
export function resolveNishThreadState(thread: NishThreadStateInput): NishThreadVisualState {
  const status = resolveThreadListRowStatus(thread);
  if (status === "approval") return "approval";
  if (status === "input" || status === "request") return "question";
  if (status === "working" || status === "preparing" || status === "waiting") return "working";
  if (status === "failed") return "failed";
  if (status === "limited") return "limited";
  if (status === "ready" && hasUnseenCompletion(thread)) return "done";
  if (status === "ready" && thread.hasActionableProposedPlan) return "plan";
  return "idle";
}

interface StatusVisualSpec {
  readonly ar: string;
  readonly en: string;
  readonly pill: string;
  readonly dot: string;
  readonly icon: string;
  readonly rail: string;
  readonly pulses: boolean;
}

const STATUS_SPECS: Record<Exclude<NishThreadVisualState, "idle">, StatusVisualSpec> = {
  working: {
    ar: "يعمل",
    en: "Working",
    pill: "bg-[#60BFFF]/12 text-[#0284C7] ring-[#60BFFF]/28 dark:text-[#7CCBFF]",
    dot: "bg-[#0284C7] dark:bg-[#60BFFF]",
    icon: "text-[#0284C7] dark:text-[#60BFFF]",
    rail: "bg-[#60BFFF]",
    pulses: true,
  },
  done: {
    ar: "خلص",
    en: "Done",
    pill: "bg-[#4ADE80]/12 text-[#15803D] ring-[#4ADE80]/28 dark:text-[#6EE7A0]",
    dot: "bg-[#16A34A] dark:bg-[#4ADE80]",
    icon: "text-[#16A34A] dark:text-[#4ADE80]",
    rail: "bg-[#4ADE80]",
    pulses: false,
  },
  approval: {
    ar: "موافقة",
    en: "Approval",
    pill: "bg-[#F5B759]/14 text-[#B45309] ring-[#F5B759]/35 dark:text-[#F7C774]",
    dot: "bg-[#D97706] dark:bg-[#F5B759]",
    icon: "text-[#D97706] dark:text-[#F5B759]",
    rail: "bg-[#F5B759]",
    pulses: true,
  },
  question: {
    ar: "سؤال",
    en: "Question",
    pill: "bg-[#C4A0FF]/14 text-[#6D28D9] ring-[#C4A0FF]/35 dark:text-[#D0B4FF]",
    dot: "bg-[#7C3AED] dark:bg-[#C4A0FF]",
    icon: "text-[#7C3AED] dark:text-[#C4A0FF]",
    rail: "bg-[#C4A0FF]",
    pulses: true,
  },
  plan: {
    ar: "خطة",
    en: "Plan",
    pill: "bg-[#7ED8A0]/12 text-[#15803D] ring-[#7ED8A0]/28 dark:text-[#7ED8A0]",
    dot: "bg-[#16A34A] dark:bg-[#7ED8A0]",
    icon: "text-[#16A34A] dark:text-[#7ED8A0]",
    rail: "bg-[#7ED8A0]",
    pulses: false,
  },
  failed: {
    ar: "توقّف",
    en: "Error",
    pill: "bg-[#FF7A68]/14 text-[#B91C1C] ring-[#FF7A68]/32 dark:text-[#FF9182]",
    dot: "bg-[#DC2626] dark:bg-[#FF7A68]",
    icon: "text-[#DC2626] dark:text-[#FF7A68]",
    rail: "bg-[#FF7A68]",
    pulses: false,
  },
  limited: {
    ar: "الحدّ",
    en: "Limited",
    pill: "bg-[#F5B759]/14 text-[#B45309] ring-[#F5B759]/32 dark:text-[#F7C774]",
    dot: "bg-[#D97706] dark:bg-[#F5B759]",
    icon: "text-[#D97706] dark:text-[#F5B759]",
    rail: "bg-[#F5B759]",
    pulses: false,
  },
};

export function nishThreadStatusLabel(
  state: NishThreadVisualState,
  arabic = isArabic,
): string | null {
  if (state === "idle") return null;
  const spec = STATUS_SPECS[state];
  return arabic ? spec.ar : spec.en;
}

export function nishThreadStatusRailClass(state: NishThreadVisualState): string | null {
  if (state === "approval" || state === "question" || state === "working") {
    return STATUS_SPECS[state].rail;
  }
  return null;
}

/**
 * Handcrafted NISH status SVGs on the same 24px / 1.85 stroke family as ActivityIcon.
 * Used both in the phone drawer and in desktop SidebarThreadRow.
 */
export function NishThreadStatusGlyph({
  state,
  pulse = true,
  className = "size-3.5",
}: {
  readonly state: Exclude<NishThreadVisualState, "idle">;
  readonly pulse?: boolean;
  readonly className?: string;
}) {
  const spec = STATUS_SPECS[state];
  if (state === "working") {
    return (
      <span
        className={cn("relative inline-flex shrink-0 items-center justify-center", spec.icon, className)}
        data-nish-status-glyph="working"
      >
        {pulse ? (
          <NishWorkingMark size="sm" className={cn("size-full", spec.icon)} />
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-full"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="8.5" strokeDasharray="14 6" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
          </svg>
        )}
      </span>
    );
  }

  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center", spec.icon, className)}
      data-nish-status-glyph={state}
    >
      {pulse && spec.pulses ? (
        <span
          aria-hidden="true"
          className={cn(
            "nish-status-pulse-ring pointer-events-none absolute -inset-0.5 rounded-full opacity-50",
            spec.dot,
          )}
        />
      ) : null}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="relative size-full"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        data-nish-activity={state === "question" ? "message-circle" : undefined}
        data-nish-moving={state === "question" && pulse ? "true" : undefined}
      >
        {state === "approval" ? (
          <>
            <path d="M12 3.2 5.2 6v5.4c0 4.5 2.9 8.2 6.8 9.4 3.9-1.2 6.8-4.9 6.8-9.4V6L12 3.2Z" />
            <path d="M9.2 12.1 11.2 14l3.8-4" />
          </>
        ) : state === "question" ? (
          <>
            <path d="M4 5.5h16v10.5h-8l-4.5 3.5V16H4z" />
            <path data-part="glow" d="M8.5 10.75h.01" strokeWidth={2.5} />
            <path data-part="glow" data-turn="2" d="M12 10.75h.01" strokeWidth={2.5} />
            <path data-part="glow" data-turn="3" d="M15.5 10.75h.01" strokeWidth={2.5} />
          </>
        ) : state === "done" ? (
          <>
            <circle cx="12" cy="12" r="8.8" />
            <path d="m8.6 12.2 2.3 2.4 4.7-5" />
          </>
        ) : state === "plan" ? (
          <>
            <path d="m4.5 7.5 1.8 1.8 3.2-3.6" />
            <path d="M12.5 7.5h7M4.5 16h5M12.5 16h7" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="8.8" />
            <path d="M12 8.2v4.3M12 15.8h.01" />
          </>
        )}
      </svg>
    </span>
  );
}

/**
 * Sidebar status pill controlled by user settings (`svg-label` | `svg-pulse` | `label`)
 * and `pulse` preference. Stays calm, compact, and high-contrast for daily use.
 */
export function NishThreadStatusBadge({
  state,
  style = "svg-label",
  pulse = true,
  arabic = isArabic,
  className,
}: {
  readonly state: NishThreadVisualState;
  readonly style?: SidebarStatusStyle;
  readonly pulse?: boolean;
  readonly arabic?: boolean;
  readonly className?: string;
}) {
  if (state === "idle") return null;
  const spec = STATUS_SPECS[state];
  const label = arabic ? spec.ar : spec.en;

  if (style === "svg-pulse") {
    return (
      <span
        data-nish-thread-status={state}
        data-nish-status-style="svg-pulse"
        title={label}
        aria-label={label}
        className={cn(
          "inline-flex size-6 shrink-0 items-center justify-center rounded-full ring-1 ring-inset",
          spec.pill,
          className,
        )}
      >
        <NishThreadStatusGlyph state={state} pulse={pulse} className="size-3.5" />
      </span>
    );
  }

  if (style === "label") {
    return (
      <span
        data-nish-thread-status={state}
        data-nish-status-style="label"
        className={cn(
          "inline-flex h-5.5 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium leading-none ring-1 ring-inset",
          spec.pill,
          className,
        )}
      >
        <span className="relative inline-flex size-1.5 shrink-0 items-center justify-center">
          {pulse && spec.pulses ? (
            <span
              aria-hidden="true"
              className={cn("nish-status-pulse-ring absolute -inset-1 rounded-full", spec.dot)}
            />
          ) : null}
          <span
            aria-hidden="true"
            className={cn(
              "relative size-1.5 rounded-full",
              spec.dot,
              pulse && spec.pulses && "nish-status-dot-pulse",
            )}
          />
        </span>
        <span>{label}</span>
      </span>
    );
  }

  // Default: "svg-label" — NISH SVG + pulse + crisp short label
  return (
    <span
      data-nish-thread-status={state}
      data-nish-status-style="svg-label"
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium leading-none ring-1 ring-inset",
        spec.pill,
        className,
      )}
    >
      <NishThreadStatusGlyph state={state} pulse={pulse} className="size-3.5" />
      <span>{label}</span>
    </span>
  );
}
