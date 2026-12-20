import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import {
  type EnvironmentId,
  type NishTurnQuotaWindow,
  type RunId,
  type ScopedThreadRef,
  WS_METHODS,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { connectionAtomRuntime } from "../../connection/runtime";
import { useQuietThreadProjection } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { ReplySummary, type TurnQuotaView } from "./Surfaces";
import { useNishText } from "./text";
import { countTurnSteps, sumTurnUsage } from "./turnUsage";

const turnQuotaQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "nish:turn-quota",
  tag: WS_METHODS.nishTurnQuota,
  staleTimeMs: 30_000,
  idleTtlMs: 5 * 60_000,
});

const count = new Intl.NumberFormat("en-US");
function duration(ms: number, isArabic: boolean) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return isArabic ? `${seconds} ث` : `${seconds}s`;
  return isArabic ? `${minutes} د ${seconds % 60} ث` : `${minutes}m ${seconds % 60}s`;
}

function money(usd: number) {
  if (usd > 0 && usd < 0.0001) return "< $0.0001";
  return `$${usd.toFixed(usd < 1 ? 4 : 2)}`;
}

function formatPercent(value: number) {
  return `${value.toFixed(value % 1 === 0 ? 0 : 2)}%`;
}

function findWindow(
  windows: ReadonlyArray<NishTurnQuotaWindow>,
  matcher: (window: NishTurnQuotaWindow) => boolean,
) {
  return windows.find(matcher) ?? null;
}

/** The receipt for one reply: who wrote it, quota impact, how long it took, steps, and API cost. */
export function TurnDetails(props: {
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef | null;
  runId: RunId;
  account: string;
  modelName: string;
  modelSlug: string;
}) {
  const { t: nishText, isArabic, dir } = useNishText();
  const clock = new Intl.DateTimeFormat(isArabic ? "ar-SA-u-nu-latn-ca-gregory" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const run = projection?.runs.find((candidate) => candidate.id === props.runId);
  const usage = projection ? sumTurnUsage(projection, props.runId) : null;
  const steps = projection ? countTurnSteps(projection, props.runId) : 0;
  const price = useEnvironmentQuery(
    usage
      ? serverEnvironment.priceTurnUsage({
          environmentId: props.environmentId,
          input: {
            model: usage.model ?? props.modelSlug,
            inputTokens: usage.inputTokens,
            cachedInputTokens: usage.cachedInputTokens,
            cacheCreationTokens: usage.cacheCreationTokens,
            outputTokens: usage.outputTokens,
          },
        })
      : null,
  );
  const quota = useEnvironmentQuery(
    turnQuotaQuery({
      environmentId: props.environmentId,
      input: { runId: props.runId },
    }),
  );
  const costUsd = price.data?.costUsd;
  const finished = run?.completedAt ? DateTime.toEpochMillis(run.completedAt) : null;
  const started = run?.startedAt ? DateTime.toEpochMillis(run.startedAt) : null;

  const windows = quota.data?.windows ?? [];
  const fiveHour = findWindow(
    windows,
    (window) => window.windowDurationMins === 300 || window.kind === "session",
  );
  const weekly = findWindow(windows, (window) => window.kind === "weekly");

  const quotaView: TurnQuotaView | null = fiveHour
    ? {
        label: nishText.fiveHourQuota,
        consumedPercent: fiveHour.consumedPercent,
        beforeUsedPercent: fiveHour.beforeUsedPercent,
        afterUsedPercent: fiveHour.afterUsedPercent,
        remainingPercent: fiveHour.remainingPercent,
        resetDuringTurn: fiveHour.resetDuringTurn,
      }
    : null;

  const cacheHitPercent =
    usage && usage.hasInput && usage.inputTokens > 0 && usage.cachedInputTokens > 0
      ? (usage.cachedInputTokens / usage.inputTokens) * 100
      : null;

  const identity: Array<readonly [string, string, (string | undefined)?]> = [
    [nishText.account, props.account],
    [nishText.model, props.modelName],
    [nishText.time, finished === null ? nishText.unavailable : clock.format(finished)],
    [
      nishText.took,
      finished === null || started === null
        ? nishText.unavailable
        : duration(finished - started, isArabic),
    ],
  ];
  if (steps > 0) {
    identity.push([nishText.steps, count.format(steps)]);
  }
  if (weekly) {
    identity.push([
      nishText.weeklyQuota,
      weekly.resetDuringTurn
        ? nishText.quotaReset
        : weekly.consumedPercent !== null
          ? formatPercent(weekly.consumedPercent)
          : nishText.unavailable,
    ]);
  }

  const tokens: Array<readonly [string, string, (string | undefined)?]> = [
    [
      nishText.input,
      usage?.hasInput ? count.format(usage.inputTokens) : nishText.unavailable,
    ],
  ];
  if (cacheHitPercent !== null && usage) {
    tokens.push([
      nishText.cachedPercent,
      formatPercent(cacheHitPercent),
      `${count.format(usage.cachedInputTokens)} ${nishText.cached}`,
    ]);
  }
  tokens.push([
    nishText.output,
    usage?.hasOutput ? count.format(usage.outputTokens) : nishText.unavailable,
  ]);
  if (usage && usage.reasoningTokens > 0) {
    tokens.push([nishText.reasoningTokens, count.format(usage.reasoningTokens)]);
  }

  return (
    <section data-nish="receipt" dir={dir} aria-label={nishText.details}>
      <ReplySummary
        t={nishText}
        cost={costUsd != null && Number.isFinite(costUsd) ? money(costUsd) : null}
        pending={price.isPending && usage !== null}
        identity={identity}
        tokens={tokens}
        partial={usage?.partial ?? false}
        subagents={usage?.hasSubagents ?? false}
        quota={quotaView}
      />
    </section>
  );
}
