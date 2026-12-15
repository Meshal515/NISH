import { ProviderDriverKind, type ServerProvider } from "@t3tools/contracts";

import type { ProviderInstanceEntry } from "../../providerInstances";

export const ACCOUNT_COLOURS = [
  "#e8927c",
  "#7fa9dc",
  "#a99cd8",
  "#8dc09a",
  "#d9b968",
  "#d98aa8",
  "#6fbfc4",
  "#b0c07c",
];

/** The colour a person picked for an account, or one that stays the same for it. Picker and replies agree. */
export function accountColour(entries: ReadonlyArray<ProviderInstanceEntry>, entry: ProviderInstanceEntry) {
  const index = entries.findIndex((candidate) => candidate.instanceId === entry.instanceId);
  return entry.accentColor ?? ACCOUNT_COLOURS[Math.max(0, index) % ACCOUNT_COLOURS.length]!;
}

export type AccountKind = "claude" | "codex" | "antigravity";

export const FAMILY = {
  claude: { name: "Claude", driver: ProviderDriverKind.make("claudeAgent") },
  codex: { name: "Codex", driver: ProviderDriverKind.make("codex") },
  antigravity: { name: "Antigravity", driver: ProviderDriverKind.make("antigravity") },
} as const;

/** Whose account this is. A registry (ACP) agent counts as the vendor its name says. */
export function accountFamily(provider: {
  readonly driver: ServerProvider["driver"];
  readonly instanceId: ServerProvider["instanceId"];
  readonly displayName?: string | undefined;
}): AccountKind | null {
  if (provider.driver === FAMILY.claude.driver) return "claude";
  if (provider.driver === FAMILY.codex.driver) return "codex";
  if (provider.driver === FAMILY.antigravity.driver) return "antigravity";
  if (provider.driver !== "acpRegistry") return null;
  const said = `${provider.instanceId} ${provider.displayName ?? ""}`;
  if (/claude/i.test(said)) return "claude";
  if (/codex/i.test(said)) return "codex";
  return null;
}

/** Signs in a separate account with its own folder, which only the app itself can create. */
export function addAccountNatively(kind: AccountKind): boolean {
  const native = (window as unknown as { NishNative?: { addAccount?(kind: string): void } })
    .NishNative;
  if (!native?.addAccount) return false;
  native.addAccount(kind);
  return true;
}
