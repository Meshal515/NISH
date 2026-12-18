// When work delegated to another device may resume here (docs/nish/PAIRING.md). The user's rules:
// - A dropped connection is not a stopped device: if the other side still runs the task, it keeps it.
// - If whether it stopped cannot be confirmed, the task waits; it never runs twice by guesswork.
// - An external effect with an unknown outcome waits for a person.
// - Only what this device can see comes along: the other side's files and checkpoints stay there.
import type { OrchestrationV2RunStatus } from "@t3tools/contracts";

type TaskStatus =
  | "pending"
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted"
  | "idle";

export type ResumeDecision =
  | { readonly kind: "resume"; readonly because: "stopped_there" | "device_off_confirmed" }
  | { readonly kind: "still_running" }
  | { readonly kind: "confirm_device_off" }
  | { readonly kind: "result_on_its_way" }
  | { readonly kind: "finished" }
  | { readonly kind: "not_remote" }
  | { readonly kind: "held_for_person"; readonly effect: string };

const ACTIVE: ReadonlySet<OrchestrationV2RunStatus> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);
const STOPPED: ReadonlySet<OrchestrationV2RunStatus> = new Set([
  "interrupted",
  "failed",
  "cancelled",
  "rolled_back",
]);

export function decideResume(input: {
  readonly taskStatus: TaskStatus;
  readonly remote: boolean;
  /** The run there, or null when the other device cannot be reached. */
  readonly remoteRun: OrchestrationV2RunStatus | null;
  /** The person said the other device is off or gone. Never inferred from silence. */
  readonly deviceOffConfirmed: boolean;
  readonly unknownExternalEffect: string | null;
}): ResumeDecision {
  if (input.taskStatus === "completed" || input.taskStatus === "cancelled")
    return { kind: "finished" };
  if (!input.remote) return { kind: "not_remote" };
  if (input.unknownExternalEffect)
    return { kind: "held_for_person", effect: input.unknownExternalEffect };
  if (input.remoteRun === null) {
    return input.deviceOffConfirmed
      ? { kind: "resume", because: "device_off_confirmed" }
      : { kind: "confirm_device_off" };
  }
  if (ACTIVE.has(input.remoteRun)) return { kind: "still_running" };
  if (input.remoteRun === "completed") return { kind: "result_on_its_way" };
  if (STOPPED.has(input.remoteRun)) return { kind: "resume", because: "stopped_there" };
  return { kind: "confirm_device_off" };
}

/** The brief the resumed task starts from: the original ask, what this device saw, and what it cannot see. */
export function resumeBrief(input: {
  readonly prompt: string;
  readonly fromLabel: string;
  readonly progress: string | null;
  readonly because: "stopped_there" | "device_off_confirmed";
}): string {
  // A device name is the user's text: it must not open or close a block the model reads as NISH's.
  const from = input.fromLabel.replaceAll(/[<>"]/g, " ").trim() || "the other device";
  return [
    input.prompt,
    "",
    `<nish_resumed_here from="${from}">`,
    input.because === "stopped_there"
      ? `This task ran on ${from} and stopped there before it finished.`
      : `This task ran on ${from}, which the user confirmed is off.`,
    input.progress
      ? `Its last reported progress: ${input.progress}`
      : "It reported no progress here.",
    `Files and checkpoints it changed on ${from} are not on this device. Check the project's current state before you repeat or assume any step, and do not redo anything that left the device (publishing, pushing, messages) without asking the user.`,
    "</nish_resumed_here>",
  ].join("\n");
}
