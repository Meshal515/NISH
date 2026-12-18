// NISH's light return. When a large Claude thread's prompt cache has expired, resuming re-sends the whole
// conversation at full price; a fresh session that starts from the thread's summary costs a fraction of it
// (docs/nish/LIGHT-RETURN.md). The fresh-session path is T3's own resume fallback; this only decides when.
import { resolveIdleCompaction, type OrchestrationV2ThreadProjection, type ServerSettings } from "@t3tools/contracts";

export const LIGHT_RETURN_MODE = "summaryOnReturn";

// Below Claude Code's own 200K: on a subscription's one-hour cache, re-sending 162K tokens cold already costs
// about seven times the summary (simulated, scenarios 11 and 13). Under 100K the saving is small.
export const LIGHT_RETURN_MIN_TOKENS = 100_000;

/**
 * Whether this turn should start a fresh session from the summary instead of resuming `providerThreadId`:
 * only for a Claude session, only past the expiry of its last request's cache, only above LIGHT_RETURN_MIN_TOKENS, and never for a slash command (a /compact must reach the session).
 */
export function lightReturnDue(
  projection: Pick<OrchestrationV2ThreadProjection, "providerTurns">,
  input: {
    readonly mode: string;
    readonly driver: string;
    readonly providerThreadId: string;
    readonly slashCommand: boolean;
    readonly nowMs: number;
  },
): boolean {
  if (input.mode !== LIGHT_RETURN_MODE || input.driver !== "claudeAgent" || input.slashCommand) return false;
  const latest = projection.providerTurns
    .filter((turn) => turn.providerThreadId === input.providerThreadId && turn.tokenUsage !== undefined)
    .map((turn) => turn.tokenUsage!)
    .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
  if (latest === undefined || (latest.usedTokens ?? 0) < LIGHT_RETURN_MIN_TOKENS) return false;
  // A request served fully from cache reports no expiry: unknown, so resume as usual.
  const expiresAt = latest.promptCacheExpiresAt === undefined ? Number.NaN : Date.parse(latest.promptCacheExpiresAt);
  return Number.isFinite(expiresAt) && input.nowMs >= expiresAt;
}

/** The same decision from the server's settings, for the thread's provider instance. */
export const lightReturnForSettings = (
  settings: Pick<ServerSettings, "providerInstances" | "compactIdleThreads" | "idleCompaction">,
  projection: Pick<OrchestrationV2ThreadProjection, "providerTurns" | "thread">,
  input: Omit<Parameters<typeof lightReturnDue>[1], "mode">,
): boolean =>
  lightReturnDue(projection, { ...input, mode: resolveIdleCompaction(settings, projection.thread.providerInstanceId) });
