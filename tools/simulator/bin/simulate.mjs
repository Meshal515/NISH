#!/usr/bin/env node
// Runs the consumption scenarios against the local stand-in and writes what each one cost.
//   node tools/simulator/bin/simulate.mjs [--context agent-context.json] [--only 01,04] [--out sim-out]
// Simulated numbers only: no account is used, and nothing here measures the quality of answers.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { parseArgs } from "node:util";
import { runScenario, loadScenarios } from "../lib/run.mjs";
import { renderSimulation } from "../lib/report.mjs";

const { values: a } = parseArgs({ options: { context: { type: "string" }, only: { type: "string" }, out: { type: "string", default: "sim-out" }, claude: { type: "string", default: "claude" }, root: { type: "string" }, "cache-ttl": { type: "string" } } });
const context = a.context ? JSON.parse(readFileSync(a.context, "utf8")) : null;
const only = a.only ? a.only.split(",") : null;
const out = resolve(a.out);
mkdirSync(out, { recursive: true });
const root = resolve(a.root ?? join(tmpdir(), "nish-sim"));
const results = [];
for (const s of loadScenarios()) {
  if (only && !only.some((p) => s.id.startsWith(p))) continue;
  const t0 = Date.now();
  const r = await runScenario(s, { claude: a.claude, context, root: join(root, "run"), cacheTtl: a["cache-ttl"] });
  r.seconds = Math.round((Date.now() - t0) / 1000);
  results.push(r);
  console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id}: ${r.total.units} units, ${r.total.requests} requests, ${r.seconds}s`);
}
const report = { simulated: true, withNishContext: Boolean(context), cacheTtl: a["cache-ttl"] ?? "as requested", claudeVersion: null, results };
const version = (await import("node:child_process")).spawnSync(a.claude, ["--version"], { encoding: "utf8" }).stdout?.trim() ?? null;
report.claudeVersion = version;
writeFileSync(join(out, "simulation.json"), JSON.stringify(report, null, 2));
writeFileSync(join(out, "simulation.md"), renderSimulation(report));
process.exit(results.every((r) => r.ok) ? 0 : 1);
