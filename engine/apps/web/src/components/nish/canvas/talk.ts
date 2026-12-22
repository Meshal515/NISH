import type { AgentRecord, CanvasRestore, EnvironmentId } from "@t3tools/contracts";

import { useEnvironmentSettings } from "../../../hooks/useSettings";
import { newMessageId } from "../../../lib/utils";
import { useThreadShells } from "../../../state/entities";
import { threadEnvironment } from "../../../state/threads";
import { useOrchestrationCommand } from "../../../state/use-orchestration-command";
import { tr } from "./client";

type Listener = Pick<AgentRecord, "threadId" | "environmentId">;

/** Says something to a member in its own chat. A busy member reads it after what it is doing now. */
export function useTalk(environmentId: EnvironmentId) {
  const start = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const settings = useEnvironmentSettings(environmentId);
  const threads = useThreadShells();
  return async (agent: Listener, text: string): Promise<boolean> => {
    const thread = threads.find(
      (t) => t.id === agent.threadId && t.environmentId === agent.environmentId,
    );
    try {
      const sent = await start({
        environmentId: agent.environmentId,
        input: {
          threadId: agent.threadId,
          message: { messageId: newMessageId(), role: "user", text, attachments: [] },
          runtimeMode: thread?.runtimeMode ?? settings.defaultRuntimeMode,
          interactionMode: thread?.interactionMode ?? "default",
          dispatchMode: "queue",
        },
      });
      return sent._tag === "Success";
    } catch {
      return false;
    }
  };
}

/** What a new member hears first, so it looks around and speaks before anyone has to ask. */
export function welcome(record: CanvasRestore) {
  if (!record.project.shared.goal && !record.tasks.length)
    return record.agents.length > 1
      ? tr(
          "انضممت إلى هذه اللوحة. عرّف بنفسك في سطر، وقل ما الذي تجيده لهذا الفريق.",
          "You joined this board. Introduce yourself in one line and say what you are good at for this team.",
        )
      : tr(
          "انضممت إلى هذه اللوحة. عرّف بنفسك باختصار، واسألني عمّا نبني.",
          "You joined this board. Introduce yourself briefly and ask me what we are building.",
        );
  return tr(
    "انضممت إلى هذه اللوحة. اقرأ هدفها ومهامها، ثم قل باختصار ما الذي تقترح أن تتولاه. انتظر ردي قبل البدء.",
    "You joined this board. Read its goal and tasks, then say briefly what you would take on. Wait for my answer before starting.",
  );
}
