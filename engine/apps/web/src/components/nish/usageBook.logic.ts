import type { NishLedgerTurn, ServerProviderUsageWindow } from "@t3tools/contracts";

import type { ModelRate } from "./ledger";

export interface Tally {
  readonly input: number;
  readonly cached: number;
  readonly written: number;
  readonly output: number;
  readonly reasoning: number;
  readonly helpers: number;
  readonly total: number;
  readonly replies: number;
  /** Replies whose provider reported no tokens. */
  readonly silent: number;
  readonly workMs: number;
  readonly commands: number;
  readonly edits: number;
  readonly searches: number;
  readonly tools: number;
  /** At API prices; null when no model here has a known price. */
  readonly usd: number | null;
}

export const tokensOf = (turn: NishLedgerTurn) =>
  turn.inputTokens + turn.cachedInputTokens + turn.cacheCreationTokens + turn.outputTokens + turn.helperTokens;

export function costOf(turn: NishLedgerTurn, rates: ReadonlyMap<string, ModelRate>): number | null {
  const rate = turn.model === null ? undefined : rates.get(turn.model);
  if (!rate || !turn.reported) return null;
  return (
    turn.inputTokens * rate.input +
    turn.cachedInputTokens * rate.cached +
    turn.cacheCreationTokens * rate.written +
    turn.outputTokens * rate.output
  );
}

export function tally(turns: ReadonlyArray<NishLedgerTurn>, rates: ReadonlyMap<string, ModelRate>): Tally {
  const runs = new Set<string>();
  const sum = {
    input: 0,
    cached: 0,
    written: 0,
    output: 0,
    reasoning: 0,
    helpers: 0,
    total: 0,
    replies: 0,
    silent: 0,
    workMs: 0,
    commands: 0,
    edits: 0,
    searches: 0,
    tools: 0,
  };
  let usd: number | null = null;
  for (const turn of turns) {
    runs.add(turn.runId);
    sum.input += turn.inputTokens;
    sum.cached += turn.cachedInputTokens;
    sum.written += turn.cacheCreationTokens;
    sum.output += turn.outputTokens;
    sum.reasoning += turn.reasoningTokens;
    sum.helpers += turn.helperTokens;
    sum.total += tokensOf(turn);
    sum.silent += turn.reported ? 0 : 1;
    sum.workMs += turn.durationMs;
    sum.commands += turn.commands;
    sum.edits += turn.edits;
    sum.searches += turn.searches;
    sum.tools += turn.tools;
    const cost = costOf(turn, rates);
    if (cost !== null) usd = (usd ?? 0) + cost;
  }
  return { ...sum, replies: runs.size, usd };
}

export function grouped<T extends NishLedgerTurn>(
  turns: ReadonlyArray<T>,
  keyOf: (turn: T) => string,
  rates: ReadonlyMap<string, ModelRate>,
): ReadonlyArray<{ readonly key: string; readonly turns: ReadonlyArray<T>; readonly sum: Tally }> {
  const groups = new Map<string, T[]>();
  for (const turn of turns) {
    const key = keyOf(turn);
    const known = groups.get(key);
    if (known) known.push(turn);
    else groups.set(key, [turn]);
  }
  return [...groups]
    .map(([key, own]) => ({ key, turns: own, sum: tally(own, rates) }))
    .toSorted((a, b) => b.sum.total - a.sum.total || b.sum.replies - a.sum.replies);
}

/** Equal slots of time from `since` to `until`, each with what was used in it. */
export function slots(
  turns: ReadonlyArray<NishLedgerTurn>,
  range: { readonly since: number; readonly until: number; readonly by: "hour" | "day" },
): ReadonlyArray<{ readonly at: number; readonly tokens: number }> {
  const found: Array<{ at: number; tokens: number }> = [];
  const cursor = new Date(range.since);
  if (range.by === "day") cursor.setHours(0, 0, 0, 0);
  else cursor.setMinutes(0, 0, 0);
  while (cursor.getTime() < range.until) {
    found.push({ at: cursor.getTime(), tokens: 0 });
    if (range.by === "day") cursor.setDate(cursor.getDate() + 1);
    else cursor.setHours(cursor.getHours() + 1);
  }
  for (const turn of turns) {
    const at = Date.parse(turn.at);
    const slot = found.findLast((item) => item.at <= at);
    if (slot) slot.tokens += tokensOf(turn);
  }
  return found;
}

export interface Pace {
  readonly left: number;
  readonly resetsIn: number | null;
  /** When it runs out at today's speed, only if that comes before the reset. */
  readonly emptyIn: number | null;
}

/** How long a limit lasts if the work goes on as it has since the window opened. */
export function paceOf(
  window: Pick<ServerProviderUsageWindow, "usedPercent" | "resetsAt" | "windowDurationMins">,
  now: number,
): Pace {
  const left = Math.max(0, Math.round(100 - window.usedPercent));
  const resetsIn = window.resetsAt ? Math.max(0, Date.parse(window.resetsAt) - now) : null;
  if (resetsIn === null || !window.windowDurationMins || window.usedPercent <= 0 || left === 0)
    return { left, resetsIn, emptyIn: null };
  const spent = window.windowDurationMins * 60_000 - resetsIn;
  // Too early in a window, one long reply would read as the whole day's speed.
  if (spent < window.windowDurationMins * 60_000 * 0.05) return { left, resetsIn, emptyIn: null };
  const emptyIn = ((100 - window.usedPercent) * spent) / window.usedPercent;
  return { left, resetsIn, emptyIn: emptyIn < resetsIn ? emptyIn : null };
}

export function span(ms: number, arabic: boolean): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const [d, h, m] = arabic ? [" ي", " س", " د"] : ["d", "h", "m"];
  if (days > 0) return hours > 0 ? `${days}${d} ${hours}${h}` : `${days}${d}`;
  if (hours > 0) return rest > 0 ? `${hours}${h} ${rest}${m}` : `${hours}${h}`;
  return `${rest}${m}`;
}
