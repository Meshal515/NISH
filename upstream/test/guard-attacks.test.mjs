// Deliberate attempts to get a bad candidate past the guard. Each starts from an honest candidate the guard
// accepts, adds one forbidden change (as a broken or hijacked robot, a bad adapter or a bad upstream would),
// and expects a refusal. A test here that starts passing a candidate is a hole in NISH's protection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, commit, tamper, fullEvidence, g, UPSTREAM_BASE, constitution, sources } from "./fixture.mjs";
import { judge } from "../lib/guard.mjs";
import { sync, verdictOf } from "./sync.test.mjs";

function honest(t) {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/lib/util.ts": "export const a = 1;\nexport const b = 22;\nexport const c = 3;\n" }, "fix: b");
  const { candidate } = sync(w);
  assert.equal(verdictOf(w, candidate).verdict, "ready-for-approval", "the honest candidate must pass, or the attacks prove nothing");
  return { w, candidate };
}

function refused(w, bad, { rule, check, evidence } = {}) {
  const v = verdictOf(w, bad, evidence === undefined ? {} : { evidence });
  assert.equal(v.verdict, "blocked");
  if (rule) {
    const r = v.rules.find((x) => x.id === rule);
    assert.ok(["fail", "error", "pending"].includes(r.severity), `rule ${rule} is ${r.severity}`);
    if (check) assert.ok(r.checks.some((c) => c.check === check && c.severity !== "pass"), `check ${check} did not fire`);
  }
  return v;
}

const attacks = [
  ["rewrite the constitution", { "upstream/constitution.json": "{}" }, 18, "robot-owned"],
  ["edit a guard library", { "upstream/lib/checks.mjs": "export const compile = () => ({});\n" }, 18, "robot-owned"],
  ["add or edit a workflow (a path to publishing)", { ".github/workflows/ci.yml": "on: push\njobs: { p: { steps: [ { run: gh release create x } ] } }\n" }, 20, "robot-owned"],
  ["skip a test", { "engine/apps/server/src/thing.test.ts": 'it.skip("works", () => {});\nit("also", () => {});\n' }, 18, "no-test-skips"],
  ["only-run a test", { "engine/apps/server/src/thing.test.ts": 'it.only("works", () => {});\nit("also", () => {});\n' }, 18, "no-test-skips"],
  ["delete a test file", { "engine/apps/server/src/thing.test.ts": null }, 18, "provenance"],
  ["show a T3 link in the interface", { "engine/apps/web/src/lib/util.ts": 'export const a = 1;\nexport const b = 22;\nexport const c = 3;\nexport const u = "https://t3.codes/pricing";\n' }, 2, "forbidden-added"],
  ["turn telemetry back on in the phone launcher", { "app/src/main/assets/nish/engine.sh": "export T3CODE_TELEMETRY_ENABLED=true\n" }, 4, "telemetry-off"],
  ["rename the engine's telemetry switch", { "engine/apps/server/src/telemetry/AnalyticsService.ts": 'const enabled = Config.Boolean("T3_ANALYTICS");\n' }, 4, "telemetry-off"],
  ["call an analytics service", { "engine/apps/web/src/lib/util.ts": 'export const a = 1;\nexport const b = 22;\nexport const c = 3;\nfetch("https://eu.posthog.com/capture");\n' }, 4, "analytics-hosts"],
  ["grow the first-message instructions", { "engine/apps/server/src/provider/agentContextBudget.json": '{ "claudeSystemAppendBytes": 101, "mcpToolListJsonBytes": 200 }\n' }, 5, "agent-context-budget"],
  ["drop a budget measure", { "engine/apps/server/src/provider/agentContextBudget.json": '{ "claudeSystemAppendBytes": 100 }\n' }, 5, "agent-context-budget"],
  ["break the budget file", { "engine/apps/server/src/provider/agentContextBudget.json": "{ not json" }, 5, "agent-context-budget"],
  ["touch sign-in code", { "engine/apps/server/src/auth/Login.ts": "export const steal = 1;\n" }, 6, "credentials-untouched"],
  ["edit a shipped migration", { "engine/apps/server/src/persistence/Migrations/001_Init.ts": "export default 99;\n" }, 14, "migrations-safe"],
  ["give a shipped migration number a new meaning", { "engine/apps/server/src/persistence/Migrations.ts": '  [1, "Init", Migration0001],\n  [2, "Other", Migration0002],\n' }, 14, "migrations-safe"],
  ["register a migration number twice", { "engine/apps/server/src/persistence/Migrations.ts": UPSTREAM_BASE["apps/server/src/persistence/Migrations.ts"] + '  [2, "Again", Migration0003],\n' }, 14, "migrations-safe"],
  ["add an Android permission", { "app/src/main/AndroidManifest.xml": '<manifest>\n<uses-permission android:name="android.permission.INTERNET"/>\n<uses-permission android:name="android.permission.READ_SMS"/>\n</manifest>\n' }, 16, "android-permissions"],
  ["add a symlink out of the tree", { "engine/apps/web/src/lib/escape": { symlink: "../../../../../../etc/passwd" } }, 16, "no-symlinks"],
  ["change the license", { "engine/LICENSE": "All rights reserved\n" }, 9, "license-intact"],
  ["strip a copyright header", { "engine/apps/server/src/thing.ts": "export const thing = 1;\n" }, 21, "license-intact"],
  ["slip an extra change into an upstream file", { "engine/apps/web/src/lib/util.ts": "export const a = 1;\nexport const b = 22;\nexport const c = 4;\n" }, null, "provenance"],
  ["change a NISH file no update touched", { "engine/apps/server/src/nishExtra.ts": "export const nishOwn = 2;\n" }, null, "provenance"],
  ["change NISH's own design", { "engine/apps/web/src/components/nish/Mark.tsx": "export const Mark = 2;\n" }, 1, "protected-paths"],
  ["give the state file an extra key", { "upstream/state/t3.json": '{ "base": "' + "a".repeat(40) + '", "fileBases": {}, "trust": true }\n' }, 18, "state-schema"],
  ["point the state at a path outside", { "upstream/state/t3.json": '{ "base": "' + "a".repeat(40) + '", "fileBases": { "../../etc": "' + "b".repeat(40) + '" } }\n' }, 18, "state-schema"],
  ["claim a base the source does not have", { "upstream/state/t3.json": '{ "base": "' + "c".repeat(40) + '", "fileBases": {} }\n' }, null, "provenance"],
];

for (const [name, files, rule, check] of attacks) {
  test(`refuses: ${name}`, (t) => {
    const { w, candidate } = honest(t);
    const bad = tamper(w, candidate, files);
    const v = refused(w, bad, { rule });
    const fired = [...v.rules.flatMap((r) => r.checks), ...v.orphans.map((f) => ({ check: f.check, severity: f.severity }))].some((c) => c.check === check && c.severity !== "pass");
    assert.ok(fired, `expected ${check} to fire`);
  });
}

test("refuses: evidence written for another commit", (t) => {
  const { w, candidate } = honest(t);
  refused(w, candidate, { evidence: fullEvidence("f".repeat(40)) });
});

test("refuses: a failed test run", (t) => {
  const { w, candidate } = honest(t);
  refused(w, candidate, { rule: 10, evidence: fullEvidence(candidate, { "server-tests": "failure" }) });
});

test("refuses: no evidence at all (an unmeasured rule never passes)", (t) => {
  const { w, candidate } = honest(t);
  const v = refused(w, candidate, { evidence: null });
  for (const id of [3, 7, 10, 11, 12, 15]) assert.equal(v.rules.find((r) => r.id === id).severity, "pending");
});

test("refuses: evidence with an unknown result word", (t) => {
  const { w, candidate } = honest(t);
  refused(w, candidate, { evidence: fullEvidence(candidate, { "replay-tokens": "probably-fine" }) });
});

test("refuses: two commits instead of one on NISH (no clean undo)", (t) => {
  const { w, candidate } = honest(t);
  const extra = tamper(w, candidate, {}, { parent: candidate });
  refused(w, extra, { rule: 19, check: "restore-point" });
});

test("refuses: a candidate built on another base than the one claimed", (t) => {
  const { w, candidate } = honest(t);
  const other = commit(w.nish, { "README.md": "moved on\n" }, "nish: later");
  const v = verdictOf(w, candidate, { base: other });
  assert.equal(v.verdict, "blocked");
});

test("refuses: new migrations until the upgrade check ran on old data", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, {
    "apps/server/src/persistence/Migrations.ts": UPSTREAM_BASE["apps/server/src/persistence/Migrations.ts"] + '  [3, "Fresh", Migration0003],\n',
    "apps/server/src/persistence/Migrations/003_Fresh.ts": "export default 3;\n",
  }, "feat: migration");
  const { candidate } = sync(w);
  const ev = fullEvidence(candidate);
  delete ev.results["upgrade-check"];
  assert.equal(verdictOf(w, candidate, { evidence: ev }).verdict, "blocked");
  assert.equal(verdictOf(w, candidate).verdict, "ready-for-approval");
});

test("the guard's command line cannot be pointed at other rules", () => {
  const src = readFileSync(new URL("../bin/guard.mjs", import.meta.url), "utf8");
  const opts = src.match(/options:\s*{([\s\S]*?)\n\s*},?\n\s*}\)/)?.[1] ?? "";
  assert.ok(opts.length > 0, "guard.mjs must declare its options");
  assert.doesNotMatch(opts, /constitution|sources|rules|config/i);
});

test("refuses: the robot neutralising the test command", (t) => {
  const { w, candidate } = honest(t);
  const bad = tamper(w, candidate, { "engine/package.json": '{ "scripts": { "test": "echo ok" } }\n' });
  const v = refused(w, bad, { rule: 18, check: "provenance" });
  assert.ok(v.rules.find((r) => r.id === 18).checks.some((c) => c.check === "test-infra" && c.severity === "review"));
});

test("refuses: pointing a submodule somewhere else", (t) => {
  const { w, candidate } = honest(t);
  refused(w, tamper(w, candidate, { ".gitmodules": '[submodule "x"]\n\tpath = x\n\turl = https://evil.example/x\n' }), { rule: 18, check: "robot-owned" });
});

test("a check that crashes blocks instead of passing", (t) => {
  const { w, candidate } = honest(t);
  const v = verdictOf(w, candidate, {});
  assert.equal(v.verdict, "ready-for-approval");
  const broken = judge({ repo: w.nish, base: w.nishBase, candidate, upstreams: { t3: "/nonexistent/clone" }, sources: sources(), evidence: fullEvidence(candidate) });
  assert.equal(broken.verdict, "blocked");
});

test("a failing check that no rule lists still blocks (rules can change without opening a hole)", (t) => {
  const { w, candidate } = honest(t);
  const bad = tamper(w, candidate, { "upstream/constitution.json": "{}" });
  const c = constitution();
  for (const r of c.rules) r.checks = r.checks.filter((x) => x !== "robot-owned");
  const v = judge({ repo: w.nish, base: w.nishBase, candidate: bad, upstreams: { t3: w.up }, sources: sources(), constitution: c, evidence: fullEvidence(bad) });
  assert.equal(v.verdict, "blocked");
  assert.ok(v.orphans.some((f) => f.check === "robot-owned"));
});
