#!/usr/bin/env node
// Why does a model that `agy models` lists not show in NISH? NISH reads Antigravity's models through `agy acp`, with
// each account's own profile. This asks both, for every profile NISH keeps, and prints the difference. Read-only:
// it starts no turn and sends no prompt, so it uses no quota.
//   node tools/nish/agy-models-check.mjs [profile-dir ...]
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const agy = process.env.NISH_AGY ?? "agy";

function profiles() {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let names = [];
    try { names = readdirSync(dir); } catch { return; }
    if (names.includes("antigravity-acp") && existsSync(join(dir, "antigravity-acp"))) found.push(dir);
    for (const name of names) {
      if (name === "node_modules" || name === "projects" || name === "antigravity-acp") continue;
      const p = join(dir, name);
      try { if (statSync(p).isDirectory()) walk(p, depth + 1); } catch {}
    }
  };
  walk(join(homedir(), ".nish"), 0);
  return found;
}

const envFor = (geminiHome) => ({
  ...process.env,
  GEMINI_HOME: geminiHome,
  AGY_ACP_FORCE_FILE_STORAGE: "1",
  AGY_CLI_DISABLE_AUTO_UPDATE: "true",
  SSH_CONNECTION: process.env.SSH_CONNECTION || "127.0.0.1 0 127.0.0.1 0",
});

/** The models `agy acp` offers in a new session for this profile. */
function acpModels(geminiHome) {
  return new Promise((resolve) => {
    const child = spawn(agy, ["acp", "--gemini-dir", geminiHome, "--app-data-dir", "antigravity-acp"], {
      env: envFor(geminiHome), stdio: ["pipe", "pipe", "pipe"],
    });
    let buffer = "", err = "";
    const timer = setTimeout(() => finish({ error: "no answer in 60 s" }), 60_000);
    const finish = (result) => { clearTimeout(timer); child.kill(); resolve(result); };
    const send = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => finish({ error: String(e) }));
    child.on("exit", (code) => finish({ error: `agy acp exited (${code}): ${err.slice(-300)}` }));
    child.stdout.on("data", (d) => {
      buffer += d;
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 1);
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1) send(2, "session/new", { cwd: process.cwd(), mcpServers: [] });
        else if (msg.id === 2) {
          if (msg.error) return finish({ error: JSON.stringify(msg.error) });
          const config = (msg.result?.configOptions ?? []).find((o) => o.id === "model" || o.category === "model");
          const options = config?.options?.flatMap((o) => ("value" in o ? [o] : o.options ?? [])) ?? [];
          const fromModels = msg.result?.models?.availableModels?.map((m) => ({ value: m.modelId, name: m.name })) ?? [];
          finish({ models: (options.length ? options : fromModels).map((o) => `${o.value}  (${o.name})`) });
        } else if (msg.method && msg.id !== undefined) {
          // A request from agy (permissions, files): refuse, this check acts on nothing.
          child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "check only" } }) + "\n");
        }
      }
    });
    send(1, "initialize", { protocolVersion: 2, clientCapabilities: {}, clientInfo: { name: "nish-models-check", version: "1" } });
  });
}

function cliModels(geminiHome) {
  const r = spawnSync(agy, ["models"], { env: envFor(geminiHome), encoding: "utf8", timeout: 60_000 });
  return (r.stdout ?? "").split("\n").map((l) => l.trim().split(/\s+/)[0]).filter((s) => /^[a-z][\w.-]+$/.test(s));
}

const dirs = process.argv.slice(2).length ? process.argv.slice(2) : profiles();
console.log(`agy: ${spawnSync(agy, ["--version"], { encoding: "utf8" }).stdout?.trim() ?? "not found"}`);
if (!dirs.length) console.log("No NISH Antigravity profile found under ~/.nish; pass its folder as an argument.");
for (const dir of dirs) {
  console.log(`\n== profile ${dir}`);
  const acp = await acpModels(dir);
  if (acp.error) { console.log(`acp: ${acp.error}`); continue; }
  console.log(`What NISH sees (agy acp), ${acp.models.length}:`);
  for (const m of acp.models) console.log(`  ${m}`);
  const cli = cliModels(dir);
  const acpIds = acp.models.map((m) => m.split(" ")[0]);
  const missing = cli.filter((id) => !acpIds.some((a) => id === a || id.startsWith(`${a}-`)));
  console.log(`In agy models for this profile but not offered to NISH: ${missing.length ? missing.join(", ") : "none"}`);
}
