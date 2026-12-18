import { describe, expect, it } from "vite-plus/test";

import {
  type ChangeRequest,
  authorize,
  extensionCapabilities,
  issueApproval,
} from "./approvals.ts";

const secret = new TextEncoder().encode("test-only-secret-32-bytes-long!!");
const otherSecret = new TextEncoder().encode("another-secret-32-bytes-long!!!!");
const ui = { kind: "ui", sessionId: "s1" } as const;
const install: ChangeRequest = {
  kind: "extension_install",
  category: "extensions",
  target: "study-library",
  digest: "sha256:aaa",
  environmentId: "env-phone",
  deviceId: "phone",
};
const fresh = () => ({
  standingGrants: new Set<string>(["canvas.create", "extensions"]),
  usedNonces: new Set<string>(),
});

describe("only a person on NISH's screen can say yes", () => {
  it("a real approval lets the exact change through once", () => {
    const state = fresh();
    const a = issueApproval(secret, install, ui, "n1", 0);
    expect(authorize(secret, state, install, a, null, 1)).toEqual({ allowed: true, reason: null });
    expect(authorize(secret, state, install, a, null, 2)).toEqual({
      allowed: false,
      reason: "already_used",
    });
  });

  it("nothing but the UI can issue one", () => {
    expect(() => issueApproval(secret, install, { kind: "model" } as never, "n1", 0)).toThrow();
    expect(() => issueApproval(secret, install, { kind: "ui", sessionId: "" }, "n1", 0)).toThrow();
  });

  it("a receipt the model writes itself is refused", () => {
    const forged = { nonce: "n1", expiresAt: 10_000, signature: "approved-by-user" };
    expect(authorize(secret, fresh(), install, forged, null, 1).reason).toBe("bad_signature");
  });

  it("a receipt signed with another key is refused", () => {
    const a = issueApproval(otherSecret, install, ui, "n1", 0);
    expect(authorize(secret, fresh(), install, a, null, 1).reason).toBe("bad_signature");
  });

  it("changing the change after the tap voids the approval", () => {
    const a = issueApproval(secret, install, ui, "n1", 0);
    for (const changed of [
      { ...install, digest: "sha256:bbb" },
      { ...install, target: "keylogger" },
      { ...install, kind: "delete" as const },
      { ...install, deviceId: "pc" },
      { ...install, environmentId: "env-pc" },
    ]) {
      expect(authorize(secret, fresh(), changed, a, "rp1", 1).reason).toBe("bad_signature");
    }
  });

  it("an extended expiry is a different receipt", () => {
    const a = issueApproval(secret, install, ui, "n1", 0);
    expect(
      authorize(secret, fresh(), install, { ...a, expiresAt: a.expiresAt + 1e9 }, null, 1).reason,
    ).toBe("bad_signature");
  });

  it("an approval expires", () => {
    const a = issueApproval(secret, install, ui, "n1", 0, 1000);
    expect(authorize(secret, fresh(), install, a, null, 1000).reason).toBe("expired");
  });
});

describe("standing grants cover everyday control only", () => {
  it("a granted control category needs no tap; an ungranted one is refused", () => {
    const control: ChangeRequest = { ...install, kind: "control", category: "canvas.create" };
    expect(authorize(secret, fresh(), control, null, null, 0).allowed).toBe(true);
    expect(
      authorize(secret, fresh(), { ...control, category: "tools.toggle" }, null, null, 0).reason,
    ).toBe("not_granted");
  });

  it("installing, changing source, deleting, reloading and widening access always ask, whatever is granted", () => {
    for (const kind of [
      "extension_install",
      "source_change",
      "delete",
      "reload",
      "access_change",
    ] as const) {
      const state = {
        standingGrants: new Set([install.category, kind, "*"]),
        usedNonces: new Set<string>(),
      };
      expect(authorize(secret, state, { ...install, kind }, null, "rp1", 0).reason).toBe(
        "needs_approval",
      );
    }
  });
});

describe("restore points come first", () => {
  it("deleting, changing source and reloading are refused without one, even when approved", () => {
    for (const kind of ["source_change", "delete", "reload"] as const) {
      const req = { ...install, kind };
      const a = issueApproval(secret, req, ui, `n-${kind}`, 0);
      expect(authorize(secret, fresh(), req, a, null, 1).reason).toBe("needs_restore_point");
      expect(authorize(secret, fresh(), req, a, "rp1", 1).allowed).toBe(true);
    }
  });
});

describe("extensions start with nothing", () => {
  it("get only what they declared and the person granted", () => {
    expect(extensionCapabilities(["ui.card", "secrets", "network"], ["ui.card"])).toEqual([
      "ui.card",
    ]);
  });

  it("a grant for something undeclared or unknown gives nothing", () => {
    expect(extensionCapabilities(["ui.card"], ["ui.card", "vault"])).toEqual(["ui.card"]);
    expect(extensionCapabilities(["root", "ui.card"], ["root", "ui.card"])).toEqual(["ui.card"]);
  });
});
