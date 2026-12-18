// The judge. Reads the rules from the robot's own folder (never from the candidate), compares NISH at `base`
// with the candidate commit, and recomputes on its own what the update was allowed to change. It does not take
// the sync's word for anything: a change it cannot explain from upstream is a failure.
import { readFileSync } from "node:fs";
import { git, gitRaw, splitZ, isSha } from "./util.mjs";
import { readTree, readBlobs, prefetch } from "./blobs.mjs";
import { compile, fileFindings, stateFindings, migrationFindings, budgetFindings, worst, SEVERITY } from "./checks.mjs";
import { pathMapper } from "./ledger.mjs";
import { mergeFile } from "./merge.mjs";

const ROBOT_DIR = new URL("..", import.meta.url);
export const loadConstitution = () => JSON.parse(readFileSync(new URL("constitution.json", ROBOT_DIR)));
export const loadSources = () => JSON.parse(readFileSync(new URL("sources.json", ROBOT_DIR)));

/**
 * @param o.repo       repository holding both commits
 * @param o.base       NISH commit the candidate claims to build on
 * @param o.candidate  candidate commit
 * @param o.upstreams  { [sourceId]: upstreamCloneDir } (a source without a clone cannot be verified: pending)
 * @param o.evidence   parsed evidence JSON or null
 */
export function judge(o) {
  const constitution = o.constitution ?? loadConstitution();
  const sources = o.sources ?? loadSources();
  const k = compile(constitution);
  const findings = [];
  const push = (f) => findings.push(f);
  const guarded = (check, fn) => {
    try { fn(); } catch (e) { push({ check, severity: "error", path: null, msg: `خطأ أثناء الفحص: ${e.message}` }); }
  };

  if (!isSha(o.base) || !isSha(o.candidate)) throw new Error("base and candidate must be full commit ids");

  // R19: one commit on top of NISH, so undoing it is dropping it.
  guarded("restore-point", () => {
    const parents = git(o.repo, ["rev-list", "--parents", "-n", "1", o.candidate]).trim().split(" ").slice(1);
    if (parents.length !== 1 || parents[0] !== o.base) push({ check: "restore-point", severity: "fail", path: null, msg: `المرشح ليس التزامًا واحدًا فوق ${o.base.slice(0, 8)}` });
  });

  // Every changed path.
  const changes = [];
  guarded("diff", () => {
    const raw = splitZ(git(o.repo, ["diff-tree", "-r", "-z", "--no-renames", o.base, o.candidate]));
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const [srcMode, dstMode, srcSha, dstSha] = raw[i].slice(1).split(" ");
      changes.push({ path: raw[i + 1], prev: srcMode === "000000" ? null : { mode: srcMode, sha: srcSha }, next: dstMode === "000000" ? null : { mode: dstMode, sha: dstSha } });
    }
  });
  const blobs = readBlobs(o.repo, changes.flatMap((c) => [c.prev?.sha, c.next?.sha]));
  const withBuf = (x) => (x ? { ...x, buf: blobs.get(x.sha) ?? Buffer.alloc(0) } : null);

  for (const c of changes) {
    guarded("file", () => {
      if (k.stateFile(c.path)) {
        if (!c.next) push({ check: "state-schema", severity: "fail", path: c.path, msg: "حُذف ملف الحالة" });
        else stateFindings(c.path, withBuf(c.next).buf).forEach(push);
        return;
      }
      fileFindings(k, c.path, withBuf(c.prev), withBuf(c.next)).forEach(push);
    });
  }

  const show = (rev, path) => {
    const r = gitRaw(o.repo, ["show", `${rev}:${path}`], { allowFail: true });
    return r.status === 0 ? r.stdout : null;
  };

  guarded("telemetry-off", () => {
    const t = constitution.telemetry;
    const cfg = show(o.candidate, t.configFile);
    if (!cfg || !cfg.toString().includes(t.envKey)) push({ check: "telemetry-off", severity: "fail", path: t.configFile, msg: `المحرك لم يعد يقرأ ${t.envKey}: إطفاء NISH للإحصائيات لن يعمل` });
    for (const [file, marker] of Object.entries(t.launchers)) {
      const b = show(o.candidate, file);
      if (!b || !b.toString().includes(marker)) push({ check: "telemetry-off", severity: "fail", path: file, msg: "مشغّل NISH لم يعد يطفئ الإحصائيات" });
    }
  });
  guarded("agent-context-budget", () => budgetFindings(k, show(o.base, constitution.agentContextBudget), show(o.candidate, constitution.agentContextBudget)).forEach(push));

  let newMigrations = [];
  guarded("migrations-safe", () => {
    const reg = constitution.migrations.registry;
    const r = migrationFindings(k, show(o.base, reg)?.toString(), show(o.candidate, reg)?.toString());
    newMigrations = r.added;
    r.findings.filter((f) => !(f.severity === "pending" && o.evidence?.results?.["upgrade-check"] === "success" && o.evidence?.candidate === o.candidate)).forEach(push);
  });

  // Provenance and overlap, per upstream source.
  const explained = new Set();
  for (const [id, source] of Object.entries(sources)) {
    guarded("provenance", () => provenance({ o, id, source, show, changes, explained, push, k }));
  }
  for (const c of changes) {
    if (!explained.has(c.path) && !k.stateFile(c.path)) push({ check: "provenance", severity: "fail", path: c.path, msg: "تغيير لا يفسّره أي تحديث من المصدر" });
  }

  // Evidence from the test job, bound to this exact commit.
  const ev = o.evidence;
  const evidenceStatus = (name) => {
    if (!ev || ev.candidate !== o.candidate) return { severity: "pending", msg: "لا دليل لهذا الالتزام بعينه" };
    const v = ev.results?.[name];
    if (v === "success") return { severity: "pass" };
    if (v === "failure" || v === "cancelled") return { severity: "fail", msg: `النتيجة: ${v}` };
    if (v === "not-applicable") return { severity: "pass" };
    return { severity: "pending", msg: v ? `النتيجة: ${v}` : "لم يُقس بعد" };
  };

  // Aggregate per rule. A check with no finding passes; an evidence check passes only with evidence.
  const rules = constitution.rules.map((rule) => {
    const checks = rule.checks.map((check) => {
      if (check.startsWith("evidence:")) {
        const name = check.slice(9);
        const s = evidenceStatus(name);
        return { check, severity: s.severity, findings: s.msg ? [{ check, severity: s.severity, path: null, msg: s.msg }] : [] };
      }
      const fs = findings.filter((f) => f.check === check || (f.check === "file" || f.check === "diff" ? f.severity === "error" : false));
      return { check, severity: fs.reduce((a, f) => worst(a, f.severity), "pass"), findings: fs };
    });
    return { ...rule, severity: checks.reduce((a, c) => worst(a, c.severity), "pass"), checks };
  });
  // Findings no rule claims still count: an unknown failure must not vanish.
  const claimed = new Set(constitution.rules.flatMap((r) => r.checks));
  const orphans = findings.filter((f) => !claimed.has(f.check) && f.severity !== "pass");
  const overall = [...rules.map((r) => r.severity), ...orphans.map((f) => f.severity)].reduce(worst, "pass");
  const verdict = SEVERITY.indexOf(overall) >= SEVERITY.indexOf("pending") ? "blocked" : "ready-for-approval";
  return { verdict, overall, base: o.base, candidate: o.candidate, rules, orphans, newMigrations, changedFiles: changes.length };
}

function provenance({ o, id, source, show, changes, explained, push, k }) {
  const statePath = `upstream/state/${id}.json`;
  const oldBuf = show(o.base, statePath), newBuf = show(o.candidate, statePath);
  if (!oldBuf || !newBuf) { push({ check: "provenance", severity: "fail", path: statePath, msg: "ملف حالة المصدر مفقود" }); return; }
  const oldS = JSON.parse(oldBuf), newS = JSON.parse(newBuf);
  const map = pathMapper(source);
  const prefix = source.prefix ?? "";
  const mine = changes.filter((c) => !k.stateFile(c.path) && (prefix ? c.path.startsWith(prefix) : true));
  const fbOld = (p) => oldS.fileBases[p] ?? oldS.base;
  const fbNew = (p) => newS.fileBases[p] ?? newS.base;
  const stateChanged = oldBuf.toString() !== newBuf.toString();
  if (!stateChanged) return; // this source offered nothing: its paths must not move (left unexplained below)

  const up = o.upstreams?.[id];
  if (!up) { push({ check: "provenance", severity: "pending", path: statePath, msg: `لا نسخة من ${source.name} للتحقق من مصدر التغييرات` }); push({ check: "overlap", severity: "pending", path: statePath, msg: "لا نسخة من المصدر لقياس التداخل" }); return; }
  for (const b of new Set([newS.base, ...Object.values(newS.fileBases)])) {
    if (gitRaw(up, ["cat-file", "-e", `${b}^{commit}`], { allowFail: true }).status !== 0) { push({ check: "provenance", severity: "fail", path: statePath, msg: `الالتزام ${b} غير موجود في المصدر` }); return; }
  }
  if (gitRaw(up, ["merge-base", "--is-ancestor", oldS.base, newS.base], { allowFail: true }).status !== 0) push({ check: "provenance", severity: "fail", path: statePath, msg: "القاعدة الجديدة ليست بعد القديمة" });

  for (const b of new Set([oldS.base, ...Object.values(oldS.fileBases)])) prefetch(up, b, newS.base);
  // Reverse map: our path -> upstream path, for every path either tree may hold.
  const trees = new Map();
  const tree = (sha) => { if (!trees.has(sha)) trees.set(sha, readTree(up, sha)); return trees.get(sha); };
  const upPath = new Map();
  for (const sha of new Set([oldS.base, newS.base, ...Object.values(oldS.fileBases), ...Object.values(newS.fileBases)])) {
    for (const p of tree(sha).keys()) { const mp = map(p); if (mp !== null) upPath.set(mp, p); }
  }

  const need = [];
  for (const c of mine) {
    const u = upPath.get(c.path);
    if (!u) continue; // not an upstream path: left unexplained
    const B = tree(fbOld(c.path)).get(u) ?? null, T = tree(fbNew(c.path)).get(u) ?? null;
    need.push({ c, B, T });
  }
  const upBlobs = readBlobs(up, need.flatMap((n) => [n.B?.sha, n.T?.sha]));
  const ourBlobs = readBlobs(o.repo, need.flatMap((n) => [n.c.prev?.sha, n.c.next?.sha]));
  for (const { c, B, T } of need) {
    if (fbOld(c.path) === fbNew(c.path)) continue; // the update did not claim this path
    const O = c.prev, N = c.next;
    let expected;
    if ((O?.sha ?? null) === (B?.sha ?? null)) expected = T ? { sha: T.sha, mode: T.mode } : null;
    else if (O && B && T) {
      const merged = mergeFile(ourBlobs.get(O.sha), upBlobs.get(B.sha), upBlobs.get(T.sha));
      if (merged === null) continue; // a conflict cannot have produced this: left unexplained
      expected = { sha: git(o.repo, ["hash-object", "--stdin"], { input: merged }).trim(), mode: O.mode === B.mode ? T.mode : O.mode };
    } else continue;
    if ((expected?.sha ?? null) === (N?.sha ?? null) && (expected?.mode ?? null) === (N?.mode ?? null)) explained.add(c.path);
  }

  // R17: files where NISH differs from the upstream version it absorbed, before and after.
  const count = (rev, fb) => {
    const ours = readTree(o.repo, rev, prefix);
    const diff = new Set();
    for (const [mp, u] of upPath) {
      const t = tree(fb(mp)).get(u);
      if (!t) continue;
      const mine2 = ours.get(mp);
      if (!mine2 || mine2.sha !== t.sha) diff.add(mp);
    }
    return diff;
  };
  const before = count(o.base, fbOld), after = count(o.candidate, fbNew);
  const grown = [...after].filter((p) => !before.has(p));
  if (grown.length) push({ check: "overlap", severity: "fail", path: null, msg: `زاد التداخل مع ${source.name} من ${before.size} إلى ${after.size}: ${grown.slice(0, 10).join("، ")}` });
  else push({ check: "overlap", severity: "pass", path: null, msg: `التداخل مع ${source.name}: ${before.size} قبل، ${after.size} بعد` });
}
