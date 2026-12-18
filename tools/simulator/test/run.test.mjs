// End to end with the real Claude Code. Locally it is skipped when Claude Code is missing; in CI
// NISH_SIM_REQUIRE_CLAUDE=1 makes a missing one a failure, so the simulator can never pass by not running.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runScenario, loadScenarios, validateScenario, parseDuration } from "../lib/run.mjs";

const claude = process.env.NISH_SIM_CLAUDE ?? "claude";
const hasClaude = spawnSync(claude, ["--version"], { encoding: "utf8" }).status === 0;
const skip = !hasClaude && process.env.NISH_SIM_REQUIRE_CLAUDE !== "1" ? "Claude Code is not installed" : false;

const tiny = {
  id: "tiny",
  title: "tiny",
  steps: [
    { prompt: "Fix the failing test.", replies: [{ tool: "Read", input: { file_path: "{work}/src/math.js" } }, { tool: "Edit", input: { file_path: "{work}/src/math.js", old_string: "return a - b;", new_string: "return a + b;" } }, { text: "Fixed." }] },
    { wait: "2h" },
    { prompt: "Thanks, anything else?", replies: [{ text: "No." }] },
  ],
};

test("every shipped scenario is valid", () => {
  const all = loadScenarios();
  assert.ok(all.length >= 10);
  for (const s of all) assert.deepEqual(validateScenario(s), [], s.id);
  assert.equal(new Set(all.map((s) => s.id)).size, all.length, "ids are unique");
});

test("a broken scenario is refused with its reason", () => {
  assert.match(validateScenario({ id: "Bad Id", steps: [] }).join(), /id/);
  assert.match(validateScenario({ id: "x", title: "x", steps: [{ prompt: "p", replies: [{ tool: "Read", text: "both" }] }] }).join(), /tool أو text/);
  assert.throws(() => parseDuration("soon"));
  assert.equal(parseDuration("90m"), 5_400_000);
});

test("real Claude Code runs a scenario against the stand-in: tools run, resume works, the cache expires", { skip }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "nish-sim-test-")); t.after(() => rmSync(root, { recursive: true, force: true }));
  const r = await runScenario(tiny, { claude, root: join(root, "run") });
  assert.ok(r.ok, JSON.stringify(r.steps));
  assert.equal(r.simulated, true);
  assert.ok(r.agent.requests >= 4, "three replies, then one more after the wait");
  const afterWait = r.requests.filter((q) => q.step === 2 && q.kind === "agent")[0];
  assert.equal(afterWait.cacheRead, 0, "two hours later nothing is cached");
  assert.ok(afterWait.cacheWrite > 0);
  const sameTurn = r.requests.filter((q) => q.step === 0 && q.kind === "agent");
  assert.ok(sameTurn.at(-1).cacheRead > sameTurn.at(-1).cacheWrite, "within a turn most of the prompt is read from the cache");
  assert.deepEqual(r.models, ["claude-opus-5-5"]);
});

test("NISH's tools reach Claude Code through the stand-in MCP server and change the cost", { skip }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "nish-sim-test-")); t.after(() => rmSync(root, { recursive: true, force: true }));
  const one = { id: "one", title: "one", steps: [{ prompt: "hi", replies: [{ text: "hello" }] }] };
  const plain = await runScenario(one, { claude, root: join(root, "a") });
  const context = {
    claudeSystemAppend: "You run inside NISH. ".repeat(200),
    serverName: "t3-code",
    mcpTools: [
      { name: "nish_always", description: "x".repeat(4000), inputSchema: { type: "object", properties: {} }, _meta: { "anthropic/alwaysLoad": true } },
    ],
  };
  const withNish = await runScenario(one, { claude, root: join(root, "b"), context });
  assert.ok(withNish.ok, JSON.stringify(withNish.steps));
  assert.ok(withNish.firstRequest.system > plain.firstRequest.system, "the appended instructions arrive");
  assert.ok(withNish.firstRequest.tools > plain.firstRequest.tools, "the always-loaded NISH tool arrives");
});
