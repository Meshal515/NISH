import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { callRuntimeDaemon, NishControlError, readRuntimeState } from "./ControlClient.ts";

test("readRuntimeState returns null for missing or malformed state file", () => {
  const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
  try {
    assert.equal(readRuntimeState(join(dir, "missing.json")), null);
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify({ host: "127.0.0.1", port: 0, token: "x" }), "utf8");
    assert.equal(readRuntimeState(badPath), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("callRuntimeDaemon refuses non-loopback hosts for security", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
  try {
    const p = join(dir, "state.json");
    writeFileSync(
      p,
      JSON.stringify({ pid: 123, host: "192.168.1.50", port: 18765, token: "super-secret-token-1234" }),
      "utf8",
    );
    await assert.rejects(
      () => callRuntimeDaemon({ path: "/state", statePath: p }),
      (err: unknown) => err instanceof NishControlError && err.code === "invalid_host",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("callRuntimeDaemon sends Bearer auth and X-Nish-Model header cleanly over loopback", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nish-control-test-"));
  let receivedAuth = "";
  let receivedModel = "";
  let receivedBody: Record<string, unknown> = {};

  const server = createServer((req, res) => {
    receivedAuth = String(req.headers.authorization ?? "");
    receivedModel = String(req.headers["x-nish-model"] ?? "");
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      receivedBody = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, echo: receivedBody }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");

  try {
    const p = join(dir, "state.json");
    writeFileSync(
      p,
      JSON.stringify({ pid: process.pid, host: "127.0.0.1", port: addr.port, token: "test-token-abcdef123456" }),
      "utf8",
    );
    const out = await callRuntimeDaemon<{ ok: boolean; echo: Record<string, unknown> }>({
      path: "/state",
      body: { compact: true },
      callerModel: "claude-opus-5-5 (claude)",
      statePath: p,
    });
    assert.equal(out.ok, true);
    assert.equal(out.echo.compact, true);
    assert.equal(receivedAuth, "Bearer test-token-abcdef123456");
    assert.equal(receivedModel, "claude-opus-5-5 (claude)");
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
