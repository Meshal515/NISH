import type { RuntimeMode } from "@t3tools/contracts";

/**
 * Whether a message sent now may carry a new permission mode to its thread. Providers that cannot switch modes inside
 * a session (Claude) are restarted for it: during a reply that ended the reply, and the message sent with the change
 * then had no session to reach. The choice stays in the draft and goes out with the first message after the reply.
 */
export function runtimeModeChangeForSend(input: {
  readonly chosen: RuntimeMode;
  readonly current: RuntimeMode;
  readonly running: boolean;
  readonly switchesInSession: boolean;
}): "none" | "apply" | "after-reply" {
  if (input.chosen === input.current) return "none";
  return input.running && !input.switchesInSession ? "after-reply" : "apply";
}
