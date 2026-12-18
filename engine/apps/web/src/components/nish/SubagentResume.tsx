import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  canResumeThread,
  deriveResumableRunId,
  deriveThreadStructureRuntime,
} from "@t3tools/client-runtime/state/thread-execution";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { PlayIcon } from "lucide-react";
import { useState } from "react";

import { newMessageId } from "../../lib/utils";
import { useQuietThreadProjection } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { nishText } from "./text";

/**
 * Play on a stopped agent: it carries on from where Stop left it, the same continue the chat's own
 * Resume sends. Nothing shows while it runs or once it can no longer resume.
 */
export function NishSubagentResume(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly title: string;
}) {
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  const projection = useQuietThreadProjection(ref)?.projection ?? null;
  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const startTurn = useAtomCommand(threadEnvironment.startTurn);
  const [starting, setStarting] = useState(false);
  if (projection === null || !canOperate) return null;
  const runId = deriveResumableRunId(projection, deriveThreadStructureRuntime(projection));
  if (runId === null || !canResumeThread(projection, runId, false)) return null;
  const start = async () => {
    setStarting(true);
    await startTurn({
      environmentId: props.environmentId,
      input: {
        threadId: props.threadId,
        manualContinuationOfRunId: runId,
        message: { messageId: newMessageId(), role: "user", text: "", attachments: [] },
        runtimeMode: projection.thread.runtimeMode,
        interactionMode: projection.thread.interactionMode,
        dispatchMode: "start",
      },
    });
    setStarting(false);
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            data-subagent-action="resume"
            variant="ghost"
            size="icon-micro"
            aria-label={`${nishText.resume}: ${props.title}`}
            disabled={starting}
            onClick={(event) => {
              event.stopPropagation();
              void start();
            }}
            className="relative"
          >
            {starting ? (
              <Spinner size="xs" />
            ) : (
              <PlayIcon aria-hidden data-nish-swap="" className="size-3 fill-current" />
            )}
          </Button>
        }
      />
      <TooltipPopup side="top">{nishText.resume}</TooltipPopup>
    </Tooltip>
  );
}
