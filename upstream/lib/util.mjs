// Small helpers shared by the sync and the guard. Node built-ins only: the robot has no dependencies to update,
// audit or trust, and keeps working whatever happens to the engine's package tree.
import { spawnSync } from "node:child_process";

export class RobotError extends Error {}

/** Runs git and returns stdout as a Buffer (raw: paths and file contents are bytes, not text). */
export function gitRaw(cwd, args, { input, allowFail = false, timeoutMs = 600_000, env = {} } = {}) {
  const res = spawnSync("git", args, {
    cwd,
    input,
    maxBuffer: 1 << 30,
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...env },
  });
  if (res.error) throw new RobotError(`git ${args.join(" ")}: ${res.error.message}`);
  if (res.status !== 0 && !allowFail) {
    throw new RobotError(`git ${args.join(" ")} (exit ${res.status}): ${res.stderr.toString().trim()}`);
  }
  return allowFail ? { status: res.status, stdout: res.stdout, stderr: res.stderr.toString() } : res.stdout;
}

export const git = (cwd, args, opts) => gitRaw(cwd, args, opts).toString("utf8");

/** NUL-separated output split into fields, dropping the empty tail. */
export const splitZ = (s) => s.split("\0").filter((x, i, a) => !(x === "" && i === a.length - 1));

export const isSha = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);

/**
 * Glob to RegExp, anchored to the whole path. Supports **, *, ? and {a,b}. Deliberately small: the patterns
 * live in this repository and are reviewed with it.
 */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const slash = glob[i + 2] === "/";
        re += slash ? "(?:.*/)?" : ".*";
        i += slash ? 2 : 1;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      if (end < 0) throw new RobotError(`unclosed { in glob ${glob}`);
      re += "(?:" + glob.slice(i + 1, end).split(",").map(escapeRe).join("|") + ")";
      i = end;
    } else re += escapeRe(c);
  }
  return new RegExp("^" + re + "$");
}
const escapeRe = (s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&");

export function matcher(globs = []) {
  const res = globs.map(globToRegExp);
  return (path) => res.some((r) => r.test(path));
}

export const sha256 = async (buf) => {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(buf).digest("hex");
};
