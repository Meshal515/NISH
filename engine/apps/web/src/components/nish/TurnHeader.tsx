import { useAtomValue } from "@effect/atom-react";
import { ChevronDownIcon } from "lucide-react";
import { use, useState } from "react";

import {
  brandProviderInstanceEntries,
  deriveProviderInstanceEntries,
} from "../../providerInstances";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import type { ChatMessage } from "../../types";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { TimelineRowCtx } from "../chat/timelineRowContext";
import { accountColour } from "./family";
import { useNishPreferences } from "./preferences";
import { useNishText } from "./text";
import { TurnDetails } from "./TurnDetails";

/** Which account and model wrote this reply, so two accounts of one provider never get mixed up. */
export function TurnHeader({ message }: { message: ChatMessage }) {
  const { t: nishText } = useNishText();
  const ctx = use(TimelineRowCtx);
  const { showAvatars } = useNishPreferences();
  const [open, setOpen] = useState(false);
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(ctx.activeThreadEnvironmentId)) ??
    EMPTY_SERVER_PROVIDERS;
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(ctx.activeThreadEnvironmentId));
  const run = ctx.runs.find((candidate) => candidate.id === message.runId);
  if (!run) return null;
  const derived = deriveProviderInstanceEntries(providers);
  const entries = settings ? brandProviderInstanceEntries(derived, settings) : derived;
  const entry = entries.find((candidate) => candidate.instanceId === run.providerInstanceId);
  const provider = providers.find((candidate) => candidate.instanceId === run.providerInstanceId);
  const model = provider?.models.find((candidate) => candidate.slug === run.modelSelection.model);
  const account = entry?.displayName ?? run.providerInstanceId;
  const modelName = model
    ? getTriggerDisplayModelName(model, provider?.driver)
    : run.modelSelection.model;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-nish="turn-header"
        aria-label={`${nishText.details}: ${account}, ${modelName}`}
      >
        {showAvatars && entry ? (
          <span data-nish="avatar model-avatar">
            <ProviderInstanceIcon
              driverKind={entry.driverKind}
              displayName={entry.displayName}
              accentColor={entry.accentColor}
              acpRegistryAgentId={entry.acpRegistryAgentId}
              acpRegistryIconUrl={entry.acpRegistryIconUrl ?? provider?.iconUrl}
              showBadge={false}
              iconClassName="size-4"
            />
          </span>
        ) : null}
        <bdi data-nish="turn-model">{modelName}</bdi>
        <bdi data-nish="turn-account" style={entry ? { color: accountColour(entries, entry) } : undefined}>
          {account}
        </bdi>
        <ChevronDownIcon aria-hidden data-nish="turn-more" />
      </PopoverTrigger>
      <PopoverPopup align="start" className="w-[min(21rem,calc(100vw-1.5rem))]">
        <TurnDetails
          environmentId={ctx.activeThreadEnvironmentId}
          threadRef={ctx.threadRef}
          runId={run.id}
          account={account}
          modelName={modelName}
          modelSlug={run.modelSelection.model}
        />
      </PopoverPopup>
    </Popover>
  );
}
