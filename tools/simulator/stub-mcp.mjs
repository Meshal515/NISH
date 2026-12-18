#!/usr/bin/env node
// An MCP server over stdio that offers exactly the tools NISH's engine offers, by their real definitions, so
// Claude Code loads, defers and describes them as it would in NISH. Calls answer "ok": the scenario scripts
// what the agent does, this only has to make the tools real to Claude Code.
//   node stub-mcp.mjs <agent-context.json>
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const context = JSON.parse(readFileSync(process.argv[2], "utf8"));
const tools = context.mcpTools ?? [];
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

createInterface({ input: process.stdin }).on("line", (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return; // notifications need no answer
  if (m.method === "initialize") {
    return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: context.serverName ?? "nish", version: "sim" } } });
  }
  if (m.method === "tools/list") return send({ id: m.id, result: { tools } });
  if (m.method === "tools/call") return send({ id: m.id, result: { content: [{ type: "text", text: "ok" }] } });
  if (m.method === "ping") return send({ id: m.id, result: {} });
  send({ id: m.id, error: { code: -32601, message: `not simulated: ${m.method}` } });
});
