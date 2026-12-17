import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { createEnvironmentRpcQueryAtomFamily } from "@t3tools/client-runtime/state/runtime";
import {
  type EnvironmentId,
  type NishLedgerFile,
  type NishLedgerTurn,
  type ProjectId,
  type ThreadId,
  WS_METHODS,
} from "@t3tools/contracts";

import { AsyncResult, Atom } from "effect/reactivity";
import { useContext } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";

const ledger = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "nish:ledger",
  tag: WS_METHODS.nishLedger,
  staleTimeMs: 5_000,
  idleTtlMs: 5 * 60_000,
});


export type PlacedFile = NishLedgerFile & { readonly environmentId: EnvironmentId };

const filesOf = Atom.family((key: string) => {
  const { environments, scope } = JSON.parse(key) as {
    environments: EnvironmentId[];
    scope: { projectId?: ProjectId; threadId?: ThreadId };
  };
  const sources = environments.map((environmentId) => ({
    environmentId,
    atom: ledger({ environmentId, input: { type: "files", ...scope } }),
  }));
  return {
    sources,
    all: Atom.make((get) => {
      const files: PlacedFile[] = [];
      let answered = 0;
      let failed = 0;
      for (const { environmentId, atom } of sources) {
        const result = get(atom);
        const value = AsyncResult.getOrElse(result, () => null);
        if (value?.type === "files") {
          answered += 1;
          for (const file of value.files) files.push({ ...file, environmentId });
        } else if (result._tag === "Failure") failed += 1;
      }
      files.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
      return { files, ready: sources.length > 0 && answered + failed > 0, failed: failed > 0 && answered === 0 };
    }),
  };
});

/** Files the chats wrote, handed over or were sent, on one device or on every connected one. */
export function useLedgerFiles(
  environments: ReadonlyArray<EnvironmentId>,
  scope: { readonly projectId?: ProjectId | undefined; readonly threadId?: ThreadId | undefined } = {},
) {
  const { sources, all } = filesOf(
    JSON.stringify({
      environments,
      scope: {
        ...(scope.projectId ? { projectId: scope.projectId } : {}),
        ...(scope.threadId ? { threadId: scope.threadId } : {}),
      },
    }),
  );
  const registry = useContext(RegistryContext);
  return {
    ...useAtomValue(all),
    refresh: () => {
      for (const source of sources) registry.refresh(source.atom);
    },
  };
}

export type PlacedTurn = NishLedgerTurn & { readonly environmentId: EnvironmentId };

const turnsOf = Atom.family((key: string) => {
  const { environments, since, until } = JSON.parse(key) as {
    environments: EnvironmentId[];
    since: string;
    until: string;
  };
  const sources = environments.map((environmentId) => ({
    environmentId,
    atom: ledger({ environmentId, input: { type: "usage", since, until } }),
  }));
  return {
    sources,
    all: Atom.make((get) => {
      const turns: PlacedTurn[] = [];
      let answered = 0;
      let failed = 0;
      for (const { environmentId, atom } of sources) {
        const result = get(atom);
        const value = AsyncResult.getOrElse(result, () => null);
        if (value?.type === "usage") {
          answered += 1;
          for (const turn of value.turns) turns.push({ ...turn, environmentId });
        } else if (result._tag === "Failure") failed += 1;
      }
      return { turns, ready: sources.length > 0 && answered + failed > 0, failed: failed > 0 && answered === 0 };
    }),
  };
});

/** What every reply in a time range used, on every connected device. */
export function useLedgerTurns(
  environments: ReadonlyArray<EnvironmentId>,
  range: { readonly since: string; readonly until: string },
) {
  const { sources, all } = turnsOf(JSON.stringify({ environments, ...range }));
  const registry = useContext(RegistryContext);
  return {
    ...useAtomValue(all),
    refresh: () => {
      for (const source of sources) registry.refresh(source.atom);
    },
  };
}

const price = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "nish:token-price",
  tag: WS_METHODS.serverPriceTurnUsage,
  staleTimeMs: 60 * 60_000,
  idleTtlMs: 60 * 60_000,
});
const MILLION = 1_000_000;
const PARTS = [
  ["input", { inputTokens: MILLION, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 0 }],
  ["cached", { inputTokens: MILLION, cachedInputTokens: MILLION, cacheCreationTokens: 0, outputTokens: 0 }],
  ["written", { inputTokens: MILLION, cachedInputTokens: 0, cacheCreationTokens: MILLION, outputTokens: 0 }],
  ["output", { inputTokens: 0, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: MILLION }],
] as const;

export interface ModelRate {
  readonly input: number;
  readonly cached: number;
  readonly written: number;
  readonly output: number;
}

const ratesOf = Atom.family((key: string) => {
  const { environmentId, models } = JSON.parse(key) as { environmentId: EnvironmentId | null; models: string[] };
  return Atom.make((get) => {
    const rates = new Map<string, ModelRate>();
    if (environmentId === null) return rates;
    for (const model of models) {
      const rate: Record<string, number> = {};
      for (const [part, tokens] of PARTS) {
        const answer = AsyncResult.getOrElse(get(price({ environmentId, input: { model, ...tokens } })), () => null);
        if (answer?.costUsd != null) rate[part] = answer.costUsd / MILLION;
      }
      if (Object.keys(rate).length === PARTS.length) rates.set(model, rate as unknown as ModelRate);
    }
    return rates;
  });
});

/** Dollars per token at each model's API price, for the models that have one. */
export const useModelRates = (environmentId: EnvironmentId | null, models: ReadonlyArray<string>) =>
  useAtomValue(ratesOf(JSON.stringify({ environmentId, models: [...models].toSorted() })));
