import {
  ProviderInstanceId,
  type ModelSelection,
  type ServerProvider,
  type ServerProviderModel,
} from "@t3tools/contracts";

/**
 * What the circle's picker offers, beside the logo: the person's own accounts that can answer now, the models each
 * one has, and how hard a model thinks. Nothing here is written by hand; it is what the engine offers in the chat.
 */
export interface OrbChoices {
  readonly accounts: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly driver: string;
    readonly color: string | null;
    readonly models: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly efforts: ReadonlyArray<{ readonly id: string; readonly name: string }>;
      readonly effort: string | null;
    }>;
  }>;
}

export interface OrbChoice {
  readonly account: string;
  readonly model: string;
  readonly effort?: string | undefined;
}

const EFFORT = new Set(["effort", "reasoningEffort", "reasoning_effort", "thinkingLevel"]);

const effortOf = (model: ServerProviderModel) => {
  for (const option of model.capabilities?.optionDescriptors ?? [])
    if (option.type === "select" && (option.role === "reasoning" || EFFORT.has(option.id)))
      return option;
  return null;
};

const usable = (provider: ServerProvider) =>
  provider.enabled && provider.installed && provider.auth.status !== "unauthenticated";

export const orbChoices = (providers: ReadonlyArray<ServerProvider>): OrbChoices => ({
  accounts: providers
    .filter((provider) => usable(provider) && provider.models.length > 0)
    .map((provider) => ({
      id: provider.instanceId,
      name: provider.displayName ?? provider.driver,
      driver: provider.driver,
      color: provider.accentColor ?? null,
      models: provider.models
        .filter((model) => model.isLegacy !== true)
        .map((model) => {
          const effort = effortOf(model);
          return {
            id: model.slug,
            name: model.shortName ?? model.name,
            efforts: effort?.options.map(({ id, label }) => ({ id, name: label })) ?? [],
            effort:
              effort?.currentValue ??
              effort?.options.find((option) => option.isDefault)?.id ??
              null,
          };
        }),
    })),
});

/**
 * The person's choice as the engine takes it, or null when it no longer exists. Other options they set for the same
 * model stay as they were.
 */
export const orbSelection = (
  providers: ReadonlyArray<ServerProvider>,
  choice: OrbChoice,
  current: ModelSelection | null,
): ModelSelection | null => {
  const provider = providers.find((item) => item.instanceId === choice.account && usable(item));
  const model = provider?.models.find((item) => item.slug === choice.model);
  if (!provider || !model) return null;
  const effort = effortOf(model);
  const wanted = choice.effort;
  if (wanted !== undefined && !effort?.options.some((option) => option.id === wanted)) return null;
  const kept =
    current?.instanceId === choice.account && current.model === choice.model
      ? (current.options ?? []).filter((option) => wanted === undefined || option.id !== effort?.id)
      : [];
  const options =
    wanted !== undefined && effort ? [...kept, { id: effort.id, value: wanted }] : [...kept];
  return {
    instanceId: ProviderInstanceId.make(choice.account),
    model: choice.model,
    ...(options.length > 0 ? { options } : {}),
  };
};
