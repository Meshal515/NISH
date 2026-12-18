// What lets a model change NISH itself (docs/nish/FREEDOM.md). The model may ask for anything; only a person,
// through NISH's own screen, can say yes, and the yes covers exactly the change they saw, once, on this device.
//
// - An approval is a server-signed receipt of a tap in the UI, bound to the change's digest, the environment and
//   the device. Text the model writes, a page it read or a tool's output can never be one.
// - A change after approval is a different change. A receipt is used once and expires.
// - Standing grants cover only everyday control (create a Canvas project, toggle a tool). Installing an
//   extension, changing source, deleting, reloading the app and widening access always ask again.
// - Deleting, changing source and reloading also need a restore point taken first.
// - Extensions start with nothing: secrets, the vault, provider accounts and the network each need their own grant.
import { createHmac, timingSafeEqual } from "node:crypto";

export type ChangeKind =
  | "control"
  | "extension_install"
  | "source_change"
  | "delete"
  | "reload"
  | "access_change";

export interface ChangeRequest {
  readonly kind: ChangeKind;
  /** For control, the category a standing grant may cover, e.g. "canvas.create" or "tools.toggle". */
  readonly category: string;
  readonly target: string;
  /** Digest of the exact change: files and their contents, the extension bundle, the settings patch. */
  readonly digest: string;
  readonly environmentId: string;
  readonly deviceId: string;
}

export interface Approval {
  readonly nonce: string;
  readonly expiresAt: number;
  readonly signature: string;
}

const ALWAYS_ASK: ReadonlySet<ChangeKind> = new Set([
  "extension_install",
  "source_change",
  "delete",
  "reload",
  "access_change",
]);
const NEEDS_RESTORE_POINT: ReadonlySet<ChangeKind> = new Set(["source_change", "delete", "reload"]);

const canonical = (r: ChangeRequest, nonce: string, expiresAt: number) =>
  JSON.stringify([
    r.kind,
    r.category,
    r.target,
    r.digest,
    r.environmentId,
    r.deviceId,
    nonce,
    expiresAt,
  ]);
const sign = (secret: Uint8Array, text: string) =>
  createHmac("sha256", secret).update(text).digest("base64url");

/**
 * Called only by the RPC handler behind NISH's approval sheet, with the person's authenticated UI session. There
 * is deliberately no MCP tool that reaches this.
 */
export function issueApproval(
  secret: Uint8Array,
  request: ChangeRequest,
  via: { readonly kind: "ui"; readonly sessionId: string },
  nonce: string,
  now: number,
  ttlMs = 10 * 60_000,
): Approval {
  if (via.kind !== "ui" || !via.sessionId)
    throw new Error("approvals come only from NISH's own screen");
  const expiresAt = now + ttlMs;
  return { nonce, expiresAt, signature: sign(secret, canonical(request, nonce, expiresAt)) };
}

export type Denial =
  | "needs_approval"
  | "bad_signature"
  | "expired"
  | "already_used"
  | "needs_restore_point"
  | "not_granted";

export interface Decision {
  readonly allowed: boolean;
  readonly reason: Denial | null;
}

export interface GateState {
  readonly standingGrants: ReadonlySet<string>;
  readonly usedNonces: Set<string>;
}

/** The one gate every change passes. Approvals that pass are spent. */
export function authorize(
  secret: Uint8Array,
  state: GateState,
  request: ChangeRequest,
  approval: Approval | null,
  restorePointId: string | null,
  now: number,
): Decision {
  const deny = (reason: Denial): Decision => ({ allowed: false, reason });
  if (NEEDS_RESTORE_POINT.has(request.kind) && !restorePointId) return deny("needs_restore_point");
  if (!ALWAYS_ASK.has(request.kind) && approval === null) {
    return state.standingGrants.has(request.category)
      ? { allowed: true, reason: null }
      : deny("not_granted");
  }
  if (approval === null) return deny("needs_approval");
  const expected = Buffer.from(
    sign(secret, canonical(request, approval.nonce, approval.expiresAt)),
  );
  const given = Buffer.from(approval.signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return deny("bad_signature");
  if (approval.expiresAt <= now) return deny("expired");
  if (state.usedNonces.has(approval.nonce)) return deny("already_used");
  state.usedNonces.add(approval.nonce);
  return { allowed: true, reason: null };
}

export const EXTENSION_CAPABILITIES = [
  "ui.panel",
  "ui.card",
  "ui.route",
  "tools.serve",
  "storage.own",
  "network",
  "secrets",
  "vault",
  "provider.accounts",
  "filesystem.project",
] as const;
export type ExtensionCapability = (typeof EXTENSION_CAPABILITIES)[number];

/** What an extension gets: what it declared and the person granted, minus anything unknown. Never more. */
export function extensionCapabilities(
  declared: ReadonlyArray<string>,
  granted: ReadonlyArray<string>,
): ReadonlyArray<ExtensionCapability> {
  const known = new Set<string>(EXTENSION_CAPABILITIES);
  const yes = new Set(granted);
  return declared.filter((c): c is ExtensionCapability => known.has(c) && yes.has(c));
}
