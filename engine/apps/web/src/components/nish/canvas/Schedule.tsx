import { useState } from "react";
import { canvasCheckInCommand, type AgentRecord } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { ScheduledTaskEditorDialog } from "../../settings/ScheduledTasksSettings";
import { SettingsScopeProvider } from "../../settings/SettingsScopeContext";
import { tr, uid } from "./client";

export default function Schedule({
  thread,
  agent,
  board,
  projectId,
  close,
}: {
  thread: EnvironmentThreadShell;
  agent: AgentRecord;
  board: string;
  projectId: string;
  close: () => void;
}) {
  const [commandId] = useState(() => canvasCheckInCommand(projectId, uid()));
  const prompt = tr(
    "راجع تقدّم المهام المفتوحة في هذا المشروع، وأبلغني بأي عائق أو قرار مطلوب. لا تكرر عملًا منجزًا. لا تعدّل الملفات ولا تفوّض عملًا جديدًا في هذه المتابعة.",
    "Review open tasks for this project and report blockers or decisions needed. Do not repeat completed work, modify files or delegate new work in this check-in.",
  );
  return (
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <ScheduledTaskEditorDialog
        initialEnvironmentId={thread.environmentId}
        createCommandId={commandId}
        task={null}
        onClose={close}
        template={{
          projectId: thread.projectId,
          threadId: thread.id,
          threadMode: "continue",
          title: board + " · " + agent.name,
          prompt:
            agent.briefAccess !== false
              ? tr(
                  "اقرأ t3_canvas_brief أولًا. إذا تعذّر ذلك فتوقّف. ",
                  "Check t3_canvas_brief first. Stop if unavailable. ",
                ) + prompt
              : prompt,
          modelSelection: thread.modelSelection,
          runtimeMode: thread.runtimeMode,
          interactionMode: thread.interactionMode,
          workspaceMode: thread.worktreePath ? "existing_worktree" : "root",
          existingWorktreePath: thread.worktreePath ?? "",
          enabled: false,
          scheduleMode: "interval",
          intervalMinutes: "60",
        }}
      />
    </SettingsScopeProvider>
  );
}
