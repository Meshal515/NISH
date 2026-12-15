import type { ModelSelection, RunId } from "@t3tools/contracts";
import { ArrowRightLeftIcon } from "lucide-react";

import type { ComposerBannerStackItem } from "../chat/ComposerBannerStack";
import { Button } from "../ui/button";
import { isArabic } from "./text";

type Selection = Pick<ModelSelection, "instanceId" | "model">;

/**
 * The model picked for the next message while another is still working, or null when they are the
 * same. The run keeps the model it started with, so the screen must never credit the new one early.
 */
export function pendingModelSwitch(input: {
  readonly running: boolean;
  readonly activeRunId: RunId | null | undefined;
  readonly runs: ReadonlyArray<{ readonly id: RunId; readonly modelSelection: Selection }> | undefined;
  readonly next: Selection | null | undefined;
}): { readonly from: Selection; readonly to: Selection } | null {
  if (!input.running || !input.activeRunId || !input.next) return null;
  const from = input.runs?.find((run) => run.id === input.activeRunId)?.modelSelection;
  if (!from) return null;
  return from.instanceId === input.next.instanceId && from.model === input.next.model
    ? null
    : { from, to: input.next };
}

export function modelSwitchBannerItem(input: {
  readonly fromName: string;
  readonly toName: string;
  readonly canStop: boolean;
  readonly onStop: () => void;
  readonly onKeep: () => void;
}): ComposerBannerStackItem {
  const { fromName, toName } = input;
  return {
    id: "nish-model-switch",
    variant: "info",
    icon: <ArrowRightLeftIcon />,
    title: isArabic ? `‏${fromName} ما زال يعمل` : `${fromName} is still working`,
    description: isArabic
      ? `رسالتك التالية تنتظر حتى ينتهي، ثم يستلم ${toName} ومعه سياق المحادثة.`
      : `Your next message waits for it to finish, then ${toName} takes over with the conversation.`,
    actions: (
      <>
        <Button size="xs" variant="ghost" onClick={input.onKeep}>
          {isArabic ? `ابقَ على ${fromName}` : `Stay on ${fromName}`}
        </Button>
        {input.canStop ? (
          <Button size="xs" variant="outline" onClick={input.onStop}>
            {isArabic ? "أوقفه الآن" : "Stop it now"}
          </Button>
        ) : null}
      </>
    ),
  };
}
