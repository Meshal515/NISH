// Evidence and the compiler loop: only new failures count, and nothing missing or hollow passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compareTests, compareTypecheck, compareCheckOutput, budgetFromReport, compareBundle } from "../lib/evidence.mjs";
import { parseTscErrors, newErrors, blame } from "../lib/refine.mjs";
import { write } from "./fixture.mjs";

const report = (tests) => ({
  testResults: Object.entries(tests).map(([file, list]) => ({
    name: `/home/runner/work/NISH/NISH/nish/engine/${file}`,
    status: list.some(([, s]) => s === "failed") ? "failed" : "passed",
    assertionResults: list.map(([title, status]) => ({ title, fullName: title, status, ancestorTitles: [] })),
  })),
});
const many = (n, fail = []) => Array.from({ length: n }, (_, i) => [`t${i}`, fail.includes(i) ? "failed" : "passed"]);

test("a failure NISH already had does not block; a new one does", () => {
  const base = report({ "apps/server/src/a.test.ts": many(20, [3]) });
  assert.equal(compareTests(base, report({ "apps/server/src/a.test.ts": many(20, [3]) })).result, "success");
  const worse = compareTests(base, report({ "apps/server/src/a.test.ts": many(20, [3, 7]) }));
  assert.equal(worse.result, "failure");
  assert.match(worse.detail.join("\n"), /t7/);
});

test("tests that vanish are a failure, not a pass", () => {
  const base = report({ "apps/server/src/a.test.ts": many(100) });
  assert.equal(compareTests(base, report({ "apps/server/src/a.test.ts": many(50) })).result, "failure");
  assert.equal(compareTests(base, report({})).result, "failure");
});

test("no report, or not a report, is never success", () => {
  assert.equal(compareTests(null, null).result, "missing");
  assert.equal(compareTests(null, { hello: 1 }).result, "missing");
});

test("a test file that crashed counts as a failure even with no failed assertion", () => {
  const base = report({ "a.test.ts": many(5) });
  const cand = report({ "a.test.ts": many(5) });
  cand.testResults[0].status = "failed";
  assert.equal(compareTests(base, cand).result, "failure");
});

test("the same failure twice in the candidate but once before is one new failure", () => {
  const base = { testResults: [{ name: "x/engine/a.test.ts", status: "failed", assertionResults: [{ title: "t", fullName: "t", status: "failed" }, { title: "u", fullName: "u", status: "passed" }] }] };
  const cand = { testResults: [{ name: "x/engine/a.test.ts", status: "failed", assertionResults: [{ title: "t", fullName: "t", status: "failed" }, { title: "t", fullName: "t", status: "failed" }] }] };
  assert.equal(compareTests(base, cand).result, "failure");
});

const tsc = (lines) => lines.join("\n");
const parse = (text, project) => parseTscErrors(text, project);

test("type errors: line moves are not new, new ones are", () => {
  const base = { "engine/apps/web": { exit: 2, output: tsc(["src/a.ts(10,1): error TS2322: Type 'x' is not assignable."]) } };
  const moved = { "engine/apps/web": { exit: 2, output: tsc(["src/a.ts(14,1): error TS2322: Type 'x' is not assignable."]) } };
  assert.equal(compareTypecheck(base, moved, parse).result, "success");
  const fresh = { "engine/apps/web": { exit: 2, output: tsc(["src/a.ts(14,1): error TS2322: Type 'x' is not assignable.", "src/b.ts(1,1): error TS2305: Module has no exported member 'y'."]) } };
  assert.equal(compareTypecheck(base, fresh, parse).result, "failure");
});

test("a checker that stopped without readable errors did not pass", () => {
  assert.equal(compareTypecheck({}, { "engine/apps/web": { exit: 1, output: "Segmentation fault" } }, parse).result, "failure");
  assert.equal(compareTypecheck({}, {}, parse).result, "missing");
});

test("tsc lines, including GitHub log timestamps and wrapped messages, become repository paths", () => {
  const errs = parseTscErrors(
    "2026-12-18T00:01:02.1234567Z ../../packages/shared/src/x.ts(3,5): error TS2322: Type 'a'\n    is not assignable to 'b'.\nsrc/y.tsx(1,1): error TS2307: Cannot find module './z'.",
    "engine/apps/web",
  );
  assert.deepEqual(errs.map((e) => e.file), ["engine/packages/shared/src/x.ts", "engine/apps/web/src/y.tsx"]);
  assert.match(errs[0].message, /is not assignable to 'b'/);
  assert.equal(newErrors(errs, errs).length, 0);
});

test("other checks: the same failure before and after passes, a new problem line fails", () => {
  const base = { exit: 1, output: "apps/mobile: GT CLI is missing.\n" };
  assert.equal(compareCheckOutput(base, { exit: 1, output: "apps/mobile: GT CLI is missing.\n" }).result, "success");
  assert.equal(compareCheckOutput(base, { exit: 1, output: "apps/mobile: GT CLI is missing.\nERROR: ar.json out of date\n" }).result, "failure");
  assert.equal(compareCheckOutput({ exit: 0, output: "" }, { exit: 1, output: "" }).result, "failure");
  assert.equal(compareCheckOutput(base, null).result, "missing");
});

test("the budget test must have run and passed in the candidate", () => {
  const title = "agent context matches the committed budget";
  assert.equal(budgetFromReport(report({ "a.test.ts": [[title, "passed"]] })), "success");
  assert.equal(budgetFromReport(report({ "a.test.ts": [[title, "failed"]] })), "failure");
  assert.equal(budgetFromReport(report({ "a.test.ts": [["other", "passed"]] })), "missing");
});

test("blame: an error in a NISH file is traced through its imports to the upstream file that changed", (t) => {
  const root = mkdtempSync(join(tmpdir(), "nish-blame-")); t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, {
    "engine/packages/contracts/package.json": '{ "name": "@t3tools/contracts" }',
    "engine/packages/contracts/src/index.ts": 'export * from "./thread.ts";\n',
    "engine/packages/contracts/src/thread.ts": "export type T = { a: number };\n",
    "engine/apps/web/package.json": '{ "name": "@t3tools/web" }',
    "engine/apps/web/src/components/nish/Plugins.tsx": 'import { Row } from "~/components/Row";\nimport type { T } from "@t3tools/contracts";\n',
    "engine/apps/web/src/components/Row.tsx": 'import { helper } from "../lib/helper";\nexport const Row = 1;\n',
    "engine/apps/web/src/lib/helper.ts": "export const helper = 1;\n",
  });
  const errors = [{ file: "engine/apps/web/src/components/nish/Plugins.tsx", code: "TS2741", message: "Property 'onGitHub' is missing" }];
  const viaAlias = blame(root, errors, new Set(["engine/apps/web/src/components/Row.tsx"]));
  assert.deepEqual(viaAlias.hold.map((h) => h.path), ["engine/apps/web/src/components/Row.tsx"]);
  const viaPackage = blame(root, errors, new Set(["engine/packages/contracts/src/thread.ts"]));
  assert.deepEqual(viaPackage.hold.map((h) => h.path), ["engine/packages/contracts/src/thread.ts"]);
  const deeper = blame(root, errors, new Set(["engine/apps/web/src/lib/helper.ts"]));
  assert.deepEqual(deeper.hold.map((h) => h.path), ["engine/apps/web/src/lib/helper.ts"]);
  const nothing = blame(root, errors, new Set(["engine/apps/server/src/unrelated.ts"]));
  assert.equal(nothing.hold.length, 0);
  assert.equal(nothing.untraced.length, 1, "an error nothing explains is reported, never dropped");
});

test("blame: a changed file with its own error is held directly", () => {
  const r = blame("/nonexistent", [{ file: "engine/a.ts", code: "TS1", message: "m" }], new Set(["engine/a.ts"]));
  assert.deepEqual(r.hold.map((h) => h.path), ["engine/a.ts"]);
});

test("the web app may not grow more than 2%, nor fail to build", () => {
  const b = { exit: 0, files: 10, jsGzip: 1000, css: 500 };
  assert.equal(compareBundle(b, { ...b, jsGzip: 1015 }).result, "success");
  assert.equal(compareBundle(b, { ...b, jsGzip: 1030 }).result, "failure");
  assert.equal(compareBundle(b, { ...b, css: 600 }).result, "failure");
  assert.equal(compareBundle(b, { exit: 1, files: 0 }).result, "failure");
  assert.equal(compareBundle(b, null).result, "missing");
  assert.equal(compareBundle({ exit: 1, files: 0 }, b).result, "missing");
});
