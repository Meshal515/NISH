import type { EnvironmentId, RunId, ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { useQuietThreadProjection } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { ReplySummary } from "./Surfaces";
import { useNishText } from "./text";
import { sumTurnUsage } from "./turnUsage";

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

/** The receipt for one reply: who wrote it, how long it took, and what it would cost by API. */
export function TurnDetails(props: {
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef | null;
  runId: RunId;
  account: string;
  modelName: string;
  modelSlug: string;
  onClose: () => void;
}) {
  const { t: nishText, isArabic, dir } = useNishText();
  const clock = new Intl.DateTimeFormat(isArabic ? "ar-SA-u-nu-latn-ca-gregory" : "en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const run = projection?.runs.find((candidate) => candidate.id === props.runId);
  const usage = projection ? sumTurnUsage(projection, props.runId) : null;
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
  const costUsd = price.data?.costUsd;
  const finished = run?.completedAt ? DateTime.toEpochMillis(run.completedAt) : null;
  const started = run?.startedAt ? DateTime.toEpochMillis(run.startedAt) : null;

  const rows: ReadonlyArray<readonly [string, string, (string | undefined)?]> = [
    [nishText.account, props.account],
    [nishText.model, props.modelName],
    [nishText.time, finished === null ? nishText.unavailable : clock.format(finished)],
    [
      nishText.took,
      finished === null || started === null ? nishText.unavailable : duration(finished - started, isArabic),
    ],
    [
      nishText.input,
      usage?.hasInput ? count.format(usage.inputTokens) : nishText.unavailable,
      usage && usage.cachedInputTokens > 0
        ? `${count.format(usage.cachedInputTokens)} ${nishText.cached}`
        : undefined,
    ],
    [
      nishText.output,
      usage?.hasOutput ? count.format(usage.outputTokens) : nishText.unavailable,
      usage && usage.reasoningTokens > 0
        ? `${count.format(usage.reasoningTokens)} ${nishText.reasoning}`
        : undefined,
    ],
  ];

  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <SheetPopup side="bottom" data-nish="sheet" dir={dir}>
        <div data-nish="receipt">
          <SheetTitle className="mb-3 pe-10">{nishText.details}</SheetTitle>
          <ReplySummary
            t={nishText}
            cost={costUsd != null && Number.isFinite(costUsd) ? money(costUsd) : null}
            pending={price.isPending && usage !== null}
            identity={rows.slice(0, 4)}
            tokens={rows.slice(4)}
            partial={usage?.partial ?? false}
            subagents={usage?.hasSubagents ?? false}
          />
        </div>
      </SheetPopup>
    </Sheet>
  );
}
