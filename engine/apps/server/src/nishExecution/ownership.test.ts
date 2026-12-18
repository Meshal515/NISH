import { describe, expect, it } from "vite-plus/test";

import {
  beginEffect,
  checkFence,
  claim,
  endEffect,
  finish,
  type Ledger,
  newTask,
  plan,
  renew,
  resolveHeld,
  revokeDevice,
  sweep,
} from "./ownership.ts";

const TTL = 30_000;
const ledgerOf = (...tasks: ReturnType<typeof newTask>[]): Ledger =>
  new Map(tasks.map((t) => [t.id, t]));
const must = <T>(r: { ok: true; ledger: Ledger; value: T } | { ok: false; reason: string }) => {
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r;
};

describe("one task, one device at a time", () => {
  it("a second device cannot take a task whose lease is still live, even if the first looks gone", () => {
    const a = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    expect(claim(a.ledger, "t", "phone", TTL - 1, TTL)).toEqual({
      ok: false,
      reason: "leased_elsewhere",
    });
  });

  it("after the lease runs out the other device takes it with a higher token, and the old holder is refused", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const phone = must(claim(pc.ledger, "t", "phone", TTL, TTL));
    expect(phone.value.token).toBeGreaterThan(pc.value.token);
    // The PC comes back and tries to write with its old token.
    expect(checkFence(phone.ledger, "t", pc.value.token, TTL + 1)).toBe("stale_token");
    expect(renew(phone.ledger, "t", pc.value.token, TTL + 1, TTL)).toEqual({
      ok: false,
      reason: "stale_token",
    });
    expect(finish(phone.ledger, "t", pc.value.token, TTL + 1, "done")).toEqual({
      ok: false,
      reason: "stale_token",
    });
  });

  it("an expired token is refused even with no one else holding the task", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    expect(checkFence(pc.ledger, "t", pc.value.token, TTL)).toBe("lease_expired");
  });

  it("tokens only grow across many disconnects and returns", () => {
    let ledger = ledgerOf(newTask({ id: "t" }));
    let last = 0;
    for (let i = 0; i < 20; i++) {
      const r = must(claim(ledger, "t", i % 2 ? "phone" : "pc", i * TTL, TTL));
      expect(r.value.token).toBeGreaterThan(last);
      last = r.value.token;
      ledger = r.ledger;
    }
  });

  it("a finished task cannot be claimed again", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const done = must(finish(pc.ledger, "t", pc.value.token, 1, "done"));
    expect(claim(done.ledger, "t", "phone", 2, TTL)).toEqual({ ok: false, reason: "finished" });
  });
});

describe("effects outside the device are never replayed blindly", () => {
  it("a holder lost mid-publish leaves the task held for a person, not for the next device", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const mid = must(
      beginEffect(pc.ledger, "t", pc.value.token, 1, { id: "publish", external: true }),
    );
    expect(claim(mid.ledger, "t", "phone", TTL + 1, TTL)).toEqual({ ok: false, reason: "held" });
    const swept = sweep(mid.ledger, TTL + 1);
    expect(swept.get("t")?.state).toBe("held");
    expect(swept.get("t")?.heldReason).toContain("publish");
    expect(
      plan(swept, { id: "phone", slots: 2, tools: new Set(), scopes: [] }, TTL + 1).start,
    ).toEqual([]);
  });

  it("the person decides: it did not happen, so it may run again; it happened, so it is done", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const mid = must(
      beginEffect(pc.ledger, "t", pc.value.token, 1, { id: "push", external: true }),
    );
    const held = sweep(mid.ledger, TTL + 1);
    expect(must(claim(resolveHeld(held, "t", false), "t", "phone", TTL + 2, TTL)).value.owner).toBe(
      "phone",
    );
    expect(resolveHeld(held, "t", true).get("t")?.state).toBe("done");
  });

  it("an effect that stays on the device does not hold the task", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const mid = must(
      beginEffect(pc.ledger, "t", pc.value.token, 1, { id: "write file", external: false }),
    );
    expect(must(claim(mid.ledger, "t", "phone", TTL, TTL)).value.owner).toBe("phone");
  });

  it("a completed effect clears, so a later loss of the lease is an ordinary handover", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "t" })), "t", "pc", 0, TTL));
    const mid = must(
      beginEffect(pc.ledger, "t", pc.value.token, 1, { id: "publish", external: true }),
    );
    const after = must(endEffect(mid.ledger, "t", pc.value.token, 2));
    expect(must(claim(after.ledger, "t", "phone", TTL, TTL)).value.owner).toBe("phone");
  });
});

describe("revoking a device", () => {
  it("ends its leases at once: its token stops working before the lease would have run out", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "a" }), newTask({ id: "b" })), "a", "pc", 0, TTL));
    const revoked = revokeDevice(pc.ledger, "pc");
    expect(checkFence(revoked, "a", pc.value.token, 1)).toBe("stale_token");
    expect(must(claim(revoked, "a", "phone", 1, TTL)).value.owner).toBe("phone");
  });

  it("a revoked device caught mid-effect outside leaves the task for a person", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "a" })), "a", "pc", 0, TTL));
    const mid = must(
      beginEffect(pc.ledger, "a", pc.value.token, 1, { id: "deploy", external: true }),
    );
    expect(revokeDevice(mid.ledger, "pc").get("a")?.state).toBe("held");
  });

  it("leaves other devices' tasks alone", () => {
    const pc = must(claim(ledgerOf(newTask({ id: "a" }), newTask({ id: "b" })), "a", "pc", 0, TTL));
    const phone = must(claim(pc.ledger, "b", "phone", 0, TTL));
    expect(revokeDevice(phone.ledger, "pc").get("b")?.lease?.owner).toBe("phone");
  });
});

describe("resuming on a smaller device", () => {
  const ten = () =>
    ledgerOf(
      ...Array.from({ length: 10 }, (_, i) =>
        newTask({ id: `t${i}`, order: i, priority: i === 7 ? 5 : 0 }),
      ),
    );
  const phone = { id: "phone", slots: 2, tools: new Set<string>(), scopes: [] as string[] };

  it("starts only as many as it has slots, highest priority first, the rest kept in order", () => {
    const p = plan(ten(), phone, 0);
    expect(p.start).toEqual(["t7", "t0"]);
    expect(p.queued).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t8", "t9"]);
  });

  it("starts the next when one finishes, until all are done", () => {
    let ledger = ten();
    let now = 0;
    const order: string[] = [];
    for (let round = 0; round < 10; round++) {
      for (const id of plan(ledger, phone, now).start) {
        const c = must(claim(ledger, id, "phone", now, TTL));
        ledger = c.ledger;
      }
      const running = [...ledger.values()].filter((t) => t.state === "running");
      expect(running.length).toBeLessThanOrEqual(2);
      const first = running.toSorted((a, b) => b.priority - a.priority || a.order - b.order)[0];
      if (!first) break;
      ledger = must(finish(ledger, first.id, first.lease!.token, now, "done")).ledger;
      order.push(first.id);
      now += 1;
    }
    expect([...ledger.values()].every((t) => t.state === "done")).toBe(true);
    expect(order[0]).toBe("t7");
  });

  it("respects dependencies and leaves tasks needing missing tools waiting", () => {
    const ledger = ledgerOf(
      newTask({ id: "build" }),
      newTask({ id: "test", dependsOn: ["build"] }),
      newTask({ id: "android", needsTools: ["adb"] }),
    );
    const p = plan(ledger, phone, 0);
    expect(p.start).toEqual(["build"]);
    expect(p.queued).toContain("test");
    expect(p.waitingTools).toEqual(["android"]);
    expect(claim(ledger, "test", "phone", 0, TTL)).toEqual({
      ok: false,
      reason: "waiting_dependency",
    });
  });

  it("never runs a task on a device that does not allow everything the task was granted", () => {
    const ledger = ledgerOf(newTask({ id: "shell", scopes: ["terminal:operate"] }));
    expect(plan(ledger, { ...phone, scopes: ["orchestration:operate"] }, 0).start).toEqual([]);
    expect(plan(ledger, { ...phone, scopes: ["terminal:operate"] }, 0).start).toEqual(["shell"]);
  });
});
