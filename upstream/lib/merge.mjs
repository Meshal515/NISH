// Brings upstream changes into a copy of NISH, one file at a time, as a three-way merge:
//   base   = the upstream version NISH last absorbed for that file
//   theirs = the upstream version being offered now
//   ours   = what NISH has today
// A file that cannot be merged cleanly, or whose change breaks a rule, is a problem. Every upstream commit that
// touched a problem file is quarantined, and so is every commit sharing a file with a quarantined one, until the
// set stops growing. What is left shares no file with anything quarantined, so it can be taken safely file by
// file. Semantic ties between files (a function renamed here, called there) are what the tests are for.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitRaw, RobotError, matcher } from "./util.mjs";
import { readTree, readBlobs, isBinary, prefetch } from "./blobs.mjs";
import { listCommits, classify, pathMapper } from "./ledger.mjs";
import { fileFindings, registeredMigrations } from "./checks.mjs";

/**
 * @param o.repo        this repository (git dir with NISH's commit `o.ours`)
 * @param o.ours        commit of NISH the update is prepared on
 * @param o.upstream    upstream clone holding `o.target` and every base
 * @param o.state       { base, fileBases } as stored in upstream/state/<source>.json at `o.ours`
 * @param o.source      the source's entry in sources.json
 * @param o.rules       compiled constitution (checks.compile)
 * @param o.hold        optional Map path -> reason: files a later check (the compiler) found broken; held back
 */
export function planSync(o) {
  const { repo, ours, upstream, state, source, rules, target, hold = new Map() } = o;
  const map = pathMapper(source);
  for (const b of new Set([state.base, ...Object.values(state.fileBases)])) {
    const r = gitRaw(upstream, ["merge-base", "--is-ancestor", b, target], { allowFail: true });
    if (r.status !== 0) throw new RobotError(`القاعدة ${b} ليست في تاريخ ${target}: المصدر أعاد كتابة تاريخه، أتوقف`);
  }
  // Oldest base first: every commit after it may matter to some file.
  const bases = [...new Set([state.base, ...Object.values(state.fileBases)])];
  const oldest = bases.find((b) => bases.every((o2) => o2 === b || gitRaw(upstream, ["merge-base", "--is-ancestor", b, o2], { allowFail: true }).status === 0));
  if (!oldest) throw new RobotError("القواعد المسجلة ليست على خط واحد");
  const commits = listCommits(upstream, oldest, target);
  const pos = new Map(commits.map((c, i) => [c.sha, i]));
  pos.set(oldest, -1);
  const posOf = (sha) => {
    if (!pos.has(sha)) throw new RobotError(`القاعدة ${sha} ليست على الخط الأول من ${target}`);
    return pos.get(sha);
  };

  // Which commits matter to which file: only those after the version NISH absorbed for that file.
  const fileCommits = new Map(); // mapped path -> [commit index]
  const upPathOf = new Map(); // mapped path -> upstream path
  const excluded = new Set();
  commits.forEach((c, i) => {
    c.mapped = [];
    for (const f of c.files) {
      const mp = map(f.path);
      if (mp === null) { excluded.add(f.path); continue; }
      c.mapped.push(mp);
      upPathOf.set(mp, f.path);
      const fb = state.fileBases[mp] ?? state.base;
      if (i > posOf(fb)) {
        if (!fileCommits.has(mp)) fileCommits.set(mp, []);
        fileCommits.get(mp).push(i);
      }
    }
  });

  // T3's new features: their engine comes in, their interface waits for NISH's design (see uiFeatures).
  const { uiHold, features } = uiFeatures({ upstream, source, commits, fileCommits });

  // Trees of every base involved, of the target, and of NISH.
  const trees = new Map();
  const treeOf = (sha) => {
    if (!trees.has(sha)) trees.set(sha, readTree(upstream, sha));
    return trees.get(sha);
  };
  for (const b of bases) prefetch(upstream, b, target);
  const oursTree = readTree(repo, ours, source.prefix || "");
  const targetTree = treeOf(target);

  const entries = [];
  for (const [mp] of fileCommits) {
    const up = upPathOf.get(mp);
    const fb = state.fileBases[mp] ?? state.base;
    entries.push({ path: mp, up, fb, base: treeOf(fb).get(up) ?? null, theirs: targetTree.get(up) ?? null, ours: oursTree.get(mp) ?? null });
  }
  const upBlobs = readBlobs(upstream, entries.flatMap((e) => [e.base?.sha, e.theirs?.sha]));
  const ourBlobs = readBlobs(repo, entries.map((e) => e.ours?.sha));

  const results = new Map(); // path -> { outcome, buf?, mode?, problems[] }
  for (const e of entries) {
    const r = mergeOne(e, upBlobs, ourBlobs, rules);
    // A file the compiler blamed is held like a conflict: its commits and everything tied to them wait.
    if (hold.has(e.path) && ["take", "merged", "delete"].includes(r.outcome)) r.problems.push({ check: "typecheck", severity: "fail", path: e.path, msg: hold.get(e.path) });
    results.set(e.path, uiHold.has(e.path) && ["take", "merged", "delete", "conflict"].includes(r.outcome) ? { outcome: "kept-ui", problems: [] } : r);
  }

  // Quarantine: commits touching a problem file, closed over shared files.
  const problemFiles = [...results].filter(([, r]) => r.problems.length).map(([p]) => p);
  const quarantined = new Map(); // commit index -> reason
  const queue = [];
  for (const p of problemFiles) for (const i of fileCommits.get(p)) if (!quarantined.has(i)) { quarantined.set(i, { file: p, direct: true }); queue.push(i); }
  const heldFiles = new Set(problemFiles);
  while (queue.length) {
    const i = queue.pop();
    for (const mp of commits[i].mapped) {
      if (heldFiles.has(mp) || !fileCommits.get(mp)?.includes(i)) continue;
      heldFiles.add(mp);
      for (const j of fileCommits.get(mp)) if (!quarantined.has(j)) { quarantined.set(j, { file: mp, direct: false, via: commits[i].sha }); queue.push(j); }
    }
  }

  // New state. Each file's base is the upstream version NISH now holds for it: the target where the change was
  // absorbed, the old one where it was held back. Of the two ways to write that down, keep the shorter.
  const desired = new Map(); // path -> base, for every path this run decided about
  const writes = [];
  for (const [p, r] of results) {
    const fb = state.fileBases[p] ?? state.base;
    if (heldFiles.has(p) || r.outcome === "kept-protected" || r.outcome === "kept-ui") { desired.set(p, fb); continue; }
    desired.set(p, target);
    if (r.outcome === "take" || r.outcome === "merged" || r.outcome === "delete") writes.push({ path: p, ...r });
  }
  for (const [p, fb] of Object.entries(state.fileBases)) if (!desired.has(p)) desired.set(p, fb);
  const overrides = (base) => Object.fromEntries([...desired].filter(([, fb]) => fb !== base));
  const a1 = overrides(target), a2 = overrides(state.base);
  const newState = Object.keys(a1).length <= Object.keys(a2).length ? { base: target, fileBases: sortKeys(a1) } : { base: state.base, fileBases: sortKeys(a2) };

  const ledger = commits.map((c, i) => {
    const relevant = c.mapped.filter((mp) => fileCommits.get(mp)?.includes(i));
    const q = quarantined.get(i);
    const kept = relevant.filter((mp) => ["kept-protected", "kept-ui"].includes(results.get(mp)?.outcome));
    return {
      sha: c.sha, date: c.date, subject: c.subject, ...classify(c, c.mapped),
      status: relevant.length === 0 ? (c.mapped.length ? "already-absorbed" : "outside-nish") : q ? "quarantined" : kept.length ? "adapted" : "taken",
      files: relevant,
      keptNish: kept,
      reason: q ? { file: q.file, direct: q.direct, via: q.via ?? null, problems: results.get(q.file)?.problems ?? [] } : null,
    };
  });
  const structural = migrationCollisions({ repo, ours, upstream, target, source, rules });
  return { structural, features, target, commits: ledger, results, writes, newState, heldFiles: [...heldFiles].sort(), excludedUpstreamPaths: excluded.size };
}

const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const same = (a, b) => (a?.sha ?? null) === (b?.sha ?? null) && (a?.mode ?? null) === (b?.mode ?? null);

function mergeOne(e, upBlobs, ourBlobs, rules) {
  const buf = (x, blobs) => (x ? blobs.get(x.sha) : null);
  const B = buf(e.base, upBlobs), T = buf(e.theirs, upBlobs), O = buf(e.ours, ourBlobs);
  if ((e.base && !B) || (e.theirs && !T) || (e.ours && !O)) return { outcome: "conflict", problems: [{ check: "merge", severity: "fail", path: e.path, msg: "تعذرت قراءة إحدى النسخ" }] };
  if (rules.protected(e.path) && !same(e.base, e.theirs)) return { outcome: "kept-protected", problems: [] };
  if (same(e.base, e.theirs) || same(e.ours, e.theirs)) return { outcome: "unchanged", problems: [] };

  let result;
  if (same(e.ours, e.base)) {
    result = e.theirs ? { outcome: "take", buf: T, mode: e.theirs.mode } : { outcome: "delete" };
  } else if (!e.ours && e.base) {
    return { outcome: "kept-nish-deleted", problems: [] }; // NISH removed it on purpose; the upstream change has nowhere to land
  } else if (!e.base) {
    return conflict(e, "ملف جديد في المصدر بالمسار نفسه لملف أضافته NISH");
  } else if (!e.theirs) {
    return conflict(e, "المصدر حذف ملفًا عدّلته NISH");
  } else if (e.ours.mode === "120000" || e.theirs.mode === "120000" || e.base.mode === "120000") {
    return conflict(e, "رابط رمزي تغيّر في الطرفين");
  } else if (isBinary(B) || isBinary(T) || isBinary(O)) {
    return conflict(e, "ملف ثنائي تغيّر في الطرفين");
  } else {
    const merged = mergeFile(O, B, T);
    if (merged === null) return conflict(e, "تعارض: التعديل نفسه في NISH والمصدر");
    const mode = e.ours.mode === e.base.mode ? e.theirs.mode : e.ours.mode;
    result = { outcome: "merged", buf: merged, mode };
  }
  const next = result.outcome === "delete" ? null : { buf: result.buf, mode: result.mode };
  result.problems = fileFindings(rules, e.path, e.ours ? { buf: O, mode: e.ours.mode } : null, next).filter((f) => f.severity === "fail");
  return result;
}

const conflict = (e, msg) => ({ outcome: "conflict", problems: [{ check: "merge", severity: "fail", path: e.path, msg }] });

/** git merge-file on three buffers: merged Buffer, or null on conflict. */
export function mergeFile(ours, base, theirs) {
  const dir = mkdtempSync(join(tmpdir(), "nish-merge-"));
  try {
    const [o, b, t] = ["ours", "base", "theirs"].map((n) => join(dir, n));
    writeFileSync(o, ours); writeFileSync(b, base); writeFileSync(t, theirs);
    const r = gitRaw(dir, ["merge-file", "-p", o, b, t], { allowFail: true });
    if (r.status === 0) return r.stdout;
    if (r.status > 0 && r.status < 128) return null;
    throw new RobotError(`git merge-file: ${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Writes the plan as one commit on top of `ours`, through a private index: no checkout, nothing else touched. */
export function writeCandidate({ repo, ours, plan, sourceId, message, date }) {
  const dir = mkdtempSync(join(tmpdir(), "nish-index-"));
  const env = {
    GIT_INDEX_FILE: join(dir, "index"),
    GIT_AUTHOR_NAME: "NISH upstream robot", GIT_AUTHOR_EMAIL: "robot@nish.invalid",
    GIT_COMMITTER_NAME: "NISH upstream robot", GIT_COMMITTER_EMAIL: "robot@nish.invalid",
    ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}),
  };
  const run = (args, opts = {}) => gitRaw(repo, args, { ...opts, env });
  try {
    run(["read-tree", ours]);
    const put = (path, mode, buf) => {
      const sha = run(["hash-object", "-w", "--stdin"], { input: buf }).toString().trim();
      run(["update-index", "--add", "--cacheinfo", `${mode},${sha},${path}`]);
    };
    for (const w of plan.writes) {
      if (w.outcome === "delete") run(["update-index", "--force-remove", "--", w.path]);
      else put(w.path, w.mode, w.buf);
    }
    put(`upstream/state/${sourceId}.json`, "100644", Buffer.from(JSON.stringify(plan.newState, null, 2) + "\n"));
    const tree = run(["write-tree"]).toString().trim();
    return run(["commit-tree", tree, "-p", ours, "-F", "-"], { input: message }).toString().trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Migration ids NISH and upstream both use for different migrations. A phone that ran NISH's migration N records
 * N as done and would skip upstream's N for good: no file conflict shows it, so it is looked for directly.
 */
export function migrationCollisions({ repo, ours, upstream, target, source, rules }) {
  const reg = rules.c.migrations?.registry;
  const prefix = source.prefix ?? "";
  if (!reg || !reg.startsWith(prefix)) return [];
  const read = (dir, rev, path) => { const r = gitRaw(dir, ["show", `${rev}:${path}`], { allowFail: true }); return r.status === 0 ? r.stdout.toString() : ""; };
  const mine = new Map(registeredMigrations(read(repo, ours, reg)));
  const theirs = new Map(registeredMigrations(read(upstream, target, reg.slice(prefix.length))));
  const out = [];
  for (const [id, name] of mine) if (theirs.has(id) && theirs.get(id) !== name) out.push({ kind: "migration-id", id, nish: name, upstream: theirs.get(id) });
  return out;
}

/**
 * An upstream commit that adds visible interface (more new strings in the web catalog than it removes, or a new
 * screen or component) is a feature. NISH takes its engine and keeps its own interface files; the feature
 * becomes a card for NISH to build in its own design. Interface fixes that add nothing visible pass as usual.
 */
export function uiFeatures({ upstream, source, commits, fileCommits }) {
  const cfg = source.uiFeature;
  const uiHold = new Set();
  const features = [];
  if (!cfg) return { uiHold, features };
  const isUi = matcher(cfg.uiPaths ?? []);
  const isNewScreen = matcher(cfg.newFiles ?? []);
  const isTest = (p) => /\.(test|spec|browser\.test)\.[cm]?[jt]sx?$/.test(p);
  const catalog = (rev) => {
    const r = gitRaw(upstream, ["show", `${rev}:${cfg.catalog}`], { allowFail: true });
    try { return r.status === 0 ? JSON.parse(r.stdout.toString()) : {}; } catch { return {}; }
  };
  commits.forEach((c, i) => {
    const relevant = c.files.filter((f) => fileCommits.get((source.prefix ?? "") + f.path)?.includes(i));
    if (relevant.length === 0) return;
    let added = [], removed = 0;
    if (c.files.some((f) => f.path === cfg.catalog)) {
      const before = catalog(c.parent), after = catalog(c.sha);
      added = Object.keys(after).filter((k) => !(k in before)).map((k) => after[k]);
      removed = Object.keys(before).filter((k) => !(k in after)).length;
    }
    const screens = c.files.filter((f) => f.status === "A" && isNewScreen(f.path) && !isTest(f.path)).map((f) => f.path);
    if (added.length <= removed && screens.length === 0) return;
    // The catalogs are generated from the code, not designed: they follow upstream, or the code and the
    // catalog would disagree and every string check would fail.
    const catalogDir = cfg.catalog.slice(0, cfg.catalog.lastIndexOf("/") + 1);
    const ui = relevant.filter((f) => isUi(f.path) && !f.path.startsWith(catalogDir)).map((f) => (source.prefix ?? "") + f.path);
    for (const p of ui) uiHold.add(p);
    features.push({
      sha: c.sha, pr: Number(/\(#(\d+)\)\s*$/.exec(c.subject)?.[1]) || null, subject: c.subject, body: c.body.slice(0, 600),
      newStrings: added.slice(0, 25), newScreens: screens,
      interfaceKept: ui, engineTaken: relevant.map((f) => (source.prefix ?? "") + f.path).filter((p) => !ui.includes(p)),
    });
  });
  return { uiHold, features };
}
