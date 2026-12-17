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
  if (entry.accentColor) return entry.accentColor;
  // The first account of each vendor keeps the vendor's colour; the next ones take the colours left over.
  const kindOf = (item: ProviderInstanceEntry) =>
    accountFamily({ driver: item.driverKind, instanceId: item.instanceId, displayName: item.displayName });
  const own = kindOf(entry);
  const firstOf = (kind: AccountKind) => entries.find((item) => kindOf(item) === kind)?.instanceId;
  if (own && firstOf(own) === entry.instanceId) return VENDOR_COLOURS[own];
  const spare = ACCOUNT_COLOURS.filter((colour) => !Object.values(VENDOR_COLOURS).includes(colour));
  const others = entries.filter((item) => {
    const kind = kindOf(item);
    return kind === null || firstOf(kind) !== item.instanceId;
  });
  const index = others.findIndex((item) => item.instanceId === entry.instanceId);
  return spare[Math.max(0, index) % spare.length]!;
}

export type AccountKind = "claude" | "codex" | "antigravity";

const VENDOR_COLOURS: Record<AccountKind, string> = {
  claude: "#e8927c",
  codex: "#8dc09a",
  antigravity: "#7fa9dc",
};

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
