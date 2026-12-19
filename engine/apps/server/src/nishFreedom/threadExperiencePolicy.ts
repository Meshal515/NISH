import type { OrchestrationV2ThreadShell } from "@t3tools/contracts";

export const NISH_THREAD_EXPERIENCE_TOOL = "nish_thread_experience";

/** Additional local-only policy; tool registration still supplies the live-caller/credential gate. */
export function threadExperiencePolicy(
  thread: Pick<OrchestrationV2ThreadShell, "linkOrigin" | "delegatedFrom" | "interactionMode">,
  linkedTransport: boolean,
) {
  const local =
    !linkedTransport &&
    (thread.linkOrigin === undefined || thread.linkOrigin.adopted === true) &&
    thread.delegatedFrom === undefined;
  return { read: local, revise: local && thread.interactionMode === "default" };
}
