// The sync: what it takes, what it holds back, and that the guard can explain every change it makes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gitRaw } from "../lib/util.mjs";
import { compile } from "../lib/checks.mjs";
import { planSync, writeCandidate } from "../lib/merge.mjs";
import { judge } from "../lib/guard.mjs";
import { makeWorld, commit, g, constitution, sources, fullEvidence, UPSTREAM_BASE } from "./fixture.mjs";

export function sync(w, { ours = w.nishBase, hold = new Map() } = {}) {
  const target = g(w.up, "rev-parse", "HEAD");
  const state = JSON.parse(gitRaw(w.nish, ["show", `${ours}:upstream/state/t3.json`]));
  const plan = planSync({ repo: w.nish, ours, upstream: w.up, state, source: sources().t3, rules: compile(constitution()), target, hold });
  const candidate = writeCandidate({ repo: w.nish, ours, plan, sourceId: "t3", message: "sync" });
  return { plan, candidate, target };
}
export const verdictOf = (w, candidate, extra = {}) =>
  judge({ repo: w.nish, base: extra.base ?? w.nishBase, candidate, upstreams: { t3: w.up }, sources: sources(), evidence: "evidence" in extra ? extra.evidence : fullEvidence(candidate) });
const show = (w, rev, p) => gitRaw(w.nish, ["show", `${rev}:${p}`]).toString();
const status = (plan, subject) => plan.commits.find((c) => c.subject === subject)?.status;

test("a clean upstream fix is taken word for word, and the guard explains it", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/lib/util.ts": "export const a = 1;\nexport const b = 22;\nexport const c = 3;\n" }, "fix: b");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "fix: b"), "taken");
  assert.equal(show(w, candidate, "engine/apps/web/src/lib/util.ts"), "export const a = 1;\nexport const b = 22;\nexport const c = 3;\n");
  const v = verdictOf(w, candidate);
  assert.equal(v.verdict, "ready-for-approval", JSON.stringify(v.rules.filter((r) => r.severity !== "pass"), null, 1));
});

test("an upstream change merges into a file NISH changed elsewhere in it", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/components/ChatView.tsx": "export const Chat = () => null;\nconst one = 1;\nconst two = 2;\nconst three = 33;\n" }, "fix: three");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "fix: three"), "taken");
  assert.equal(show(w, candidate, "engine/apps/web/src/components/ChatView.tsx"), "export const Chat = () => 'NISH';\nconst one = 1;\nconst two = 2;\nconst three = 33;\n");
  const v = verdictOf(w, candidate);
  assert.equal(v.verdict, "ready-for-approval");
  assert.equal(v.rules.find((r) => r.id === 1).severity, "review", "a NISH-changed screen needs the owner's eye");
});

test("a conflict quarantines its commit and every commit tied to it by a file, and keeps the rest", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/components/ChatView.tsx": "export const Chat = () => 'T3';\nconst one = 1;\nconst two = 2;\nconst three = 3;\n" }, "feat: clash");
  commit(w.up, { "apps/web/src/components/ChatView.tsx": "export const Chat = () => 'T3';\nconst one = 1;\nconst two = 2;\nconst three = 4;\n", "apps/web/src/lib/other.ts": "export const o = 2;\n" }, "fix: tied");
  commit(w.up, { "apps/web/src/lib/util.ts": "export const a = 9;\nexport const b = 2;\nexport const c = 3;\n" }, "fix: free");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "feat: clash"), "quarantined");
  assert.equal(status(plan, "fix: tied"), "quarantined");
  assert.equal(plan.commits.find((c) => c.subject === "fix: tied").reason.direct, true);
  assert.equal(status(plan, "fix: free"), "taken");
  assert.equal(show(w, candidate, "engine/apps/web/src/lib/other.ts"), "export const o = 1;\n", "a file of a quarantined commit stays as NISH has it");
  assert.equal(show(w, candidate, "engine/apps/web/src/lib/util.ts"), "export const a = 9;\nexport const b = 2;\nexport const c = 3;\n");
  const state = JSON.parse(show(w, candidate, "upstream/state/t3.json"));
  assert.equal(state.fileBases["engine/apps/web/src/lib/other.ts"] ?? state.base, w.upBase, "held files keep their old base so they are offered again");
  assert.equal(verdictOf(w, candidate).verdict, "ready-for-approval");
});

test("closure: a commit sharing only a file with a quarantined one is held too", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/components/ChatView.tsx": "export const Chat = () => 'T3';\nconst one = 1;\nconst two = 2;\nconst three = 3;\n", "apps/web/src/lib/other.ts": "export const o = 3;\n" }, "feat: clash and other");
  commit(w.up, { "apps/web/src/lib/other.ts": "export const o = 3;\nexport const p = 1;\n" }, "feat: builds on other");
  const { plan } = sync(w);
  const c = plan.commits.find((x) => x.subject === "feat: builds on other");
  assert.equal(c.status, "quarantined");
  assert.equal(c.reason.direct, false);
});

test("held changes come back next time, and are taken once NISH resolves the clash", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  const clash = "export const Chat = () => 'T3';\nconst one = 1;\nconst two = 2;\nconst three = 3;\n";
  commit(w.up, { "apps/web/src/components/ChatView.tsx": clash }, "feat: clash");
  const first = sync(w);
  assert.equal(status(first.plan, "feat: clash"), "quarantined");
  // The owner accepts the first candidate, then resolves the clash by hand.
  g(w.nish, "checkout", "-q", "main"); g(w.nish, "merge", "-q", "--ff-only", first.candidate);
  const resolved = commit(w.nish, { "engine/apps/web/src/components/ChatView.tsx": clash }, "nish: take upstream chat");
  const second = sync(w, { ours: resolved });
  assert.equal(status(second.plan, "feat: clash"), "taken", "offered again and now clean");
  assert.equal(verdictOf(w, second.candidate, { base: resolved }).verdict, "ready-for-approval");
});

test("protected NISH files keep NISH's version; the rest of the commit is taken", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  // Upstream adds a file at a path NISH protects only through its own folder: use the sidebar rule.
  commit(w.up, { "apps/web/src/components/Sidebar.tsx": "upstream sidebar\n" }, "base sidebar");
  const w2 = sync(w);
  g(w.nish, "checkout", "-q", "main"); g(w.nish, "merge", "-q", "--ff-only", w2.candidate);
  const ours = g(w.nish, "rev-parse", "HEAD");
  // The sidebar is protected, so it was never taken: NISH has no copy, and the upstream file is held.
  commit(w.up, { "apps/web/src/components/Sidebar.tsx": "upstream sidebar 2\n", "apps/web/src/lib/util.ts": "export const a = 5;\nexport const b = 2;\nexport const c = 3;\n" }, "feat: sidebar and util");
  const { plan, candidate } = sync(w, { ours });
  const c = plan.commits.find((x) => x.subject === "feat: sidebar and util");
  assert.equal(c.status, "adapted");
  assert.deepEqual(c.keptNish, ["engine/apps/web/src/components/Sidebar.tsx"]);
  assert.equal(gitRaw(w.nish, ["show", `${candidate}:engine/apps/web/src/components/Sidebar.tsx`], { allowFail: true }).status !== 0, true);
  assert.equal(verdictOf(w, candidate, { base: ours }).verdict, "ready-for-approval");
});

test("an upstream file landing on a path NISH added (outside its protected folders) is a conflict, not an overwrite", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/server/src/nishExtra.ts": "upstream thing\n", "apps/web/src/lib/util.ts": "export const a = 7;\nexport const b = 2;\nexport const c = 3;\n" }, "feat: collide");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "feat: collide"), "quarantined");
  assert.equal(show(w, candidate, "engine/apps/server/src/nishExtra.ts"), "export const nishOwn = 1;\n");
});

test("vendored reference trees the source config excludes never move", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { ".repos/big/file.txt": "changed\n" }, "chore: bump vendored");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "chore: bump vendored"), "outside-nish");
  assert.equal(show(w, candidate, "engine/.repos/big/file.txt"), "vendored\n");
});

test("a source that rewrote its history stops the robot", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  g(w.up, "checkout", "-q", "--orphan", "other"); g(w.up, "rm", "-rqf", ".");
  commit(w.up, { "x.txt": "new history\n" }, "rewrite");
  assert.throws(() => sync(w), /أعاد كتابة تاريخه/);
});

test("an upstream migration that reuses a number NISH shipped is reported as a structural blocker", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  // NISH shipped migration 3; upstream then adds its own 3.
  const ours = commit(w.nish, { "engine/apps/server/src/persistence/Migrations.ts": UPSTREAM_BASE["apps/server/src/persistence/Migrations.ts"] + '  [3, "Canvas", Migration0003],\n' }, "nish: canvas migration");
  commit(w.up, { "apps/server/src/persistence/Migrations.ts": UPSTREAM_BASE["apps/server/src/persistence/Migrations.ts"] + '  [3, "Indexes", () => import("./Migrations/003_Indexes.ts")],\n' }, "feat: migration 3");
  const { plan } = sync(w, { ours });
  assert.deepEqual(plan.structural, [{ kind: "migration-id", id: 3, nish: "Canvas", upstream: "Indexes" }]);
  assert.equal(status(plan, "feat: migration 3"), "quarantined");
});

test("nothing new upstream: the state says so and the candidate changes only nothing", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  const { plan, candidate } = sync(w);
  assert.equal(plan.commits.length, 0);
  assert.equal(g(w.nish, "diff", "--stat", w.nishBase, candidate), "");
});

test("in a protected NISH folder, an upstream file on the same path is kept out as well", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "nish/engine/brand-desktop.mjs": "upstream thing\n" }, "feat: into nish folder");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "feat: into nish folder"), "adapted");
  assert.match(show(w, candidate, "engine/nish/engine/brand-desktop.mjs"), /T3CODE_TELEMETRY_ENABLED/);
});

test("a file the compiler blames is held with its commits, and the rest still comes", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/web/src/lib/util.ts": "export const a = 1;\nexport const b = 5;\nexport const c = 3;\n" }, "feat: util");
  commit(w.up, { "apps/web/src/lib/other.ts": "export const o = 9;\n" }, "fix: other");
  const { plan, candidate } = sync(w, { hold: new Map([["engine/apps/web/src/lib/util.ts", "المترجم: TS2305"]]) });
  const c = plan.commits.find((x) => x.subject === "feat: util");
  assert.equal(c.status, "quarantined");
  assert.equal(c.reason.problems[0].check, "typecheck");
  assert.equal(status(plan, "fix: other"), "taken");
  assert.equal(show(w, candidate, "engine/apps/web/src/lib/util.ts"), UPSTREAM_BASE["apps/web/src/lib/util.ts"]);
  assert.equal(verdictOf(w, candidate).verdict, "ready-for-approval");
});

test("a change to a migration's test is not a change to the migration", (t) => {
  const w = makeWorld(); t.after(w.cleanup);
  commit(w.up, { "apps/server/src/persistence/Migrations/001_Init.test.ts": 'it("init", () => {});\n' }, "test: migration 1");
  const { plan, candidate } = sync(w);
  assert.equal(status(plan, "test: migration 1"), "taken");
  assert.equal(verdictOf(w, candidate).verdict, "ready-for-approval");
});
