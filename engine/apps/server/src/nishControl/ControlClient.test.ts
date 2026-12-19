import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { callRuntimeDaemon, NishControlError, readRuntimeState } from "./ControlClient.ts";

describe("ControlClient", () => {
  it("readRuntimeState returns null for missing or malformed state file", () => {
    const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
    try {
      expect(readRuntimeState(join(dir, "missing.json"))).toBeNull();
      const bad = join(dir, "bad.json");
      writeFileSync(bad, "{invalid", "utf8");
      expect(readRuntimeState(bad)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("callRuntimeDaemon refuses non-loopback hosts for security", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
    try {
      const statePath = join(dir, "state.json");
      writeFileSync(
        statePath,
        JSON.stringify({ pid: 123, host: "192.168.1.50", port: 18765, token: "abcdef1234567890" }),
        "utf8",
      );
      await expect(
        callRuntimeDaemon({ path: "/state", statePath, body: { compact: true } }),
      ).rejects.toSatisfy((err: unknown) => err instanceof NishControlError && err.code === "invalid_host");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("callRuntimeDaemon sends Bearer auth and X-Nish-Model header cleanly over loopback", async () => {
    let seenAuth = "";
    let seenModel = "";
    let seenPath = "";
    let seenBody = "";

    const server = createServer((req, res) => {
      seenAuth = String(req.headers.authorization ?? "");
      seenModel = String(req.headers["x-nish-model"] ?? "");
      seenPath = String(req.url ?? "");
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seenBody = Buffer.concat(chunks).toString("utf8");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, echoed_model: seenModel }));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
    try {
      const statePath = join(dir, "state.json");
      writeFileSync(
        statePath,
        JSON.stringify({ pid: process.pid, host: "127.0.0.1", port, token: "secret-token-123456" }),
        "utf8",
      );
      const res = await callRuntimeDaemon<{ ok: boolean; echoed_model: string }>({
        path: "/state",
        body: { compact: true },
        callerModel: "claude-opus-5-5 (claudeAgent)",
        statePath,
      });
      expect(res.ok).toBe(true);
      expect(res.echoed_model).toBe("claude-opus-5-5 (claudeAgent)");
      expect(seenAuth).toBe("Bearer secret-token-123456");
      expect(seenModel).toBe("claude-opus-5-5 (claudeAgent)");
      expect(seenPath).toBe("/state");
      expect(JSON.parse(seenBody)).toEqual({ compact: true });
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
