#!/usr/bin/env node
// Prepares one update from an upstream source as a candidate commit on top of NISH, then judges it.
//   node upstream/bin/sync.mjs --source t3 [--target <ref>] [--ours <ref>] [--upstream <clone>] [--out <dir>]
// Nothing is pushed, merged or published here: the output is a commit id, a ledger and a report.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { git, gitRaw, RobotError } from "../lib/util.mjs";
import { compile } from "../lib/checks.mjs";
import { planSync, writeCandidate } from "../lib/merge.mjs";
import { judge, loadConstitution, loadSources } from "../lib/guard.mjs";
import { renderReport } from "../lib/report.mjs";

const { values: a } = parseArgs({
  options: {
    source: { type: "string" },
    target: { type: "string" },
    ours: { type: "string", default: "HEAD" },
    repo: { type: "string", default: "." },
    upstream: { type: "string" },
    out: { type: "string", default: "upstream-out" },
    evidence: { type: "string" },
    "run-url": { type: "string" },
    hold: { type: "string" },
  },
});

const sources = loadSources();
const source = sources[a.source];
if (!source) throw new RobotError(`مصدر غير معروف: ${a.source}`);
const repo = resolve(a.repo);
const out = resolve(a.out);
mkdirSync(out, { recursive: true });

const upstream = resolve(a.upstream ?? join(out, `${a.source}.git`));
if (!existsSync(upstream)) git(out, ["clone", "--quiet", "--bare", "--filter=blob:none", source.url, upstream]);
else git(upstream, ["fetch", "--quiet", "--filter=blob:none", source.url, `+refs/heads/${source.branch}:refs/heads/${source.branch}`]);
const target = git(upstream, ["rev-parse", "--verify", `${a.target ?? source.branch}^{commit}`]).trim();
const ours = git(repo, ["rev-parse", "--verify", `${a.ours}^{commit}`]).trim();

const stateBuf = gitRaw(repo, ["show", `${ours}:upstream/state/${a.source}.json`]);
const state = JSON.parse(stateBuf);
const constitution = loadConstitution();

const summary = { source: a.source, ours, target, previousBase: state.base };
if (state.base === target && Object.keys(state.fileBases).length === 0) {
  writeFileSync(join(out, "summary.json"), JSON.stringify({ ...summary, verdict: "no-update" }, null, 2));
  writeFileSync(join(out, "report.md"), renderReport({ source, plan: null, guard: { verdict: "no-update", rules: [], orphans: [] } }));
  console.log("no-update");
  process.exit(0);
}

const t0 = Date.now();
const holdList = a.hold && existsSync(a.hold) ? JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(a.hold))) : [];
const hold = new Map(holdList.map((h) => [h.path, h.reason]));
const plan = planSync({ repo, ours, upstream, state, source, rules: compile(constitution), target, hold });
const counts = Object.fromEntries(["taken", "adapted", "quarantined", "already-absorbed", "outside-nish"].map((s) => [s, plan.commits.filter((c) => c.status === s).length]));
const message = [
  `chore(upstream): ${source.name} حتى ${target.slice(0, 8)}`,
  "",
  `مأخوذ ${counts.taken + counts.adapted}، معزول ${counts.quarantined}، من ${plan.commits.length} تحديثًا.`,
  `المصدر: ${source.url}/commit/${target}`,
  "",
  `Upstream-Source: ${a.source}`,
  `Upstream-Target: ${target}`,
].join("\n");
const candidate = writeCandidate({ repo, ours, plan, sourceId: a.source, message });

const evidence = a.evidence && existsSync(a.evidence) ? JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(a.evidence))) : null;
const guard = judge({ repo, base: ours, candidate, upstreams: { [a.source]: upstream }, evidence });

const ledger = plan.commits.map(({ sha, date, subject, type, scope, pr, risks, status, files, keptNish, reason, breaking, addsTests, onlyTests }) => ({ sha, date, subject, type, scope, pr, risks, status, files, keptNish, reason, breaking, addsTests, onlyTests }));
writeFileSync(join(out, "ledger.json"), JSON.stringify(ledger, null, 2));
writeFileSync(join(out, "plan.json"), JSON.stringify({ commits: ledger, writes: plan.writes.map((w) => w.path), heldFiles: plan.heldFiles, structural: plan.structural, features: plan.features }, null, 2));
writeFileSync(join(out, "guard.json"), JSON.stringify(guard, null, 2));
writeFileSync(join(out, "summary.json"), JSON.stringify({ ...summary, candidate, verdict: guard.verdict, counts, heldFiles: plan.heldFiles.length, writes: plan.writes.length, seconds: Math.round((Date.now() - t0) / 1000) }, null, 2));
writeFileSync(join(out, "candidate.txt"), candidate + "\n");
writeFileSync(join(out, "report.md"), renderReport({ source, plan, guard, runUrl: a["run-url"] }));
writeFileSync(join(out, "ours.txt"), ours + "\n");
console.log(JSON.stringify({ candidate, verdict: guard.verdict, counts }, null, 0));
