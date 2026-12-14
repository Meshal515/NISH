import type { RunId } from "@t3tools/contracts";
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";

/** Adds up what the provider reported for every attempt of one reply; null when it reported none. */
export function sumTurnUsage(
  projection: Pick<ThreadStructure, "attempts" | "providerTurns">,
  runId: RunId,
) {
  const attempts = projection.attempts.filter((attempt) => attempt.runId === runId);
  const usages = projection.providerTurns.filter((turn) =>
    attempts.some(
      (attempt) => attempt.providerTurnId === turn.id || attempt.id === turn.runAttemptId,
    ),
  );
  let inputTokens = 0;
  let cachedInputTokens = 0;
  let cacheCreationTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let model: string | undefined;
  let hasInput = false;
  let hasOutput = false;
  let partial = false;
  let hasSubagents = false;
  for (const turn of usages) {
    const usage = turn.turnTokenUsage;
    if (!usage || usage.localCommand) continue;
    hasSubagents ||= usage.hasSubagents;
    partial ||= usage.usageStatus !== "complete";
    model ??= usage.models?.[0] ?? turn.model;
    if (usage.inputTokens === undefined && usage.outputTokens === undefined) continue;
    hasInput ||= usage.inputTokens !== undefined;
    hasOutput ||= usage.outputTokens !== undefined;
    inputTokens += usage.inputTokens ?? 0;
    cachedInputTokens += usage.cachedInputTokens ?? 0;
    cacheCreationTokens += usage.cacheCreationTokens ?? 0;
    outputTokens += usage.outputTokens ?? 0;
    reasoningTokens += usage.reasoningTokens ?? 0;
  }
  return hasInput || hasOutput
    ? {
        hasInput,
        hasOutput,
        inputTokens,
        cachedInputTokens,
        cacheCreationTokens,
        outputTokens,
        reasoningTokens,
        model,
        partial,
        hasSubagents,
      }
    : null;
}
