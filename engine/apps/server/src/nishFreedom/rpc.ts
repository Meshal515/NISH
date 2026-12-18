// The nish.freedom WebSocket method: NISH's screen reads Freedom's state and the person approves or denies a
// model's request. It needs full access (environment:maintain), so only the owner's devices reach it.
import {
  NishFreedomError,
  type NishFreedomRpcRequest,
  type NishFreedomRpcResult,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { Freedom } from "./Freedom.ts";

let shared: Freedom | undefined;
/** One per engine process: the MCP tool records requests in the same place the screen approves them. */
export const freedom = (): Freedom => (shared ??= new Freedom());

export const handleNishFreedom = (
  input: NishFreedomRpcRequest,
): Effect.Effect<NishFreedomRpcResult, NishFreedomError> =>
  Effect.tryPromise({
    try: async () => {
      const f = freedom();
      let done: string | null = null;
      if (input.type === "approve") done = await f.approve(input.requestId);
      else if (input.type === "deny") {
        f.deny(input.requestId);
        done = "Denied. Nothing was changed.";
      } else if (input.type === "backup") done = `Backup saved: ${await f.backup()}`;
      return { status: await f.status(), done };
    },
    catch: (error) =>
      new NishFreedomError({ reason: error instanceof Error ? error.message : String(error) }),
  });
