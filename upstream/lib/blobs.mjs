// Reads trees and file contents in bulk: one git process per tree or per batch of files, not one per file.
import { spawnSync } from "node:child_process";
import { git, splitZ, RobotError } from "./util.mjs";

/** path -> { mode, sha } for every file in a commit, optionally under a prefix. */
export function readTree(dir, rev, prefix = "") {
  const map = new Map();
  if (!rev) return map;
  const args = ["ls-tree", "-r", "-z", "--full-tree", rev];
  if (prefix) args.push("--", prefix.replace(/\/$/, ""));
  for (const e of splitZ(git(dir, args))) {
    const tab = e.indexOf("\t");
    const [mode, type, sha] = e.slice(0, tab).split(" ");
    if (type === "blob" || type === "commit") map.set(e.slice(tab + 1), { mode, sha, type });
  }
  return map;
}

/** sha -> Buffer for each object id given (missing ones are left out). */
export function readBlobs(dir, shas) {
  const out = new Map();
  const unique = [...new Set(shas.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 2000) {
    const chunk = unique.slice(i, i + 2000);
    const res = spawnSync("git", ["cat-file", "--batch"], {
      cwd: dir,
      input: chunk.join("\n") + "\n",
      maxBuffer: 1 << 30,
      env: { ...process.env, LC_ALL: "C", GIT_TERMINAL_PROMPT: "0" },
    });
    if (res.status !== 0) throw new RobotError(`git cat-file --batch: ${res.stderr}`);
    const buf = res.stdout;
    let pos = 0;
    for (const want of chunk) {
      const nl = buf.indexOf(10, pos);
      const header = buf.subarray(pos, nl).toString();
      pos = nl + 1;
      if (header.endsWith(" missing")) continue;
      const [sha, , size] = header.split(" ");
      const n = Number(size);
      if (sha !== want) throw new RobotError(`cat-file answered ${sha} for ${want}`);
      out.set(want, buf.subarray(pos, pos + n));
      pos += n + 1;
    }
  }
  return out;
}

export const isBinary = (buf) => buf && buf.subarray(0, 8000).includes(0);

/** Lines of `next` that `prev` does not have, counted as a multiset: a moved line is not an added line. */
export function addedLines(prev, next) {
  const counts = new Map();
  for (const l of lines(prev)) counts.set(l, (counts.get(l) ?? 0) + 1);
  const added = [];
  for (const l of lines(next)) {
    const n = counts.get(l) ?? 0;
    if (n > 0) counts.set(l, n - 1);
    else added.push(l);
  }
  return added;
}

export const removedLines = (prev, next) => addedLines(next, prev);

const lines = (buf) => (buf && !isBinary(buf) ? buf.toString("utf8").split("\n") : []);

/**
 * In a partial clone, file contents arrive on demand, one request per file. A diff asks for both sides of every
 * changed file in a single batch, so this fetches what a later readBlobs will need in one round trip.
 */
export function prefetch(dir, from, to) {
  if (from === to) return;
  git(dir, ["diff", "--no-renames", "--numstat", from, to]);
}
