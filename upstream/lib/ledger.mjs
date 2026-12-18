// What each upstream commit is, what it touches, and what kind of risk it carries. Deterministic: the same commit
// always gets the same row, so two runs can be compared and a report can be checked by hand.
import { git, splitZ, matcher } from "./util.mjs";

const TYPE_RE = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*/;
const PR_RE = /\(#(\d+)\)\s*$/m;

/** First-parent commits after `from` up to `to`, oldest first, with their changed paths (no rename folding). */
export function listCommits(upstreamDir, from, to) {
  const shas = git(upstreamDir, ["rev-list", "--first-parent", "--reverse", `${from}..${to}`]).split("\n").filter(Boolean);
  if (shas.length === 0) return [];
  const meta = git(upstreamDir, ["log", "--first-parent", "--reverse", "--format=%H%x1f%P%x1f%aI%x1f%an%x1f%s%x1f%b%x1e", `${from}..${to}`]);
  const bySha = new Map();
  for (const rec of meta.split("\x1e")) {
    const [sha, parents, date, author, subject, body = ""] = rec.replace(/^\n/, "").split("\x1f");
    if (sha) bySha.set(sha, { sha, parent: parents.split(" ")[0], date, author, subject, body: body.trim() });
  }
  return shas.map((sha) => {
    const c = bySha.get(sha);
    // Against the first parent: on a first-parent chain that is exactly what the commit brought to the branch.
    c.files = changedFiles(upstreamDir, c.parent, sha);
    return c;
  });
}

/** Paths that differ between two commits, with their status letter (A, M, D, T). Trees only: no blobs fetched. */
export function changedFiles(dir, a, b) {
  const f = splitZ(git(dir, ["diff-tree", "-r", "-z", "--no-renames", "--name-status", a, b]));
  const files = [];
  for (let i = 0; i + 1 < f.length; i += 2) files.push({ status: f[i][0], path: f[i + 1] });
  return files;
}

const RISK_RULES = [
  ["migration", (p) => /\/persistence\/Migrations\//.test(p) || /\/Migrations\.ts$/.test(p)],
  ["auth", (p) => /(^|\/)auth\/|credential|keychain|oauth|login|secretstore/i.test(p)],
  ["telemetry", (p) => /telemetry|analytics/i.test(p)],
  ["provider", (p) => /\/provider\/|\/orchestration-v2\/Adapters\//.test(p)],
  ["prompt", (p) => /prompt|instructions|agentContextBudget/i.test(p)],
  ["dependencies", (p) => /(^|\/)package\.json$|pnpm-lock\.yaml$|build\.gradle(\.kts)?$|Cargo\.(toml|lock)$/.test(p)],
  ["ci", (p) => /(^|\/)\.github\//.test(p)],
  ["license", (p) => /(^|\/)(LICENSE|NOTICE|COPYING)[^/]*$|third-party-licenses/i.test(p)],
  ["ui", (p) => /apps\/(web|mobile|desktop)\/src\/.*\.(tsx|css)$/.test(p)],
  ["tests", (p) => /\.(test|spec)\.[cm]?[jt]sx?$|__tests__|Test\.java$/.test(p)],
];

/** Classifies a commit from its subject and the paths it touched (already mapped into this repository). */
export function classify(commit, mappedPaths) {
  const m = TYPE_RE.exec(commit.subject);
  const pr = PR_RE.exec(commit.subject) ?? PR_RE.exec(commit.body);
  const risks = new Set();
  for (const p of mappedPaths) for (const [tag, test] of RISK_RULES) if (test(p)) risks.add(tag);
  const onlyTests = mappedPaths.length > 0 && mappedPaths.every((p) => RISK_RULES.find(([t]) => t === "tests")[1](p));
  return {
    type: m ? m[1].toLowerCase() : "other",
    scope: m?.[2] ?? null,
    breaking: Boolean(m?.[3]) || /BREAKING CHANGE/.test(commit.body),
    pr: pr ? Number(pr[1]) : null,
    risks: [...risks].sort(),
    addsTests: commit.files.some((f) => f.status === "A" && /\.(test|spec)\./.test(f.path)),
    onlyTests,
  };
}

/** Maps an upstream path into this repository, or null when the source configuration leaves it out. */
export function pathMapper(source) {
  const inc = matcher(source.include ?? ["**"]);
  const exclude = source.exclude ?? [];
  const exc = matcher(exclude.filter((g) => !g.startsWith("!")));
  const keep = matcher(exclude.filter((g) => g.startsWith("!")).map((g) => g.slice(1)));
  return (upPath) => {
    if (!inc(upPath) || (exc(upPath) && !keep(upPath))) return null;
    return (source.prefix ?? "") + upPath;
  };
}
