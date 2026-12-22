import { randomUUID } from "../../../lib/utils";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { WS_METHODS, type EnvironmentId, type CanvasRequest } from "@t3tools/contracts";
import { connectionAtomRuntime } from "../../../connection/runtime";
import { useAtomCommand } from "../../../state/use-atom-command";
import { isArabic } from "../text";

export const tr = (ar: string, en: string) => (isArabic ? ar : en);
export const uid = randomUUID;
export function device() {
  const key = "nish:canvas:device";
  try {
    const id = localStorage.getItem(key) ?? uid();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return uid();
  }
}
const command = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "nish:canvas",
  tag: WS_METHODS.canvasWorkspace,
  concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
});
export function useCanvas(environmentId: EnvironmentId | undefined) {
  const run = useAtomCommand(command, { reportFailure: false });
  return async (input: CanvasRequest) => {
    if (environmentId === undefined) return null;
    const result = await run({ environmentId, input });
    return result._tag === "Success" ? result.value : null;
  };
}
