import { usageText } from "./usageText";
import { type LimitPoolWindow, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { Clock3 } from "lucide-react";

export function quotaDuration(ms: number) {
  const minutes = Math.ceil(ms / 60000);
  return [
    Math.floor(minutes / 1440) && Math.floor(minutes / 1440) + usageText.day,
    Math.floor(minutes / 60) % 24 && (Math.floor(minutes / 60) % 24) + usageText.hour,
    minutes < 1440 && minutes % 60 && (minutes % 60) + usageText.minute,
  ]
    .filter(Boolean)
    .join(" ");
}
export function quotaTitle(quota: LimitPoolWindow, label: string) {
  const fiveHours = quota.members.every((m) => m.window.windowDurationMins === 300);
  const period = fiveHours ? usageText.five : quota.kind === "weekly" ? usageText.weekly : "";
  const namedFamily = label
    .replace(/(?:\s*·)?\s*\b(session|weekly|5-hour|5 hours|5h)$/i, "")
    .trim();
  const family =
    namedFamily ||
    (quota.members[0]?.account.driver === "antigravity" && quota.id.startsWith("gemini-")
      ? "Gemini"
      : "");
  return period ? [family, period].filter(Boolean).join(" · ") : label;
}
export function FullUsage({
  window: quota,
  label,
  color,
  now,
  showUsed,
  description,
}: {
  readonly window: LimitPoolWindow;
  readonly label: string;
  readonly color: string;
  readonly now: number;
  readonly showUsed: boolean;
  readonly description?: string | undefined;
}) {
  const percent = usageLimitDisplayPercent(quota.remainingPercent, showUsed);
  const next = quota.resets.find((r) => r.at > now && r.member.refillPercent > 0);
  const duration = next ? quotaDuration(next.at - now) : "";
  const caption = showUsed ? usageText.used : usageText.left;
  const title = quotaTitle(quota, label);
  return (
    <div className="flex min-w-0 items-center gap-4 rounded-3xl border border-border/60 bg-muted/25 p-4">
      <div className="relative grid size-20 shrink-0 place-items-center">
        <svg
          viewBox="0 0 88 88"
          aria-hidden="true"
          className="absolute inset-0 size-full -rotate-90"
          fill="none"
          strokeWidth="6"
        >
          <circle cx="44" cy="44" r="39" stroke="currentColor" opacity=".09" />
          {percent > 0 && (
            <circle
              cx="44"
              cy="44"
              r="39"
              stroke={color}
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={`${percent} 100`}
            />
          )}
        </svg>
        <div className="text-center">
          <div dir="ltr" className="text-xl font-semibold tracking-tight tabular-nums">
            {percent}%
          </div>
          <div className="text-xs text-muted-foreground">{caption}</div>
        </div>
      </div>
      <div className="min-w-0 space-y-1.5">
        <h3 className="text-sm font-semibold wrap-anywhere">{title}</h3>
        <div className="text-xs text-muted-foreground">
          {showUsed ? usageText.left : usageText.used} <bdi dir="ltr">{100 - percent}%</bdi>
        </div>
        <div className="text-xs text-muted-foreground">
          {usageText.accounts}{" "}
          <bdi dir="ltr">
            {quota.members.length} / {quota.columns.length}
          </bdi>
        </div>
        {next && (
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <Clock3 size={13} aria-hidden="true" />
            {usageText.refill}{" "}
            <bdi className="font-medium text-foreground tabular-nums">{duration}</bdi>
          </div>
        )}
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}
