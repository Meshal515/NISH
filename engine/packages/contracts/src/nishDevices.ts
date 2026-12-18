// The access a person gives a linked device, in their words, as T3's own scopes. The engine enforces scopes
// (RpcAuthorization), so a level is only a name for a set the server already checks.
import * as Schema from "effect/Schema";

import {
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthDiagnosticsReadScope,
  AuthEnvironmentMaintainScope,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  type AuthGrantScope,
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
  AuthPreviewOperateScope,
  AuthProvidersManageScope,
  AuthRelayConfigureScope,
  AuthRelayReadScope,
  AuthRelayWriteScope,
  AuthSettingsWriteScope,
  AuthSourceControlWriteScope,
  AuthTerminalOperateScope,
  AuthTerminalReadScope,
} from "./auth.ts";

export const NishDeviceLevel = Schema.Literals(["view", "chat", "files", "agents", "full"]);
export type NishDeviceLevel = typeof NishDeviceLevel.Type;

const VIEW: ReadonlyArray<AuthGrantScope> = [AuthOrchestrationReadScope, AuthDiagnosticsReadScope];
const CHAT = [...VIEW, AuthOrchestrationOperateScope];
const FILES = [
  ...CHAT,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthSourceControlWriteScope,
];
const AGENTS = [
  ...FILES,
  AuthTerminalReadScope,
  AuthTerminalOperateScope,
  AuthPreviewOperateScope,
  AuthProvidersManageScope,
];
// Full adds what changes the environment itself and who may reach it.
const FULL = [
  ...AGENTS,
  AuthSettingsWriteScope,
  AuthEnvironmentMaintainScope,
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthRelayReadScope,
  AuthRelayWriteScope,
  AuthRelayConfigureScope,
];

export const NISH_DEVICE_LEVEL_SCOPES: Readonly<
  Record<NishDeviceLevel, ReadonlyArray<AuthGrantScope>>
> = {
  view: VIEW,
  chat: CHAT,
  files: FILES,
  agents: AGENTS,
  full: FULL,
};

/** The highest level whose scopes are all granted. Partial grants read as the level below, never above. */
export function nishDeviceLevelOf(granted: ReadonlyArray<string>): NishDeviceLevel | null {
  const have = new Set(granted);
  let best: NishDeviceLevel | null = null;
  for (const level of NishDeviceLevel.literals) {
    if (NISH_DEVICE_LEVEL_SCOPES[level].every((scope) => have.has(scope))) best = level;
    else break;
  }
  return best;
}

/** Work moved between devices keeps only what both allow: a move never widens access. */
export function narrowScopes(
  a: ReadonlyArray<AuthGrantScope>,
  b: ReadonlyArray<AuthGrantScope>,
): ReadonlyArray<AuthGrantScope> {
  const other = new Set(b);
  return a.filter((scope) => other.has(scope));
}
