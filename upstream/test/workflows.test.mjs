// The robot's workflows, read as text: who may write, where, and what never appears. A change that widens them
// fails here before it can run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../../.github/workflows/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), "utf8");
const robotFiles = readdirSync(dir).filter((f) => f.startsWith("nish-upstream"));

/** Splits a workflow into its jobs by their two-space-indented names under `jobs:`. */
function jobs(text) {
  const body = text.slice(text.indexOf("\njobs:\n") + 7);
  const out = {};
  let name = null;
  for (const line of body.split("\n")) {
    const m = /^  ([a-z0-9-]+):\s*$/.exec(line);
    if (m) { name = m[1]; out[name] = ""; continue; }
    if (name) out[name] += line + "\n";
  }
  return out;
}

test("the robot's workflows exist", () => {
  assert.deepEqual(robotFiles.sort(), ["nish-upstream-promote.yml", "nish-upstream-rollback.yml", "nish-upstream.yml"]);
});

for (const f of robotFiles) {
  test(`${f}: nothing is granted at the top, every action is pinned, no cache`, () => {
    const t = read(f);
    assert.match(t, /\npermissions: \{\}\n/);
    for (const m of t.matchAll(/uses:\s*([^\s#]+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} is not pinned to a commit`);
    assert.doesNotMatch(t, /actions\/cache|cache:\s*true/);
    assert.doesNotMatch(t, /gh release|softprops|action-gh-release|pull_request_target|workflow_run/);
    assert.doesNotMatch(t, /gh pr merge|--admin|auto-merge|auto_merge/);
  });
}

test("nish-upstream.yml: only the quarantine job writes, and only to upstream/ branches", () => {
  const j = jobs(read("nish-upstream.yml"));
  for (const [name, body] of Object.entries(j)) {
    const writes = /contents:\s*write|pull-requests:\s*write|actions:\s*write/.test(body);
    assert.equal(writes, name === "quarantine-branch", `${name} ${writes ? "writes" : "does not write"}`);
  }
  const q = j["quarantine-branch"];
  assert.match(q, /github\.event_name != 'push'/, "a trial run never pushes");
  assert.match(q, /\^refs\/heads\/upstream\/\(t3\|buddy\)-\[0-9\]\{8\}-\[0-9a-f\]\{8\}\$/);
  const pushes = [...q.matchAll(/git push[^\n]*/g)].map((m) => m[0]);
  assert.equal(pushes.length, 1);
  assert.match(pushes[0], /"\$cand:\$ref"$/);
});

test("nish-upstream.yml: the jobs that run upstream code have no secrets, no token and cannot write", () => {
  const j = jobs(read("nish-upstream.yml"));
  for (const name of ["refine", "tests-candidate", "tests-base"]) {
    const v = j[name];
    assert.ok(v, `${name} exists`);
    assert.doesNotMatch(v, /secrets\./, name);
    assert.match(v, /permissions:\n\s+contents: read\n\s+steps:/, `${name} is read-only`);
    assert.doesNotMatch(v, /GITHUB_TOKEN|github\.token/, name);
    assert.doesNotMatch(v, /persist-credentials: true/, name);
  }
});

test("nish-upstream.yml: the judge never runs upstream code; it judges with the robot's own copy", () => {
  const judge = jobs(read("nish-upstream.yml")).judge;
  assert.doesNotMatch(judge, /ENGINE_INSTALL|vp (install|test|run)|setup-vp|run-tests\.sh/);
  assert.match(judge, /node robot\/upstream\/bin\/evidence\.mjs/);
  assert.match(judge, /node robot\/upstream\/bin\/guard\.mjs/);
  for (const m of judge.matchAll(/node (\S+)/g)) assert.match(m[1], /^(robot\/upstream\/bin\/|-[pe]$)/, `judge runs ${m[1]}`);
});

test("promote and rollback: by hand only, with a confirmation, and they open pull requests instead of merging", () => {
  for (const f of ["nish-upstream-promote.yml", "nish-upstream-rollback.yml"]) {
    const t = read(f);
    const on = t.slice(t.indexOf("\non:\n"), t.indexOf("\npermissions:"));
    assert.match(on, /workflow_dispatch/);
    assert.doesNotMatch(on, /push|schedule|pull_request|workflow_run/);
    assert.match(t, /أوافق/);
    assert.match(t, /gh pr create/);
    for (const m of t.matchAll(/git push[^\n]*/g)) assert.match(m[0], /refs\/heads\/\$branch/);
  }
  assert.match(read("nish-upstream-promote.yml"), /verdict !== "ready-for-approval"/);
});
