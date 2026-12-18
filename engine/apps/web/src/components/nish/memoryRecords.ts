import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import {
  WS_METHODS,
  type EnvironmentId,
  type VaultRequest,
  type VaultResult,
} from "@t3tools/contracts";

import { connectionAtomRuntime } from "../../connection/runtime";
import { randomUUID } from "../../lib/utils";

export const vaultCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "nish:vault",
  tag: WS_METHODS.vaultMemory,
  concurrency: { mode: "serial", key: ({ environmentId }) => environmentId },
});

type VaultRun = (input: {
  readonly environmentId: EnvironmentId;
  readonly input: VaultRequest;
}) => Promise<{ readonly _tag: string; readonly value?: VaultResult }>;

/** The one record that holds what the person wants to be called; every device finds it by this id. */
export const NAME_MEMORY_ID = "nish-name";

/** Saves the name as a pinned memory for the whole account, once, and again only when it changes. */
export async function rememberName(
  run: VaultRun,
  environmentId: EnvironmentId,
  text: string,
): Promise<boolean> {
  const latest = await run({
    environmentId,
    input: { type: "query", query: "", history: NAME_MEMORY_ID },
  });
  if (latest._tag !== "Success") return false;
  const old = latest.value?.items[0];
  let version = old?.version ?? 0;
  let pinned = old?.pinned ?? false;
  if (!old || old.deleted || old.text !== text) {
    const saved = await run({
      environmentId,
      input: {
        type: "memory",
        id: NAME_MEMORY_ID,
        scope: "user",
        text,
        op: "save",
        version,
        idempotencyKey: randomUUID(),
      },
    });
    if (saved._tag !== "Success") return false;
    version = saved.value?.items[0]?.version ?? version + 1;
    pinned = saved.value?.items[0]?.pinned ?? pinned;
  }
  if (pinned) return true;
  const pin = await run({
    environmentId,
    input: {
      type: "memory",
      id: NAME_MEMORY_ID,
      scope: "user",
      text: "",
      op: "pin",
      version,
      idempotencyKey: randomUUID(),
    },
  });
  return pin._tag === "Success";
}
