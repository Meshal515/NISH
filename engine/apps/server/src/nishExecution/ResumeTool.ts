// `nish_task_resume_here`: a thread's own delegated task, which ran on another device, continues on this one.
// The rules live in failover.ts; this file reads the facts, asks the ledger for the task, and acts.
import { NodeId, OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as S from "effect/Schema";
import { McpSchema, Tool, Toolkit } from "effect/ai";

import * as Access from "../mcp/McpToolAccess.ts";
import { hiddenFromOutsideClients, McpInvocationContext } from "../mcp/McpInvocationContext.ts";
import { OrchestratorMcpService } from "../mcp/OrchestratorMcpService.ts";
import { assertLiveCaller, readCaller } from "../mcp/threadAccess.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import * as RemoteDelegation from "../peer/RemoteDelegation.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import { decideResume, resumeBrief } from "./failover.ts";
import * as NishExecution from "./NishExecution.ts";

const LEASE_MS = 5 * 60_000;

export const ResumeToolkit = Toolkit.make(
  Tool.make("nish_task_resume_here", {
    description:
      "Continue one of this thread's delegated tasks on this device after the device running it stopped. Refuses while it still runs there. If that device cannot be reached, ask the user whether it is off and pass deviceOffConfirmed only on their answer. Its files there do not come along.",
    parameters: S.Struct({ taskId: NodeId, deviceOffConfirmed: S.optionalKey(S.Boolean) }),
    success: S.String,
    failure: OrchestratorMcpFailure,
    failureMode: "return",
    dependencies: [
      McpInvocationContext,
      ThreadManagementService,
      OrchestratorMcpService,
      RemoteDelegation.RemoteDelegation,
      NishExecution.NishExecution,
      ServerEnvironment.ServerEnvironment,
    ],
  })
    .annotate(Tool.Destructive, false)
    .annotate(McpSchema.EnabledWhen, hiddenFromOutsideClients),
);

const failure = (code: OrchestratorMcpFailure["code"], message: string) =>
  new OrchestratorMcpFailure({ code, message });

const resume = Effect.fn("NishResume.resume")(function* (input: {
  readonly taskId: NodeId;
  readonly deviceOffConfirmed?: boolean;
}) {
  const caller = yield* readCaller();
  yield* assertLiveCaller(caller);
  if (caller.scope.thread === undefined)
    return yield* failure("thread_not_found", "Only a thread can resume its task.");
  const scope = { ...caller.scope, thread: caller.scope.thread };
  const threads = yield* ThreadManagementService;
  const { subagents } = yield* threads
    .getThreadRecords(scope.thread.threadId, ["subagents"], { subagentIds: [input.taskId] })
    .pipe(Effect.mapError(() => failure("orchestration_error", "The task could not be read.")));
  const task = subagents[0];
  if (task === undefined) return yield* failure("task_not_found", "This thread has no such task.");

  const remote = yield* RemoteDelegation.RemoteDelegation;
  const remoteRun = task.remoteChild ? yield* remote.runStatus(scope, task) : null;
  const exec = yield* NishExecution.NishExecution;
  const ledgerId = `task:${task.id}`;
  const recorded = (yield* exec.tasks.pipe(Effect.orDie)).find((t) => t.id === ledgerId);
  const decision = decideResume({
    taskStatus: task.status,
    remote: task.remoteChild !== undefined,
    remoteRun,
    deviceOffConfirmed: input.deviceOffConfirmed === true,
    unknownExternalEffect:
      recorded?.state === "held" ? (recorded.heldReason ?? "an effect outside the device") : null,
  });
  switch (decision.kind) {
    case "still_running":
      return `Still running on ${task.remoteChild?.label}. It stays there; nothing was moved.`;
    case "confirm_device_off":
      return `${task.remoteChild?.label} cannot be reached and may still be working. Ask the user whether it is off; resume only with deviceOffConfirmed on their answer.`;
    case "result_on_its_way":
      return `It completed on ${task.remoteChild?.label}; its result arrives here when that device is reachable. Not run again.`;
    case "finished":
      return "This task already finished.";
    case "not_remote":
      return "This task runs on this device already.";
    case "held_for_person":
      return `Held: ${decision.effect}. Ask the user whether it happened before anything runs again.`;
  }

  yield* exec.enqueue({ id: ledgerId }).pipe(Effect.orDie);
  const here = yield* (yield* ServerEnvironment.ServerEnvironment).getEnvironmentId;
  const claim = yield* exec.claim(ledgerId, here, LEASE_MS).pipe(Effect.orDie);
  if (!claim.ok) return yield* failure("orchestration_error", `Not resumed: ${claim.reason}.`);
  // Stop it there where possible; an unreachable device is the user's confirmed case.
  yield* remote
    .cancel(scope, task, {
      reason: "Resumed on another device",
      clientRequestId: `nish-resume-stop:${task.id}:${claim.value.token}`,
    })
    .pipe(Effect.ignore);
  const orchestrator = yield* OrchestratorMcpService;
  const started = yield* orchestrator.delegateTask(caller.scope, {
    task: resumeBrief({
      prompt: task.prompt,
      fromLabel: task.remoteChild?.label ?? "the other device",
      progress: task.progress ?? null,
      because: decision.because,
    }),
    ...(task.title ? { title: task.title } : {}),
    // Retrying the same resume starts nothing new.
    clientRequestId: `nish-resume:${task.id}:${claim.value.token}`,
  });
  yield* exec.finish(ledgerId, claim.value.token, "done").pipe(Effect.orDie);
  return `Resumed here as task ${started.taskId}.`;
});

export const layer = Access.toLayer(ResumeToolkit, {
  nish_task_resume_here: Access.actsAsCaller((input) => resume(input)),
});
