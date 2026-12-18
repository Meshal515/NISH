// Freedom's own copy of NISH (docs/nish/FREEDOM.md, layer 3): NISH's source at the exact running version, kept on
// the device, with the person's changes on their own branch. Every change is a commit, so every step is a restore
// point; a backup is one file; another device takes the same branch; a new NISH version is merged in without
// dropping anything, and a conflict stops the merge instead of choosing for the person.
//
// Plain git through child processes, so the same code runs on the phone (Alpine), Windows and in tests.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** The person's branch. Never the official one: it lives in their own copy and their own remote. */
export const PERSONAL_BRANCH = "mine";
/** Where NISH's official history comes from inside the copy. */
const OFFICIAL = "nish";
/** The person's own remote (their GitHub repository or any git server), when they chose one. */
const PERSONAL = "personal";
// Freedom's own commits run no repository hooks: installing the copy's packages turns one on (vite-plus pre-commit)
// that fails outside its workspace, and a hook is the copy's code run on every restore point.
const AUTHOR = [
  "-c",
  "user.name=NISH",
  "-c",
  "user.email=nish@localhost.invalid",
  "-c",
  "core.hooksPath=/dev/null",
];

export interface GitResult {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** The key for the person's own repository: sent as a header to that address only, never in a URL or git config. */
export interface RemoteAuth {
  readonly url: string;
  readonly token: string;
}

export function authEnv(auth: RemoteAuth | undefined): Readonly<Record<string, string>> {
  if (!auth) return {};
  const basic = Buffer.from(`x-access-token:${auth.token}`).toString("base64");
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: `http.${auth.url}.extraheader`,
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

export function git(
  cwd: string | undefined,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string>> = {},
): Promise<GitResult> {
  return new Promise((resolve) => {
    const child = spawn("git", [...AUTHOR, ...args], {
      ...(cwd ? { cwd } : {}),
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...env },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => resolve({ code: -1, out, err: String(e) }));
    child.on("close", (code) => resolve({ code: code ?? -1, out: out.trim(), err: err.trim() }));
  });
}

export class SourceError extends Error {}

const must = async (
  cwd: string | undefined,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string>> = {},
) => {
  const r = await git(cwd, args, env);
  if (r.code !== 0) throw new SourceError(`git ${args[0]} failed: ${r.err || r.out}`);
  return r.out;
};

export interface SourceStatus {
  readonly enabled: boolean;
  readonly branch: string | null;
  readonly head: string | null;
  /** The official version this copy was made from or last updated to. */
  readonly baseVersion: string | null;
  /** Uncommitted changes: work not yet a restore point. */
  readonly dirty: boolean;
  readonly personalRemote: string | null;
  /** Commits on the person's branch beyond the official version they are based on. */
  readonly ownCommits: number;
}

export async function status(root: string): Promise<SourceStatus> {
  if (!existsSync(join(root, ".git"))) {
    return {
      enabled: false,
      branch: null,
      head: null,
      baseVersion: null,
      dirty: false,
      personalRemote: null,
      ownCommits: 0,
    };
  }
  const branch = (await git(root, ["symbolic-ref", "--short", "HEAD"])).out || null;
  const head = (await git(root, ["rev-parse", "HEAD"])).out || null;
  const dirty = (await git(root, ["status", "--porcelain"])).out.length > 0;
  const remote = await git(root, ["remote", "get-url", PERSONAL]);
  const base = (await git(root, ["config", "--get", "nish.baseVersion"])).out || null;
  const baseCommit = (await git(root, ["config", "--get", "nish.baseCommit"])).out;
  const own = baseCommit
    ? Number((await git(root, ["rev-list", "--count", `${baseCommit}..HEAD`])).out || 0)
    : 0;
  return {
    enabled: true,
    branch,
    head,
    baseVersion: base,
    dirty,
    personalRemote: remote.code === 0 ? remote.out : null,
    ownCommits: own,
  };
}

/**
 * Makes the copy: NISH's official history at `version` (a tag or commit of the running build), and the person's
 * branch on top. Refuses an existing copy: enabling twice must never replace someone's work.
 */
export async function enable(
  root: string,
  official: string,
  version: string,
): Promise<SourceStatus> {
  if (existsSync(join(root, ".git")))
    throw new SourceError("A copy already exists here; it is never replaced.");
  mkdirSync(dirname(root), { recursive: true });
  await must(undefined, ["clone", "--origin", OFFICIAL, "--no-checkout", official, root]);
  const commit = await must(root, ["rev-parse", "--verify", `${version}^{commit}`]);
  await must(root, ["switch", "--create", PERSONAL_BRANCH, commit]);
  await must(root, ["config", "nish.baseVersion", version]);
  await must(root, ["config", "nish.baseCommit", commit]);
  return status(root);
}

/** A restore point: everything changed so far, committed with a plain description. Nothing to commit is no error. */
export async function checkpoint(root: string, message: string): Promise<string | null> {
  await must(root, ["add", "--all"]);
  if ((await git(root, ["diff", "--cached", "--quiet"])).code === 0) return null;
  await must(root, ["commit", "--quiet", "--message", message]);
  return must(root, ["rev-parse", "HEAD"]);
}

/** Goes back to a restore point on the person's branch. Uncommitted work is kept as a restore point first. */
export async function restore(root: string, point: string): Promise<string> {
  await checkpoint(root, "Before going back to an earlier point");
  const target = await must(root, ["rev-parse", "--verify", `${point}^{commit}`]);
  if ((await git(root, ["merge-base", "--is-ancestor", target, "HEAD"])).code !== 0) {
    throw new SourceError("That point is not on your branch.");
  }
  // A new commit that brings the tree back, so the later work stays in history and can be restored too.
  await must(root, ["read-tree", "--reset", "-u", target]);
  await must(root, [
    "commit",
    "--quiet",
    "--allow-empty",
    "--message",
    `Back to ${target.slice(0, 8)}`,
  ]);
  return must(root, ["rev-parse", "HEAD"]);
}

/** One file with the person's whole branch: their backup when they keep no remote. */
export async function backup(root: string, file: string): Promise<string> {
  mkdirSync(dirname(file), { recursive: true });
  await checkpoint(root, "Backup");
  await must(root, ["bundle", "create", file, PERSONAL_BRANCH]);
  await must(root, ["bundle", "verify", file]);
  return file;
}

/** A copy made again from a backup file, on another device or after a reinstall. */
export async function restoreBackup(
  file: string,
  root: string,
  official: string,
): Promise<SourceStatus> {
  if (existsSync(join(root, ".git")))
    throw new SourceError("A copy already exists here; it is never replaced.");
  await must(undefined, ["clone", "--branch", PERSONAL_BRANCH, file, root]);
  await must(root, ["remote", "rename", "origin", "backup"]);
  await must(root, ["remote", "add", OFFICIAL, official]);
  return status(root);
}

/** The person's own remote, where their branch is kept and other devices take it from. */
export async function setPersonalRemote(root: string, url: string): Promise<void> {
  const has = (await git(root, ["remote", "get-url", PERSONAL])).code === 0;
  await must(root, ["remote", has ? "set-url" : "add", PERSONAL, url]);
}

export type SyncResult =
  | { readonly kind: "synced"; readonly head: string }
  | { readonly kind: "conflict"; readonly files: ReadonlyArray<string> };

/**
 * Takes the other devices' work and sends this device's: fetch, merge, push. A conflict stops before anything is
 * pushed and leaves the branch as it was, with the conflicting files named for the person (or a model, with their
 * approval) to resolve.
 */
export async function sync(root: string, auth?: RemoteAuth): Promise<SyncResult> {
  await checkpoint(root, "Before syncing devices");
  await must(root, ["fetch", PERSONAL], authEnv(auth));
  const theirs = await git(root, ["rev-parse", "--verify", `${PERSONAL}/${PERSONAL_BRANCH}`]);
  if (theirs.code === 0) {
    const merged = await mergeOrStop(
      root,
      `${PERSONAL}/${PERSONAL_BRANCH}`,
      "Work from another device",
    );
    if (merged.kind === "conflict") return merged;
  }
  await must(root, ["push", PERSONAL, `${PERSONAL_BRANCH}:${PERSONAL_BRANCH}`], authEnv(auth));
  return { kind: "synced", head: await must(root, ["rev-parse", "HEAD"]) };
}

export type ShareResult =
  | { readonly kind: "shared"; readonly branch: string; readonly files: ReadonlyArray<string> }
  | { readonly kind: "conflict"; readonly commit: string; readonly files: ReadonlyArray<string> };

/**
 * A change offered to NISH: the chosen commits of the person's branch, alone, on the official version, as the
 * branch share/<name> in their own repository, ready for a pull request. Their other changes stay theirs. Made in a
 * separate worktree, so the copy they work in is never touched; a commit that needs one left out stops it.
 */
export async function share(
  root: string,
  input: {
    readonly name: string;
    readonly commits: ReadonlyArray<string>;
    readonly auth?: RemoteAuth;
  },
): Promise<ShareResult> {
  const base = await must(root, ["config", "--get", "nish.baseCommit"]);
  const chosen = new Set<string>();
  for (const commit of input.commits) {
    const full = await must(root, ["rev-parse", "--verify", `${commit}^{commit}`]);
    const onBranch = (await git(root, ["merge-base", "--is-ancestor", full, PERSONAL_BRANCH])).code;
    const official = (await git(root, ["merge-base", "--is-ancestor", full, base])).code;
    if (onBranch !== 0 || official === 0)
      throw new SourceError(`${commit.slice(0, 8)} is not one of your own changes.`);
    chosen.add(full);
  }
  // In the order they were made, so each lands on the ones before it.
  const ordered = (await must(root, ["rev-list", "--reverse", `${base}..${PERSONAL_BRANCH}`]))
    .split("\n")
    .filter((commit) => chosen.has(commit));
  const branch = `share/${input.name}`;
  const work = mkdtempSync(join(tmpdir(), "nish-share-"));
  rmSync(work, { recursive: true, force: true });
  await must(root, ["worktree", "add", "--quiet", "--detach", work, base]);
  try {
    for (const commit of ordered) {
      const picked = await git(work, ["cherry-pick", "--allow-empty", commit]);
      if (picked.code !== 0) {
        const files = (await git(work, ["diff", "--name-only", "--diff-filter=U"])).out
          .split("\n")
          .filter(Boolean);
        await git(work, ["cherry-pick", "--abort"]);
        return { kind: "conflict", commit, files };
      }
    }
    await must(work, ["branch", "--force", branch, "HEAD"]);
  } finally {
    await git(root, ["worktree", "remove", "--force", work]);
  }
  await must(root, ["push", "--force", PERSONAL, `${branch}:${branch}`], authEnv(input.auth));
  const files = (await must(root, ["diff", "--name-only", base, branch]))
    .split("\n")
    .filter(Boolean);
  return { kind: "shared", branch, files };
}

/** A new NISH version merged into the person's branch, three-way, so their changes stay. */
export async function update(root: string, version: string): Promise<SyncResult> {
  await checkpoint(root, "Before updating NISH");
  await must(root, ["fetch", "--tags", OFFICIAL]);
  const commit = await must(root, ["rev-parse", "--verify", `${version}^{commit}`]);
  const merged = await mergeOrStop(root, commit, `NISH ${version}`);
  if (merged.kind === "conflict") return merged;
  await must(root, ["config", "nish.baseVersion", version]);
  await must(root, ["config", "nish.baseCommit", commit]);
  return merged;
}

async function mergeOrStop(root: string, ref: string, what: string): Promise<SyncResult> {
  const before = await must(root, ["rev-parse", "HEAD"]);
  const r = await git(root, ["merge", "--no-edit", "--message", `Merge: ${what}`, ref]);
  if (r.code === 0) return { kind: "synced", head: await must(root, ["rev-parse", "HEAD"]) };
  const files = (await git(root, ["diff", "--name-only", "--diff-filter=U"])).out
    .split("\n")
    .filter(Boolean);
  await git(root, ["merge", "--abort"]);
  // The branch is exactly as it was: nothing was chosen for the person.
  if ((await must(root, ["rev-parse", "HEAD"])) !== before)
    throw new SourceError("The branch moved during a stopped merge.");
  return { kind: "conflict", files };
}
