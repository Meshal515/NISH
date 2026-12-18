// Uses the compiler to find what file-level quarantine cannot see: a taken upstream file that needs a held one,
// or a NISH file that relied on something an upstream change altered. Only errors NISH did not already have
// count. Each one is traced to the files the update changed, through the imports, and those files are held.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname, normalize, relative } from "node:path";

const TSC_LINE = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;

/**
 * tsc output -> [{ file, code, message }], with `file` relative to the repository root.
 * @param projectDir the project's folder relative to the repository root (tsc prints paths relative to it)
 */
export function parseTscErrors(text, projectDir) {
  const out = [];
  let last = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, "").replace(/^\S+Z /, "");
    const m = TSC_LINE.exec(line.trim());
    if (m) {
      last = { file: normalize(join(projectDir, m[1])), code: m[4], message: m[5].trim() };
      out.push(last);
    } else if (last && /^\s{2,}\S/.test(line) && !/^\s*\d+\s/.test(line)) {
      last.message += " " + line.trim(); // tsc continues long messages on indented lines
    } else last = null;
  }
  return out;
}

/** Errors with line numbers left out, so that a moved line is not a new error. */
export const errorKey = (e) => `${e.file}|${e.code}|${e.message.replace(/\s+/g, " ").slice(0, 400)}`;

/** Errors in the candidate that NISH did not already have (as a multiset: two equal errors need two). */
export function newErrors(base, candidate) {
  const counts = new Map();
  for (const e of base) counts.set(errorKey(e), (counts.get(errorKey(e)) ?? 0) + 1);
  const out = [];
  for (const e of candidate) {
    const k = errorKey(e), n = counts.get(k) ?? 0;
    if (n > 0) counts.set(k, n - 1);
    else out.push(e);
  }
  return out;
}

const IMPORT_RE = /(?:^|[^\w$.])(?:import|export)\s*(?:type\s+)?(?:[\w*${}\s,]+?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const EXTS = ["", ".ts", ".tsx", ".mts", ".js", ".mjs", "/index.ts", "/index.tsx"];

/** Resolves the import specifiers the engine uses (relative, ~/ in the web app, @t3tools/<package>) to files. */
export function makeResolver(root, { engineDir = "engine" } = {}) {
  const packages = new Map(); // "@t3tools/x" -> "engine/packages/x"
  for (const group of ["packages", "apps"]) {
    const dir = join(root, engineDir, group);
    if (!existsSync(dir)) continue;
    for (const d of readdirSync(dir)) {
      const pj = join(dir, d, "package.json");
      if (!existsSync(pj)) continue;
      try { packages.set(JSON.parse(readFileSync(pj, "utf8")).name, join(engineDir, group, d)); } catch {}
    }
  }
  const firstExisting = (base) => {
    for (const e of EXTS) {
      const p = base.replace(/\.js$/, "") + e;
      if (existsSync(join(root, p)) && !p.endsWith("/")) return normalize(p);
    }
    for (const e of EXTS) if (existsSync(join(root, base + e))) return normalize(base + e);
    return null;
  };
  return (fromFile, spec) => {
    if (spec.startsWith(".")) return firstExisting(join(dirname(fromFile), spec));
    if (spec.startsWith("~/")) {
      const app = /^(.*?apps\/[^/]+)\//.exec(fromFile)?.[1];
      return app ? firstExisting(join(app, "src", spec.slice(2))) : null;
    }
    const m = /^(@[^/]+\/[^/]+)(?:\/(.*))?$/.exec(spec);
    if (m && packages.has(m[1])) {
      const pkg = packages.get(m[1]);
      return m[2] ? firstExisting(join(pkg, "src", m[2])) ?? firstExisting(join(pkg, m[2])) : firstExisting(join(pkg, "src", "index"));
    }
    return null;
  };
}

export function importsOf(root, file) {
  const full = join(root, file);
  if (!existsSync(full)) return [];
  const text = readFileSync(full, "utf8");
  return [...text.matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2]);
}

/**
 * Which changed files to hold for these errors. A changed file with an error is held itself; for an error in a
 * file the update did not change, the changed files it reaches through its imports are held (breadth first, a
 * few levels deep). Returns [{ path, reason }] and the errors nothing could be traced to.
 */
export function blame(root, errors, changed, { depth = 4, resolve = makeResolver(root) } = {}) {
  const hold = new Map();
  const untraced = [];
  for (const e of errors) {
    const reason = `المترجم: ${e.code} في ${e.file}: ${e.message.slice(0, 140)}`;
    if (changed.has(e.file)) { if (!hold.has(e.file)) hold.set(e.file, reason); continue; }
    const found = [];
    const seen = new Set([e.file]);
    let frontier = [e.file];
    for (let d = 0; d < depth && frontier.length && found.length === 0; d++) {
      const next = [];
      for (const f of frontier) for (const spec of importsOf(root, f)) {
        const r = resolve(f, spec);
        if (!r || seen.has(r)) continue;
        seen.add(r);
        if (changed.has(r)) found.push(r);
        else next.push(r);
      }
      frontier = next;
    }
    if (found.length === 0) untraced.push(e);
    for (const f of found) if (!hold.has(f)) hold.set(f, reason);
  }
  return { hold: [...hold].map(([path, reason]) => ({ path, reason })), untraced };
}

export const toRepoPath = (root, p) => relative(root, p);
