#!/usr/bin/env node
// The compiler loop. Type-checks NISH as it is, then each candidate; every new error is traced to the files the
// update changed, those are held back, and the candidate is built again, until no new error is left or nothing
// more can be held. Runs where the engine's dependencies can be installed (the robot's untrusted CI job).
//   node upstream/bin/refine.mjs --repo nish --ours <sha> --source t3 --upstream up.git --out out \
//     --install "vp install ..." [--projects engine/apps/server,engine/apps/web] [--max 8]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { git } from "../lib/util.mjs";
import { parseTscErrors, newErrors, blame } from "../lib/refine.mjs";

const { values: a } = parseArgs({
  options: {
    repo: { type: "string" }, ours: { type: "string" }, source: { type: "string", default: "t3" },
    upstream: { type: "string" }, out: { type: "string" }, install: { type: "string" },
    projects: { type: "string", default: "engine/apps/server,engine/apps/web" },
    tsc: { type: "string", default: "../../node_modules/.bin/effect-tsgo tsc --noEmit -p tsconfig.json" },
    max: { type: "string", default: "8" },
  },
});
const repo = resolve(a.repo), out = resolve(a.out), wt = resolve(out, "..", "refine-worktree");
const projects = a.projects.split(",").filter(Boolean);
const robot = new URL("./sync.mjs", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const log = (...m) => console.log("[refine]", ...m);

const sh = (cmd, cwd, timeoutMs = 30 * 60_000) => {
  const r = spawnSync("bash", ["-c", cmd], { cwd, encoding: "utf8", maxBuffer: 1 << 28, timeout: timeoutMs });
  return { exit: r.status ?? 124, output: (r.stdout ?? "") + (r.stderr ?? "") };
};

let installedAt = null;
function checkout(commit) {
  if (!existsSync(wt)) git(repo, ["worktree", "add", "--force", "--detach", wt, commit]);
  else git(wt, ["checkout", "-q", "--force", "--detach", commit]);
  const needInstall = installedAt === null || git(repo, ["diff", "--name-only", installedAt, commit, "--", "*package.json", "*pnpm-lock.yaml", "*pnpm-workspace.yaml"]).trim() !== "";
  if (needInstall) {
    log("installing for", commit.slice(0, 8));
    const r = sh(a.install, join(wt, "engine"), 40 * 60_000);
    if (r.exit !== 0) { log(r.output.slice(-4000)); throw new Error("install failed"); }
    installedAt = commit;
  }
}
const typecheck = () => Object.fromEntries(projects.map((p) => { log("typecheck", p); return [p, sh(a.tsc, join(wt, p), 20 * 60_000)]; }));
const errorsOf = (runs) => Object.fromEntries(Object.entries(runs).map(([p, r]) => [p, parseTscErrors(r.output, p)]));

checkout(a.ours);
const baseRuns = typecheck();
writeFileSync(join(out, "typecheck-base.json"), JSON.stringify(baseRuns));
const baseErrors = errorsOf(baseRuns);

const hold = [];
const holdFile = join(out, "hold.json");
const iterations = [];
let final = null;
for (let i = 1; i <= Number(a.max); i++) {
  writeFileSync(holdFile, JSON.stringify(hold, null, 2));
  const dir = join(out, `iter-${i}`);
  const r = spawnSync(process.execPath, [robot, "--repo", repo, "--ours", a.ours, "--source", a.source, "--upstream", a.upstream, "--out", dir, "--hold", holdFile], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (r.status !== 0) throw new Error(`sync failed in round ${i}`);
  const candidate = readFileSync(join(dir, "candidate.txt"), "utf8").trim();
  checkout(candidate);
  const runs = typecheck();
  const fresh = Object.entries(errorsOf(runs)).flatMap(([p, errs]) => newErrors(baseErrors[p] ?? [], errs));
  const stopped = Object.entries(runs).filter(([p, run]) => run.exit !== 0 && errorsOf({ [p]: run })[p].length === 0).map(([p]) => p);
  const plan = JSON.parse(readFileSync(join(dir, "plan.json"), "utf8"));
  const { hold: more, untraced } = blame(wt, fresh, new Set(plan.writes));
  const known = new Set(hold.map((h) => h.path));
  const added = more.filter((h) => !known.has(h.path));
  hold.push(...added);
  iterations.push({ round: i, candidate, taken: plan.commits.filter((c) => c.status === "taken" || c.status === "adapted").length, newErrors: fresh.length, held: added.map((h) => h.path), untraced: untraced.length, checkerStopped: stopped });
  log(`round ${i}: ${fresh.length} new errors, holding ${added.length} more, ${untraced.length} untraced`);
  final = { dir, candidate, runs };
  if (fresh.length === 0 || added.length === 0 || stopped.length) break;
}

// The last round is the candidate; its typecheck runs travel with it for the judge to compare.
for (const f of ["candidate.txt", "plan.json", "ledger.json", "summary.json", "report.md", "ours.txt", "guard.json"]) {
  if (existsSync(join(final.dir, f))) cpSync(join(final.dir, f), join(out, f));
}
writeFileSync(join(out, "typecheck-candidate.json"), JSON.stringify(final.runs));
writeFileSync(join(out, "refine.json"), JSON.stringify({ iterations, held: hold }, null, 2));
for (const it of iterations) rmSync(join(out, `iter-${it.round}`), { recursive: true, force: true });
log("done:", JSON.stringify(iterations.at(-1)));
