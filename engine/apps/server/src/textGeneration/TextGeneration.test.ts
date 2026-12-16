import { it } from "@effect/vitest";
import {
  ANTIGRAVITY_DEFAULT_MODEL,
  type ModelSelection,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  TextGenerationError,
} from "@t3tools/contracts";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import type {
  TranscriptionPostProcessingInput,
  TranscriptionPostProcessingResult,
} from "@t3tools/provider-core/server/textGeneration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { describe, expect } from "vite-plus/test";

import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as TextGeneration from "./TextGeneration.ts";
import * as TextGenerators from "./TextGenerators.ts";

function makeSnapshot(input: {
  instanceId: ProviderInstanceId;
  driver: ProviderDriverKind;
  models: Array<string>;
}): ServerProvider {
  return {
    provider: input.driver,
    driver: input.driver,
    instanceId: input.instanceId,
    displayName: input.instanceId,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    capabilities: {
      supportsTextGeneration: true,
    },
    models: input.models.map((slug) => ({
      slug,
      name: slug,
      isCustom: false,
      supportsTextGeneration: true,
    })),
  } as unknown as ServerProvider;
}

interface FakeEntry {
  readonly driver: ProviderDriverKind;
  readonly instance: ProviderInstance;
}

function makeFakeInstance(input: {
  instanceId: ProviderInstanceId;
  driver: ProviderDriverKind;
  models: Array<string>;
  onPostProcess: (
    modelSelection: ModelSelection,
  ) => Effect.Effect<TranscriptionPostProcessingResult, TextGenerationError>;
}): FakeEntry {
  const snapshot = makeSnapshot(input);
  const instance = {
    instanceId: input.instanceId,
    snapshot: { getSnapshot: Effect.succeed(snapshot) },
    textGeneration: {
      generateTranscriptionPostProcessing: (req: TranscriptionPostProcessingInput) =>
        input.onPostProcess(req.modelSelection),
    },
  } as unknown as ProviderInstance;
  return { driver: input.driver, instance };
}

function makeTestLayer(entries: ReadonlyArray<FakeEntry>) {
  const instances = entries.map((entry) => entry.instance);
  const byId = new Map(instances.map((inst) => [inst.instanceId, inst]));
  const providerInstances = Object.fromEntries(
    entries.map((entry) => [entry.instance.instanceId, { driver: entry.driver, enabled: true }]),
  );
  const registryLayer = Layer.succeed(ProviderInstanceRegistry.ProviderInstanceRegistry, {
    listInstances: Effect.succeed(instances),
    getInstance: (id: ProviderInstanceId) => Effect.succeed(byId.get(id)),
  } as unknown as ProviderInstanceRegistry.ProviderInstanceRegistry["Service"]);
  const gateLayer = Layer.succeed(ProviderInstallationGate.ProviderInstallationGate, {
    execute: (_id: ProviderInstanceId, effect: Effect.Effect<unknown, unknown>) => effect,
  } as unknown as ProviderInstallationGate.ProviderInstallationGate["Service"]);
  const sourceControlLayer = Layer.succeed(
    SourceControlProviderRegistry.SourceControlProviderRegistry,
    {} as unknown as SourceControlProviderRegistry.SourceControlProviderRegistry["Service"],
  );
  const textGeneratorsLayer = Layer.succeed(TextGenerators.TextGenerators, {
    runner: () => Effect.succeed(undefined),
  } as unknown as TextGenerators.TextGenerators["Service"]);

  return Layer.effect(TextGeneration.TextGeneration, TextGeneration.make).pipe(
    Layer.provide(
      Layer.mergeAll(
        registryLayer,
        gateLayer,
        sourceControlLayer,
        textGeneratorsLayer,
        ServerSettings.layerTest({ providerInstances }),
      ),
    ),
  );
}

describe("TextGeneration runtime fallback", () => {
  it.effect(
    "falls back to the next ready provider when dictation cleanup hits a runtime usage limit",
    () =>
      Effect.gen(function* () {
        const calls: Array<string> = [];
        const codexId = ProviderInstanceId.make("codex");
        const claudeId = ProviderInstanceId.make("claudeAgent");
        const antigravityId = ProviderInstanceId.make("antigravity");

        const entries = [
          makeFakeInstance({
            instanceId: codexId,
            driver: ProviderDriverKind.make("codex"),
            models: ["gpt-6-luna"],
            onPostProcess: ({ model }) => {
              calls.push(`codex:${model}`);
              return Effect.fail(
                new TextGenerationError({
                  operation: "generateTranscriptionPostProcessing",
                  detail: "ERROR: You’ve hit your usage limit.",
                }),
              );
            },
          }),
          makeFakeInstance({
            instanceId: claudeId,
            driver: ProviderDriverKind.make("claudeAgent"),
            models: ["claude-haiku-5-5"],
            onPostProcess: ({ model }) => {
              calls.push(`claudeAgent:${model}`);
              return Effect.fail(
                new TextGenerationError({
                  operation: "generateTranscriptionPostProcessing",
                  detail: "429 rate limit exceeded",
                }),
              );
            },
          }),
          makeFakeInstance({
            instanceId: antigravityId,
            driver: ProviderDriverKind.make("antigravity"),
            models: [ANTIGRAVITY_DEFAULT_MODEL],
            onPostProcess: ({ model }) => {
              calls.push(`antigravity:${model}`);
              return Effect.succeed({ transcription: "النص المصحح بنجاح." });
            },
          }),
        ];

        const result = yield* Effect.gen(function* () {
          const tg = yield* TextGeneration.TextGeneration;
          return yield* tg.generateTranscriptionPostProcessing({
            cwd: "/tmp",
            prompt: "النص المصحح بنجاح",
            modelSelection: { instanceId: codexId, model: "gpt-6-luna" },
          });
        }).pipe(Effect.provide(makeTestLayer(entries)));

        expect(result.transcription).toBe("النص المصحح بنجاح.");
        expect(calls).toEqual([
          "codex:gpt-6-luna",
          "claudeAgent:claude-haiku-5-5",
          `antigravity:${ANTIGRAVITY_DEFAULT_MODEL}`,
        ]);
      }),
  );
});
