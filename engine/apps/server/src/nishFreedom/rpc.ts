// The nish.freedom WebSocket method: NISH's screen reads Freedom's state and the person approves or denies a
// model's request. It needs full access (environment:maintain), so only the owner's devices reach it.
import {
  NishFreedomError,
  type NishFreedomRpcRequest,
  type NishFreedomRpcResult,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { join } from "node:path";

import { defaultPaths, Freedom } from "./Freedom.ts";

let shared: Freedom | undefined;
/**
 * One per engine process: the MCP tool records requests in the same place the screen approves them. `secretsDir` is
 * the server's secret store, where request_secret saves keys as files.
 */
export const freedom = (secretsDir: string): Freedom =>
  (shared ??= new Freedom({ ...defaultPaths(), secretFiles: join(secretsDir, "files") }));

export const handleNishFreedom = (
  input: NishFreedomRpcRequest,
  secretsDir: string,
): Effect.Effect<NishFreedomRpcResult, NishFreedomError> =>
  Effect.tryPromise({
    try: async () => {
      const f = freedom(secretsDir);
      let done: string | null = null;
      if (input.type === "approve") done = await f.approve(input.requestId);
      else if (input.type === "deny") {
        f.deny(input.requestId);
        done = "Denied. Nothing was changed.";
      } else if (input.type === "backup") done = `Backup saved: ${await f.backup()}`;
      else if (input.type === "undo") done = await f.undo(input.entryId);
      return { status: await f.status(), done };
    },
    catch: (error) =>
      new NishFreedomError({ reason: error instanceof Error ? error.message : String(error) }),
  });
