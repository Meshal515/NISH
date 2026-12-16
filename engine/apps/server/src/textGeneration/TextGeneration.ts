import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import {
  ANTIGRAVITY_DEFAULT_MODEL,
  type ModelSelection,
  type ProjectId,
  type ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ServerProvider,
  type ServerSettings as ServerSettingsValue,
} from "@t3tools/contracts";
import {
  isProviderAvailable,
  isProviderTextGenerationCapable,
  resolveProjectProviderInstanceEnabled,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { exhaustedUsageWindow } from "@t3tools/shared/usageLimits";
import { fallbackTextGenerationModelSelection } from "@t3tools/shared/serverSettings";
import * as ServerSettings from "../serverSettings.ts";
import type { ProviderTextGeneration } from "@t3tools/provider-core/server/textGeneration";
import { TextGenerationError } from "@t3tools/contracts";

import * as ProviderInstallationGate from "../provider/ProviderInstallationGate.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as ThreadTitleLinks from "./ThreadTitleLinks.ts";
import * as TextGenerators from "./TextGenerators.ts";
import * as TextGenerationOperations from "@t3tools/provider-core/server/textGenerationOperations";

export type {
  BranchNameGenerationInput,
  BranchNameGenerationResult,
  CommitMessageGenerationInput,
  CommitMessageGenerationResult,
  PrContentGenerationInput,
  PrContentGenerationResult,
  ReviewGuideGenerationInput,
  ReviewGuideGenerationResult,
  ThreadTitleGenerationInput,
  ThreadTitleGenerationResult,
  TranscriptionPostProcessingInput,
  TranscriptionPostProcessingResult,
} from "@t3tools/provider-core/server/textGeneration";

export class TextGeneration extends Context.Service<TextGeneration, ProviderTextGeneration>()(
  "t3/textGeneration/TextGeneration",
) {}

type TextGenerationOp =
  | "generateCommitMessage"
  | "generatePrContent"
  | "generateBranchName"
  | "generateThreadTitle"
  | "generateReviewGuide"
  | "generateTranscriptionPostProcessing";

const LOW_EFFORT_ORDER = ["none", "minimal", "off", "low"] as const;
const LIGHTWEIGHT_MODEL_PATTERNS: ReadonlyArray<RegExp> = [
  /^gemini-4-hydrogen$/i,
  /hydrogen/i,
  /flash[-_]?lite/i,
  /haiku/i,
  /gpt-6-luna/i,
  /\bluna\b/i,
  /\bnano\b/i,
  /\bmini\b/i,
  /flash/i,
];

function isLightweightModelSlug(slug: string): boolean {
  if (/orchestrator/i.test(slug)) return false;
  return LIGHTWEIGHT_MODEL_PATTERNS.some((pattern) => pattern.test(slug));
}

function modelOptionDescriptors(
  provider: ServerProvider,
  modelSlug: string,
): ReadonlyArray<ProviderOptionDescriptor> {
  const model = provider.models.find((candidate) => candidate.slug === modelSlug);
  return model?.capabilities?.optionDescriptors ?? [];
}

function lowestEffortOption(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
): { readonly id: string; readonly value: string } | null {
  const option = descriptors.find(
    (descriptor) =>
      descriptor.type === "select" &&
      (descriptor.role === "reasoning" ||
        descriptor.id === "thinking_level" ||
        descriptor.id === "effort" ||
        descriptor.id === "reasoningEffort"),
  );
  if (!option || option.type !== "select" || option.options.length === 0) return null;
  for (const preferred of LOW_EFFORT_ORDER) {
    const match = option.options.find((choice) => choice.id.toLowerCase() === preferred);
    if (match) return { id: option.id, value: match.id };
  }
  const nonHeavy = option.options.find(
    (choice) => !/high|xhigh|extra|max/i.test(choice.id),
  );
  return nonHeavy ? { id: option.id, value: nonHeavy.id } : null;
}

/**
 * Keeps background helpers (auto-titling & translation/cleanup) on the provider's lightest
 * available model and lowest thinking effort so flagship models (e.g. Neon Extra / Opus) never
 * burn expensive tokens on tiny background tasks.
 */
function preferLightweightBackgroundSelection(
  operation: TextGenerationOp,
  selection: ModelSelection,
  provider: ServerProvider | undefined,
  now: number,
): ModelSelection {
  if (
    provider === undefined ||
    (operation !== "generateThreadTitle" && operation !== "generateTranscriptionPostProcessing")
  ) {
    return selection;
  }
  let nextModel = selection.model;
  if (nextModel === ANTIGRAVITY_DEFAULT_MODEL || !isLightweightModelSlug(nextModel)) {
    const eligible = provider.models.filter(
      (candidate) =>
        candidate.supportsTextGeneration !== false &&
        !/orchestrator/i.test(candidate.slug) &&
        !exhaustedUsageWindow(provider, now, candidate.slug),
    );
    for (const pattern of LIGHTWEIGHT_MODEL_PATTERNS) {
      const found = eligible.find((candidate) => pattern.test(candidate.slug));
      if (found) {
        nextModel = found.slug;
        break;
      }
    }
  }
  const effort = lowestEffortOption(modelOptionDescriptors(provider, nextModel));
  if (nextModel === selection.model && effort === null) return selection;
  const remainingOptions = (selection.options ?? []).filter(
    (option) =>
      effort === null ||
      (option.id !== effort.id &&
        option.id !== "thinking_level" &&
        option.id !== "effort" &&
        option.id !== "reasoningEffort"),
  );
  const nextOptions = effort ? [...remainingOptions, effort] : remainingOptions;
  const { options: _previousOptions, ...restSelection } = selection;
  return nextOptions.length > 0
    ? { ...restSelection, model: nextModel, options: nextOptions }
    : { ...restSelection, model: nextModel };
}

const resolveInstance = (
  registry: ProviderInstanceRegistry.ProviderInstanceRegistry["Service"],
  operation: TextGenerationOp,
  instanceId: ProviderInstanceId,
): Effect.Effect<ProviderInstance["textGeneration"], TextGenerationError> =>
  registry.getInstance(instanceId).pipe(
    Effect.flatMap((instance) =>
      instance
        ? Effect.succeed(instance.textGeneration)
        : Effect.fail(
            new TextGenerationError({
              operation,
              detail: `No provider instance registered for id '${instanceId}'.`,
            }),
          ),
    ),
  );

/** @public */
export const make = Effect.gen(function* () {
  const registry = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const sourceControl = yield* SourceControlProviderRegistry.SourceControlProviderRegistry;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const installationGate = yield* ProviderInstallationGate.ProviderInstallationGate;
  const textGenerators = yield* TextGenerators.TextGenerators;
  const generate = Effect.fn("TextGeneration.generate")(function* <A>(
    operation: TextGenerationOp,
    selection: ModelSelection,
    projectId: ProjectId | null | undefined,
    invoke: (
      service: ProviderTextGeneration,
      modelSelection: ModelSelection,
    ) => Effect.Effect<A, TextGenerationError>,
  ) {
    const textGenerator = yield* textGenerators.runner(selection.instanceId);
    const rejectedId = selection.instanceId;
    if (textGenerator !== undefined && operation !== "generateReviewGuide") {
      return yield* invoke(
        TextGenerationOperations.fromRunner("TextGenerator", textGenerator),
        selection,
      );
    }
    const instances = yield* registry.listInstances;
    const snapshots = yield* Effect.forEach(instances, (instance) => instance.snapshot.getSnapshot);
    const investigates = (instanceId: string) =>
      instances.some(
        (instance) => instance.instanceId === instanceId && instance.investigatesCheckout === true,
      );
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    const selected = snapshots.find((provider) => provider.instanceId === selection.instanceId);
    const selectedDisabled = selected?.enabled === false;
    // A review guide reaches a text generator or non-investigating agent only through a fallback.
    const cannotInvestigate =
      operation === "generateReviewGuide" &&
      (textGenerator !== undefined ||
        (selected !== undefined && !investigates(selected.instanceId)));
    // Only a failed probe counts: a pending one is also not installed yet.
    const unusable =
      cannotInvestigate ||
      selectedDisabled ||
      (selected?.enabled === true &&
        (!isProviderTextGenerationCapable(selected) ||
          selected.models.find((model) => model.slug === selection.model)
            ?.supportsTextGeneration === false ||
          (selected.status === "error" &&
            (!selected.installed || selected.auth.status === "unauthenticated"))));
    const readFallbackSettings = () =>
      serverSettings.getSettings.pipe(
        Effect.mapError(
          (cause) =>
            new TextGenerationError({
              operation,
              detail: "Could not read fallback model settings.",
              cause,
            }),
        ),
      );
    const pickFallback = (
      settings: ServerSettingsValue,
      excludedInstances: ReadonlySet<ProviderInstanceId>,
      excludedSelections: ReadonlySet<string>,
      rejectedModel: { instanceId: ProviderInstanceId; model: string },
      allowSameInstanceOtherModel: boolean,
    ) => {
      const find = (sameInstance: boolean) =>
        fallbackTextGenerationModelSelection(
          settings.providerInstances,
          (instanceId, _driver, model) => {
            const provider = snapshots.find((candidate) => candidate.instanceId === instanceId);
            const key = `${instanceId}:${model}`;
            return (
              !excludedSelections.has(key) &&
              (sameInstance
                ? instanceId === rejectedModel.instanceId && model !== rejectedModel.model
                : !excludedInstances.has(instanceId)) &&
              provider?.enabled === true &&
              resolveProjectProviderInstanceEnabled(settings, projectId ?? null, instanceId) &&
              provider.installed &&
              provider.auth.status !== "unauthenticated" &&
              provider.status !== "error" &&
              isProviderAvailable(provider) &&
              isProviderTextGenerationCapable(provider) &&
              provider.models.find((candidate) => candidate.slug === model)
                ?.supportsTextGeneration !== false &&
              (operation !== "generateReviewGuide" || investigates(instanceId)) &&
              !exhaustedUsageWindow(provider, now, model)
            );
          },
          { defaultModelSelection: settings.defaultModelSelection },
        );
      const findSameInstanceCatalogModel = (): ModelSelection | undefined => {
        const provider = snapshots.find(
          (candidate) => candidate.instanceId === rejectedModel.instanceId,
        );
        if (
          !provider ||
          provider.enabled !== true ||
          !resolveProjectProviderInstanceEnabled(settings, projectId ?? null, provider.instanceId) ||
          !provider.installed ||
          provider.auth.status === "unauthenticated" ||
          provider.status === "error" ||
          !isProviderAvailable(provider) ||
          !isProviderTextGenerationCapable(provider) ||
          (operation === "generateReviewGuide" && !investigates(provider.instanceId))
        ) {
          return undefined;
        }
        const alternative = provider.models.find(
          (candidate) =>
            candidate.slug !== rejectedModel.model &&
            !excludedSelections.has(`${provider.instanceId}:${candidate.slug}`) &&
            candidate.supportsTextGeneration !== false &&
            !exhaustedUsageWindow(provider, now, candidate.slug),
        );
        return alternative
          ? { instanceId: provider.instanceId, model: alternative.slug }
          : undefined;
      };
      return (
        find(false) ??
        (allowSameInstanceOtherModel ? (find(true) ?? findSameInstanceCatalogModel()) : undefined)
      );
    };
    if (unusable || exhaustedUsageWindow(selected, now, selection.model)) {
      const settings = yield* readFallbackSettings();
      // Another instance first; the rejected instance's other models only when none qualifies.
      selection =
        pickFallback(
          settings,
          new Set([selection.instanceId]),
          new Set([`${selection.instanceId}:${selection.model}`]),
          selection,
          true,
        ) ?? selection;
    }
    if (cannotInvestigate && selection.instanceId === rejectedId) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "Review guides need a coding agent that can read the checkout. None is ready. Pick Codex or Claude as the review guide model in Settings → Source control & issues.",
      });
    }
    if (selectedDisabled && selection.instanceId === selected.instanceId) {
      return yield* new TextGenerationError({
        operation,
        detail:
          "No text generation provider is available. Enable a provider that can generate text in Settings → Providers.",
      });
    }
    const runWithSelection = (target: ModelSelection) => {
      const provider = snapshots.find((candidate) => candidate.instanceId === target.instanceId);
      const optimized = preferLightweightBackgroundSelection(operation, target, provider, now);
      return installationGate.execute(
        optimized.instanceId,
        resolveInstance(registry, operation, optimized.instanceId).pipe(
          Effect.flatMap((service) => invoke(service, optimized)),
        ),
      );
    };
    const triedInstances = new Set<ProviderInstanceId>([selection.instanceId]);
    const triedSelections = new Set<string>([`${selection.instanceId}:${selection.model}`]);
    const maxFallbacks = Math.min(Math.max(snapshots.length + 1, 3), 6);
    let current = selection;
    for (let attempt = 0; attempt < maxFallbacks; attempt++) {
      const outcome = yield* Effect.result(runWithSelection(current));
      if (outcome._tag === "Success") return outcome.success;
      const error = outcome.failure;
      // If the chosen provider hit a runtime usage limit / quota / auth / execution failure,
      // automatically fall back to another ready provider (or another model on the same instance)
      // instead of failing dictation cleanup.
      const recoverable =
        operation === "generateTranscriptionPostProcessing" ||
        /usage limit|rate limit|quota|429|overloaded|unauthorized|not authenticated/i.test(
          error.detail,
        );
      if (!recoverable) return yield* Effect.fail(error);
      const settings = yield* Effect.option(readFallbackSettings());
      if (settings._tag === "None") return yield* Effect.fail(error);
      const next = pickFallback(settings.value, triedInstances, triedSelections, current, true);
      if (!next) return yield* Effect.fail(error);
      triedInstances.add(next.instanceId);
      triedSelections.add(`${next.instanceId}:${next.model}`);
      current = next;
    }
    return yield* runWithSelection(current);
  });
  return TextGeneration.of({
    generateCommitMessage: Effect.fn("TextGeneration.generateCommitMessage")(function (input) {
      return generate(
        "generateCommitMessage",
        input.modelSelection,
        input.projectId,
        (service, modelSelection) => service.generateCommitMessage({ ...input, modelSelection }),
      );
    }),
    generatePrContent: Effect.fn("TextGeneration.generatePrContent")(function (input) {
      return generate(
        "generatePrContent",
        input.modelSelection,
        input.projectId,
        (service, modelSelection) => service.generatePrContent({ ...input, modelSelection }),
      );
    }),
    generateBranchName: Effect.fn("TextGeneration.generateBranchName")(function (input) {
      return generate(
        "generateBranchName",
        input.modelSelection,
        input.projectId,
        (service, modelSelection) => service.generateBranchName({ ...input, modelSelection }),
      );
    }),
    generateReviewGuide: Effect.fn("TextGeneration.generateReviewGuide")(function (input) {
      return generate(
        "generateReviewGuide",
        input.modelSelection,
        input.projectId,
        (service, modelSelection) => service.generateReviewGuide({ ...input, modelSelection }),
      );
    }),
    generateTranscriptionPostProcessing: Effect.fn(
      "TextGeneration.generateTranscriptionPostProcessing",
    )(function (input) {
      return generate(
        "generateTranscriptionPostProcessing",
        input.modelSelection,
        null,
        (service, modelSelection) =>
          service.generateTranscriptionPostProcessing({ ...input, modelSelection }),
      );
    }),
    generateThreadTitle: Effect.fn("TextGeneration.generateThreadTitle")(function (input) {
      return generate(
        "generateThreadTitle",
        input.modelSelection,
        input.projectId,
        (textGeneration, modelSelection) =>
          Effect.gen(function* () {
            const linkedContext =
              input.linkedContext ??
              (yield* ThreadTitleLinks.resolveThreadTitleLinks(input).pipe(
                Effect.provideService(
                  SourceControlProviderRegistry.SourceControlProviderRegistry,
                  sourceControl,
                ),
              ));
            return yield* textGeneration.generateThreadTitle({
              ...input,
              linkedContext,
              modelSelection,
            });
          }),
      );
    }),
  });
});

export const layer = Layer.effect(TextGeneration, make).pipe(
  Layer.provideMerge(TextGenerators.layer),
);
